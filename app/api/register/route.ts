import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { loadEvents, loadRegister } from "@/lib/data/register-db";
import { resolveRegisterId } from "@/lib/data/registers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const clerkUser = await currentUser();
  if (!clerkUser) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const registerId = resolveRegisterId(new URL(request.url).searchParams.get("register"));
  if (!registerId) return NextResponse.json({ error: "Unknown register." }, { status: 404 });

  return NextResponse.json({
    register: await loadRegister(registerId),
    events: await loadEvents(registerId),
  });
}
