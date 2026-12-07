// Display-only dummy shareholder books for portfolio companies and for
// company-holders on the Aurora register. Deterministic per id. Emails are
// example.com so nothing can reach a real inbox. Never persisted to Neon.
import type { Shareholder, ShareholderKind } from "@/lib/data/aurora-equity";
import { auroraEquity } from "@/lib/data/aurora-equity";
import { composeRegister } from "@/lib/data/register-log";
import type { RegisterInfo } from "@/lib/data/registers";
import { seeded } from "@/lib/utils";

type Rand = () => number;

const CO_INVESTORS = [
  { name: "FJELLHEIM CAPITAL AS", city: "OSLO", country: "Norway" },
  { name: "NORDKAPP VENTURES AS", city: "TROMSØ", country: "Norway" },
  { name: "SKAGERRAK PENSJON AS", city: "KRISTIANSAND", country: "Norway" },
  { name: "LOFOTEN HOLDING AS", city: "BODØ", country: "Norway" },
  { name: "VESTLAND INVEST AS", city: "BERGEN", country: "Norway" },
  { name: "ØRESUND KAPITAL AB", city: "MALMÖ", country: "Sweden" },
  { name: "NORRSKEN TILLVÄXT AB", city: "STOCKHOLM", country: "Sweden" },
  { name: "KARELIA PARTNERS OY", city: "HELSINKI", country: "Finland" },
  { name: "JYLLAND FAMILIEKONTOR APS", city: "AARHUS", country: "Denmark" },
  { name: "POLARIS PENSION AS", city: "OSLO", country: "Norway" },
  { name: "TRONDHEIM TEKNOLOGI INVEST AS", city: "TRONDHEIM", country: "Norway" },
  { name: "HARDANGER EIENDOM AS", city: "BERGEN", country: "Norway" },
  { name: "GÖTA HOLDING AB", city: "GÖTEBORG", country: "Sweden" },
  { name: "SJÆLLAND INVEST APS", city: "KØBENHAVN", country: "Denmark" },
];

const FIRST_NAMES = [
  "Ingrid", "Ola", "Kari", "Lars", "Sigrid", "Erik", "Nora", "Magnus", "Astrid", "Henrik",
  "Silje", "Jonas", "Maja", "Anders", "Thea", "Emil", "Ida", "Sander", "Hanne", "Mats",
];

const LAST_NAMES = [
  "HANSEN", "JOHANSEN", "OLSEN", "LARSEN", "ANDERSEN", "PEDERSEN", "NILSEN", "KRISTIANSEN",
  "JENSEN", "KARLSEN", "BERG", "HAUGEN", "HAGEN", "EIDE", "SOLBERG", "STRAND", "LUND", "MOEN",
];

const CITIES: Record<string, string[]> = {
  Norway: ["OSLO", "BERGEN", "TRONDHEIM", "STAVANGER", "DRAMMEN", "TROMSØ"],
  Sweden: ["STOCKHOLM", "GÖTEBORG", "MALMÖ"],
  Denmark: ["KØBENHAVN", "AARHUS"],
  Finland: ["HELSINKI", "TAMPERE"],
};

const PALETTES: [string, string][] = [
  ["#0a84ff", "#5e5ce6"],
  ["#5eead4", "#38bdf8"],
  ["#a78bfa", "#60a5fa"],
  ["#fb7185", "#f97316"],
  ["#34d399", "#0ea5e9"],
  ["#fbbf24", "#f97316"],
  ["#818cf8", "#c084fc"],
  ["#22d3ee", "#6366f1"],
];

function pick<T>(rand: Rand, list: T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function orgNrDigits(rand: Rand) {
  return String(910_000_000 + Math.floor(rand() * 89_999_999));
}

function formatOrgNr(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 9) return raw;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

function birthDate(rand: Rand) {
  const d = 1 + Math.floor(rand() * 28);
  const m = 1 + Math.floor(rand() * 12);
  const y = 1950 + Math.floor(rand() * 50);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function emailFor(...parts: string[]) {
  const local = parts
    .join(".")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9.]+/g, "")
    .replace(/\.+/g, ".");
  return `${local || "holder"}@example.com`;
}

function slug(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function tickerFromName(name: string) {
  const letters = name.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (letters.length >= 4) return letters.slice(0, 4);
  return (letters + "CO").slice(0, 4);
}

export function nameFromBookId(id: string) {
  return id
    .replace(/-co$/, "")
    .replace(/-\d+$/, "")
    .replace(/-/g, " ")
    .trim()
    .toUpperCase();
}

function allocate(total: number, weights: number[]) {
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const out = weights.map((w) => Math.floor((total * w) / sum));
  out[0] += total - out.reduce((s, n) => s + n, 0);
  return out;
}

type Draft = {
  kind: ShareholderKind;
  name: string;
  firstName: string;
  investorId: string;
  city: string;
  country: string;
  email: string;
  weight: number;
};

export function isSampleBookId(id: string) {
  return /^[a-z0-9][a-z0-9-]*$/i.test(id);
}

export function dummyRegisterInfo(input: {
  id: string;
  name: string;
  orgNr?: string | null;
  ticker?: string;
  sharesOutstanding?: number;
  colors?: [string, string];
}): RegisterInfo {
  const rand = seeded(`book-meta-${input.id}`);
  const outstanding =
    input.sharesOutstanding && input.sharesOutstanding > 0
      ? input.sharesOutstanding
      : 2_000_000 + Math.floor(rand() * 20) * 500_000;
  const digits = (input.orgNr ?? "").replace(/\D/g, "");
  return {
    id: input.id,
    name: input.name,
    shortName: input.name,
    ticker: input.ticker ?? tickerFromName(input.name),
    orgNr: digits.length === 9 ? formatOrgNr(digits) : formatOrgNr(orgNrDigits(rand)),
    asOf: auroraEquity.asOf,
    shareClass: "Ordinary shares",
    sharesOutstanding: outstanding,
    colors: input.colors ?? PALETTES[Math.floor(rand() * PALETTES.length)]!,
    sample: true,
    hasBatchColumns: false,
    href: `/dashboard/${input.id}`,
  };
}

export function generateDummyShareholders(info: RegisterInfo): Shareholder[] {
  const rand = seeded(`${info.id}-dummy-book-v1`);
  const total = Math.max(info.sharesOutstanding, 1);
  const homeCountry = "Norway";
  const homeCity = "OSLO";

  const auroraPct = 0.18 + rand() * 0.16;
  const coInvestPct = 0.28 + rand() * 0.12;
  const retailPct = Math.max(0.22, 1 - auroraPct - coInvestPct);

  const drafts: Draft[] = [];
  drafts.push({
    kind: "company",
    name: "AURORA EQUITY AS",
    firstName: "",
    investorId: "938395063",
    city: "OSLO",
    country: "Norway",
    email: emailFor("ir", "aurora"),
    weight: auroraPct,
  });

  const investorCount = 4 + Math.floor(rand() * 3);
  const pool = [...CO_INVESTORS].sort(() => rand() - 0.5).slice(0, investorCount);
  const investorWeights = pool.map((_, i) => 1 / (i + 1.35) + rand() * 0.12);
  const investorSum = investorWeights.reduce((s, w) => s + w, 0);
  pool.forEach((inv, i) => {
    drafts.push({
      kind: "company",
      name: inv.name,
      firstName: "",
      investorId: orgNrDigits(rand),
      city: inv.city,
      country: inv.country,
      email: emailFor("post", slug(inv.name)),
      weight: (coInvestPct * investorWeights[i]) / investorSum,
    });
  });

  const personCount = 8 + Math.floor(rand() * 8);
  const personWeights = Array.from({ length: personCount }, (_, i) => Math.pow(i + 1, -0.85) * (0.55 + rand() * 0.7));
  const personSum = personWeights.reduce((s, w) => s + w, 0);
  const usedNames = new Set<string>();
  for (let i = 0; i < personCount; i++) {
    let first = pick(rand, FIRST_NAMES);
    let last = pick(rand, LAST_NAMES);
    for (let tries = 0; usedNames.has(`${last} ${first}`) && tries < 8; tries++) {
      first = pick(rand, FIRST_NAMES);
      last = pick(rand, LAST_NAMES);
    }
    usedNames.add(`${last} ${first}`);
    const country = rand() < 0.8 ? homeCountry : pick(rand, Object.keys(CITIES));
    drafts.push({
      kind: "person",
      name: last,
      firstName: first.toUpperCase(),
      investorId: birthDate(rand),
      city: pick(rand, CITIES[country] ?? [homeCity]),
      country,
      email: emailFor(first, last),
      weight: (retailPct * personWeights[i]) / personSum,
    });
  }

  const shares = allocate(
    total,
    drafts.map((d) => d.weight)
  );

  const seen = new Map<string, number>();
  return drafts.map((d, i) => {
    let id = slug(`${d.name}-${d.firstName || "co"}`) || `holder-${i}`;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    if (n) id = `${id}-${n + 1}`;
    const displayName = d.firstName && d.kind === "person" ? `${d.name} ${d.firstName}` : d.name;
    return {
      id,
      rank: i + 1,
      kind: d.kind,
      name: d.name,
      firstName: d.firstName,
      displayName,
      investorId: d.investorId,
      orgNr: d.kind === "company" ? d.investorId : null,
      contact: null,
      address: "",
      address2: "",
      postalCode: "",
      city: d.city,
      country: d.country,
      email: d.email,
      shares: shares[i] ?? 0,
      openingShares: shares[i] ?? 0,
      stakeText: "",
      pct: 0,
      cumPct: 0,
      transfers: {},
      activity: false,
    };
  });
}

export function dummyCapTable(info: RegisterInfo) {
  return composeRegister(generateDummyShareholders(info), {
    name: info.name,
    orgNr: info.orgNr,
    asOf: info.asOf,
    shareClass: info.shareClass,
  });
}
