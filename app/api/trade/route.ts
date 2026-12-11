import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { resolveClerkStakeholder } from "@/lib/auth";
import type { ForumActor } from "@/lib/data/forum";
import { restrictEmailsToActiveHolders } from "@/lib/data/forum-emails";
import { loadRegister } from "@/lib/data/register-db";
import { getRegisterInfo, resolveRegisterId } from "@/lib/data/registers";
import { applyTradeWrite, loadTrade } from "@/lib/data/trade-db";
import { sendForumEmails } from "@/lib/forum-mailer";
import { TRADING_ENABLED } from "@/lib/config/phase";

export const runtime = "nodejs";

async function actor(): Promise<ForumActor | null> {
  const clerkUser = await currentUser();
  if (!clerkUser) return null;
  const email =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  if (!email) return null;
  const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || clerkUser.username;
  const user = resolveClerkStakeholder({ email, fullName, externalId: clerkUser.externalId });
  return { email: user.email, name: user.name, canWrite: user.canWrite, entity: user.entity };
}

export async function GET(request: Request) {
  if (!TRADING_ENABLED) {
    return NextResponse.json({ error: "Trading is not part of this release." }, { status: 404 });
  }
  const user = await actor();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const registerId = resolveRegisterId(new URL(request.url).searchParams.get("register"));
  if (!registerId) return NextResponse.json({ error: "Unknown register." }, { status: 404 });
  return NextResponse.json({ ok: true, trade: await loadTrade(registerId, user.email, user.canWrite) });
}

export async function POST(request: Request) {
  try {
    if (!TRADING_ENABLED) {
      return NextResponse.json({ error: "Trading is not part of this release." }, { status: 404 });
    }
    const user = await actor();
    if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const registerId = resolveRegisterId((body as { register?: string }).register);
    if (!registerId) return NextResponse.json({ error: "Unknown register." }, { status: 404 });

    const result = await applyTradeWrite(registerId, user, body as Record<string, unknown>);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

    const notify = (body as { notify?: unknown }).notify === true;
    const register = notify ? await loadRegister(registerId) : null;
    const emails = notify && register ? restrictEmailsToActiveHolders(register, result.emails ?? []) : [];
    const recipientCount = emails.reduce((sum, e) => sum + e.to.length, 0);
    if (recipientCount > 0) {
      const url = `${new URL(request.url).origin}${getRegisterInfo(registerId)?.href ?? "/dashboard"}?forum=open`;
      void sendForumEmails(emails, url).catch((error) => {
        console.error("[trade-mail]", error instanceof Error ? error.message : error);
      });
    }

    return NextResponse.json({ ok: true, trade: result.trade, notified: recipientCount });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Trade write failed." },
      { status: 500 }
    );
  }
}
