import { loadForum } from "../lib/data/forum-db";
import { loadEvents, loadRegister } from "../lib/data/register-db";

async function main() {
  const cap = await loadRegister("aurora-equity");
  const events = await loadEvents("aurora-equity");
  const nordlys = await loadRegister("nordlys-energy");
  const forum = await loadForum("aurora-equity");
  console.log(
    JSON.stringify({
      auroraHolders: cap.shareholders.length,
      semanticShares: cap.shareholders.find((h) => h.id === "semantic-as-0")?.shares,
      events: events.length,
      nordlysHolders: nordlys.shareholders.length,
      forumMessages: forum.messages.length,
      forumOffers: forum.offers.length,
    })
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
