// Catalogue of every shareholder register the dashboard can open.
// Safe to import on the client: no Node APIs, no seed generation.
import { SHARES_OUTSTANDING, auroraEquity } from "@/lib/data/aurora-equity";

export const AURORA_REGISTER_ID = "aurora-equity";
export const SEMANTIC_REGISTER_ID = "semantic-as";

export type RegisterInfo = {
  id: string;
  name: string;
  shortName: string;
  ticker: string;
  orgNr: string;
  asOf: string;
  shareClass: string;
  sharesOutstanding: number;
  colors: [string, string];
  /** Waiting on the official book (Semantic) rather than a transcribed real book. */
  sample: boolean;
  /** Has the historical batch transfer columns (Aurora only). */
  hasBatchColumns: boolean;
  href: string;
};

const aurora: RegisterInfo = {
  id: AURORA_REGISTER_ID,
  name: auroraEquity.name,
  shortName: "Aurora Equity",
  ticker: "AURA",
  orgNr: auroraEquity.orgNr,
  asOf: auroraEquity.asOf,
  shareClass: auroraEquity.shareClass,
  sharesOutstanding: SHARES_OUTSTANDING,
  colors: ["#0a84ff", "#5e5ce6"],
  sample: false,
  hasBatchColumns: true,
  href: "/dashboard",
};

const semantic: RegisterInfo = {
  id: SEMANTIC_REGISTER_ID,
  name: "Semantic AS",
  shortName: "Semantic AS",
  ticker: "SEM",
  orgNr: "—",
  asOf: auroraEquity.asOf,
  shareClass: "Ordinary shares",
  sharesOutstanding: 0,
  colors: ["#5e5ce6", "#bf5af2"],
  sample: true,
  hasBatchColumns: false,
  href: "/dashboard/semantic-as",
};

/** Companies you can share-trade in. Only these appear in the top-left switcher. */
export const registers: RegisterInfo[] = [aurora, semantic];

export function getRegisterInfo(id: string | null | undefined): RegisterInfo | null {
  if (!id) return null;
  return registers.find((r) => r.id === id) ?? null;
}

/** Resolves a request's register id, falling back to Aurora when none is given. */
export function resolveRegisterId(id: string | null | undefined): string | null {
  if (!id) return AURORA_REGISTER_ID;
  return getRegisterInfo(id)?.id ?? null;
}
