// Generated sample shareholder books for Aurora's portfolio companies.
// Deterministic per company (seeded), so every server start produces the same opening register.
// E-mail addresses use the reserved example.com domain so nothing can reach a real inbox.
import type { Shareholder, ShareholderKind } from "@/lib/data/aurora-equity";
import { getCompany, type Company } from "@/lib/data/companies";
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
  "Linnea", "Oskar", "Elin", "Viktor", "Tuva", "Kristian", "Marte", "Fredrik", "Liv", "Johan",
];

const LAST_NAMES = [
  "HANSEN", "JOHANSEN", "OLSEN", "LARSEN", "ANDERSEN", "PEDERSEN", "NILSEN", "KRISTIANSEN",
  "JENSEN", "KARLSEN", "BERG", "HAUGEN", "HAGEN", "EIDE", "SOLBERG", "STRAND", "LUND", "MOEN",
  "LINDQVIST", "SJÖBERG", "VIRTANEN", "MØLLER", "DAHL", "VIK", "AAS", "BAKKE", "ROLAND", "FOSS",
];

const CITIES: Record<string, string[]> = {
  Norway: ["OSLO", "BERGEN", "TRONDHEIM", "STAVANGER", "DRAMMEN", "TROMSØ", "ÅLESUND", "KRISTIANSAND"],
  Sweden: ["STOCKHOLM", "GÖTEBORG", "MALMÖ", "UPPSALA"],
  Denmark: ["KØBENHAVN", "AARHUS", "ODENSE"],
  Finland: ["HELSINKI", "ESPOO", "TAMPERE"],
  Netherlands: ["AMSTERDAM", "ROTTERDAM", "UTRECHT"],
  "United Kingdom": ["LONDON", "MANCHESTER", "EDINBURGH"],
};

const AURORA_STAKE: Record<Company["stage"], [number, number]> = {
  Buyout: [0.52, 0.68],
  Infrastructure: [0.44, 0.58],
  Growth: [0.26, 0.4],
  Venture: [0.16, 0.26],
};

function pick<T>(rand: Rand, list: T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function between(rand: Rand, [lo, hi]: [number, number]) {
  return lo + rand() * (hi - lo);
}

function orgNr(rand: Rand) {
  return String(910_000_000 + Math.floor(rand() * 89_999_999));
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
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9.]+/g, "")
    .replace(/\.+/g, ".");
  return `${local}@example.com`;
}

function slug(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

type Draft = {
  kind: ShareholderKind;
  name: string;
  firstName: string;
  investorId: string;
  address: string;
  postalCode: string;
  city: string;
  country: string;
  email: string;
  weight: number;
};

/** Splits `total` integer shares across weights; rounding remainder goes to index 0. */
function allocate(total: number, weights: number[]) {
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const out = weights.map((w) => Math.floor((total * w) / sum));
  out[0] += total - out.reduce((s, n) => s + n, 0);
  return out;
}

export function generatePortfolioShareholders(companySlug: string): Shareholder[] {
  const company = getCompany(companySlug);
  if (!company) return [];
  const rand = seeded(`${company.slug}-register-v1`);
  const total = company.sharesOutstanding;
  const homeCountry = company.hq.split(",").pop()?.trim() || "Norway";
  const homeCity = (company.hq.split(",")[0] ?? "Oslo").trim().toUpperCase();

  const auroraPct = between(rand, AURORA_STAKE[company.stage]);
  const ceoPct = between(rand, [0.012, 0.04]);
  const esopPct = between(rand, [0.03, 0.07]);
  const coInvestPct = between(rand, [0.16, 0.32]);
  const retailPct = Math.max(0.05, 1 - auroraPct - ceoPct - esopPct - coInvestPct);

  const drafts: Draft[] = [];

  drafts.push({
    kind: "company",
    name: "AURORA EQUITY AS",
    firstName: "",
    investorId: "938395063",
    address: "",
    postalCode: "",
    city: "OSLO",
    country: "Norway",
    email: "",
    weight: auroraPct,
  });

  const [ceoFirst, ...ceoRest] = company.ceo.replace(/^Dr\.\s*/, "").split(" ");
  drafts.push({
    kind: "person",
    name: ceoRest.join(" ").toUpperCase() || ceoFirst.toUpperCase(),
    firstName: ceoFirst.toUpperCase(),
    investorId: birthDate(rand),
    address: "",
    postalCode: "",
    city: homeCity,
    country: homeCountry,
    email: emailFor(ceoFirst, ...ceoRest),
    weight: ceoPct,
  });

  drafts.push({
    kind: "company",
    name: `${company.name.toUpperCase()} ANSATTE AS`,
    firstName: "Employee share plan",
    investorId: orgNr(rand),
    address: "",
    postalCode: "",
    city: homeCity,
    country: homeCountry,
    email: emailFor("esop", company.slug),
    weight: esopPct,
  });

  const investorCount = 3 + Math.floor(rand() * 3);
  const pool = [...CO_INVESTORS].sort(() => rand() - 0.5).slice(0, investorCount);
  const investorWeights = pool.map((_, i) => 1 / (i + 1.4) + rand() * 0.15);
  const investorSum = investorWeights.reduce((s, w) => s + w, 0);
  pool.forEach((inv, i) => {
    drafts.push({
      kind: "company",
      name: inv.name,
      firstName: "",
      investorId: orgNr(rand),
      address: "",
      postalCode: "",
      city: inv.city,
      country: inv.country,
      email: emailFor("post", slug(inv.name)),
      weight: (coInvestPct * investorWeights[i]) / investorSum,
    });
  });

  const personCount = 16 + Math.floor(rand() * 18);
  const personWeights = Array.from({ length: personCount }, (_, i) => Math.pow(i + 1, -0.9) * (0.6 + rand() * 0.8));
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
    const country = rand() < 0.75 ? homeCountry : pick(rand, Object.keys(CITIES));
    drafts.push({
      kind: "person",
      name: last,
      firstName: first.toUpperCase(),
      investorId: birthDate(rand),
      address: "",
      postalCode: "",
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
      contact: d.kind === "company" && d.firstName ? d.firstName : null,
      address: d.address,
      address2: "",
      postalCode: d.postalCode,
      city: d.city,
      country: d.country,
      email: d.email,
      shares: shares[i],
      openingShares: shares[i],
      stakeText: "",
      pct: 0,
      cumPct: 0,
      transfers: {},
    };
  });
}
