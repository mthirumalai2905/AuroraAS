import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { resolveClerkStakeholder } from "@/lib/auth";
import { loadSubscriptionForm, SUPPORT_EMAIL } from "@/lib/data/trade-db";
import { resolveRegisterId } from "@/lib/data/registers";

export const runtime = "nodejs";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function page(inner: string, title: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; max-width: 720px; margin: 32px auto; color: #111; }
    h1 { font-size: 22px; margin: 0 0 8px; }
    p, li { font-size: 14px; line-height: 1.5; }
    .muted { color: #555; font-size: 13px; }
    .box { border: 1px solid #ccc; padding: 14px 16px; margin: 16px 0; }
    .row { display: flex; gap: 24px; }
    .row > div { flex: 1; }
    .line { border-bottom: 1px solid #222; min-height: 28px; margin: 8px 0 16px; }
    .sign { height: 64px; border-bottom: 1px solid #222; margin: 8px 0 4px; }
    button { font: 14px system-ui, sans-serif; padding: 8px 14px; }
    @media print { button { display: none; } body { margin: 12px; } }
  </style>
</head>
<body>
${inner}
</body>
</html>`;
}

export async function GET(request: Request) {
  const clerkUser = await currentUser();
  if (!clerkUser) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const email =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  if (!email) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || clerkUser.username;
  const user = resolveClerkStakeholder({ email, fullName, externalId: clerkUser.externalId });

  const url = new URL(request.url);
  const registerId = resolveRegisterId(url.searchParams.get("register"));
  const threadId = url.searchParams.get("thread") ?? "";
  if (!registerId) return NextResponse.json({ error: "Unknown register." }, { status: 404 });

  if (!threadId) {
    const html = page(
      `<h1>Share subscription form</h1>
       <p class="muted">Blank form. Fill in buyer, seller, number of shares and price, sign, and email ${escapeHtml(SUPPORT_EMAIL)}.</p>
       <p><button onclick="window.print()">Print or save as PDF</button></p>
       <div class="box">
         <p>Company</p><div class="line"></div>
         <div class="row"><div><p>Seller</p><div class="line"></div></div><div><p>Buyer</p><div class="line"></div></div></div>
         <p>Number of shares</p><div class="line"></div>
         <p>Price per share / total price (as agreed between the parties)</p><div class="line"></div>
         <p>The parties ask the company to update the shareholder register after this transfer is approved by the chairman.</p>
         <div class="row"><div><p>Seller signature</p><div class="sign"></div></div><div><p>Buyer signature</p><div class="sign"></div></div></div>
         <p class="muted">Send the signed form to ${escapeHtml(SUPPORT_EMAIL)}. No share transfer is complete until the company has registered it.</p>
       </div>`,
      "Share subscription form"
    );
    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  const data = await loadSubscriptionForm(registerId, threadId, user.email, user.canWrite);
  if ("error" in data) return NextResponse.json({ error: data.error }, { status: 400 });

  const html = page(
    `<h1>Share subscription form</h1>
     <p class="muted">${escapeHtml(data.company)}${data.orgNr && data.orgNr !== "—" ? ` · org. nr ${escapeHtml(data.orgNr)}` : ""}</p>
     ${data.asking ? `<p class="muted">Public asking notice (not the agreed price): ${escapeHtml(data.asking)}</p>` : ""}
     <p><button onclick="window.print()">Print or save as PDF</button></p>
     <div class="box">
       <div class="row">
         <div>
           <p>Seller</p>
           <pre style="white-space:pre-wrap;font:14px Georgia,serif;margin:0">${escapeHtml(data.sellerAddress || data.sellerName || "")}</pre>
         </div>
         <div>
           <p>Buyer</p>
           <pre style="white-space:pre-wrap;font:14px Georgia,serif;margin:0">${escapeHtml(data.buyerAddress || data.buyerName || "")}</pre>
         </div>
       </div>
       <p>Number of shares</p><div class="line"></div>
       <p>Price per share / total price (as agreed between the parties — not shown on the platform)</p><div class="line"></div>
       <p>If you agree on the number of shares and the terms, sign this form and email it to the company at <strong>${escapeHtml(data.supportEmail)}</strong>. The company will get back to you. The shareholder register is updated only after the chairman has approved the transfer. This platform does not execute the trade.</p>
       <div class="row"><div><p>Seller signature</p><div class="sign"></div></div><div><p>Buyer signature</p><div class="sign"></div></div></div>
     </div>`,
    "Share subscription form"
  );
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
