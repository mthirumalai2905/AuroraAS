import type { Shareholder } from "@/lib/data/aurora-equity";
import { dummyCapTable, dummyRegisterInfo, isSampleBookId, nameFromBookId } from "@/lib/data/dummy-registers";
import { loadRegister } from "@/lib/data/register-db";
import { AURORA_REGISTER_ID, getRegisterInfo, type RegisterInfo } from "@/lib/data/registers";

function infoFromHolder(holder: Shareholder): RegisterInfo {
  return dummyRegisterInfo({
    id: holder.id,
    name: holder.displayName,
    orgNr: holder.orgNr ?? holder.investorId,
  });
}

/** Portfolio companies, Aurora company-holders, or nested dummy company ids. */
export async function resolveSampleBook(id: string): Promise<RegisterInfo | null> {
  if (!isSampleBookId(id) || id === AURORA_REGISTER_ID) return null;

  const known = getRegisterInfo(id);
  if (known) {
    return {
      ...known,
      sample: true,
      hasBatchColumns: false,
      href: `/dashboard/${known.id}`,
    };
  }

  try {
    const aurora = await loadRegister(AURORA_REGISTER_ID);
    const holder = aurora.shareholders.find((h) => h.id === id && h.kind === "company");
    if (holder) return infoFromHolder(holder);
  } catch {
    /* fall through to a slug-based dummy book */
  }

  return dummyRegisterInfo({ id, name: nameFromBookId(id) });
}

export function sampleCapTable(info: RegisterInfo) {
  return dummyCapTable(info);
}
