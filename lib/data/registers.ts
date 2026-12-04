// Catalogue of every shareholder register the dashboard can open.
// Safe to import on the client: no Node APIs, no seed generation.
import { SHARES_OUTSTANDING, auroraEquity } from "@/lib/data/aurora-equity";
import { activeCompanies, type Company } from "@/lib/data/companies";

export const AURORA_REGISTER_ID = "aurora-equity";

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
  /** Generated sample register rather than a transcribed real book. */
  sample: boolean;
  /** Has the 24 historical October batch transfer columns (Aurora only). */
  hasBatchColumns: boolean;
  href: string;
};

function companyOrgNr(c: Company) {
  // Deterministic 9-digit number starting with 9 (Norwegian org nr shape).
  let h = 0;
  for (const ch of c.slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const digits = String(900_000_000 + (h % 99_999_999)).padStart(9, "9");
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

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

const portfolio: RegisterInfo[] = activeCompanies.map((c) => ({
  id: c.slug,
  name: c.name,
  shortName: c.name,
  ticker: c.ticker,
  orgNr: companyOrgNr(c),
  asOf: auroraEquity.asOf,
  shareClass: "Ordinary shares",
  sharesOutstanding: c.sharesOutstanding,
  colors: c.colors,
  sample: true,
  hasBatchColumns: false,
  href: `/dashboard/${c.slug}`,
}));

export const registers: RegisterInfo[] = [aurora, ...portfolio];

export function getRegisterInfo(id: string | null | undefined): RegisterInfo | null {
  if (!id) return null;
  return registers.find((r) => r.id === id) ?? null;
}

/** Resolves a request's register id, falling back to Aurora when none is given. */
export function resolveRegisterId(id: string | null | undefined): string | null {
  if (!id) return AURORA_REGISTER_ID;
  return getRegisterInfo(id)?.id ?? null;
}
