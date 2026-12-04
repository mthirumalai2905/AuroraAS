import { applyRegisterWrite, loadRegister } from "../lib/data/register-db";

const FROM = "semantic-as-0";
const TO = "eboot-as-1";

async function main() {
  const before = await loadRegister("aurora-equity");
  const fromBefore = before.shareholders.find((h) => h.id === FROM)!.shares;
  const toBefore = before.shareholders.find((h) => h.id === TO)!.shares;
  const outstanding = before.sharesOutstanding;

  const out = await applyRegisterWrite("aurora-equity", "integrity-smoke", {
    action: "transfer-shares",
    source: "grid",
    shares: 1,
    fromId: FROM,
    toId: TO,
    toName: "EBOOT AS",
  });
  if (!out.ok) throw new Error(out.error);
  if (out.register.sharesOutstanding !== outstanding) throw new Error("outstanding changed on transfer");

  const back = await applyRegisterWrite("aurora-equity", "integrity-smoke", {
    action: "transfer-shares",
    source: "grid",
    shares: 1,
    fromId: TO,
    toId: FROM,
    toName: "SEMANTIC AS",
  });
  if (!back.ok) throw new Error(back.error);

  const after = await loadRegister("aurora-equity");
  const fromAfter = after.shareholders.find((h) => h.id === FROM)!.shares;
  const toAfter = after.shareholders.find((h) => h.id === TO)!.shares;
  if (fromAfter !== fromBefore || toAfter !== toBefore) {
    throw new Error(`balances not restored: ${FROM} ${fromBefore}->${fromAfter} ${TO} ${toBefore}->${toAfter}`);
  }
  if (after.sharesOutstanding !== outstanding) throw new Error("outstanding drifted");
  console.log(JSON.stringify({ ok: true, outstanding, semantic: fromAfter, eboot: toAfter, events: after.shareholders.length }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
