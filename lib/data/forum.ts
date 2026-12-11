import type { AuroraEquityRegister, Shareholder } from "@/lib/data/aurora-equity";

export type ForumVote = "pending" | "yes" | "no";
export type ForumOfferStatus = "open" | "matched" | "settled" | "declined" | "cancelled";

export type ForumOffer = {
  id: string;
  createdAt: string;
  updatedAt: string;
  shares: number;
  sellerEmail: string;
  sellerName: string;
  sellerHolderId: string;
  sellerHolderName: string;
  sellerVote: ForumVote;
  buyerEmail: string | null;
  buyerName: string | null;
  buyerHolderId: string | null;
  buyerHolderName: string | null;
  buyerVote: ForumVote;
  status: ForumOfferStatus;
  settledAt: string | null;
  settlementGroupId: string | null;
};

export type ForumMessage = {
  id: string;
  at: string;
  authorEmail: string;
  authorName: string;
  kind: "chat" | "offer" | "system" | "news";
  text: string;
  offerId: string | null;
  offer: ForumOffer | null;
};

export type ForumSnapshot = {
  messages: ForumMessage[];
  offers: ForumOffer[];
};

export type ForumActor = {
  email: string;
  name: string;
  canWrite: boolean;
  entity: string;
};

export type ForumHolderRole = "sell" | "buy";

export function normalizeEmail(email: string | null | undefined) {
  return (email ?? "").trim().toLowerCase();
}

export function holdersWithEmail(register: AuroraEquityRegister, email: string | null | undefined): Shareholder[] {
  const key = normalizeEmail(email);
  if (!key) return [];
  return register.shareholders.filter((h) => normalizeEmail(h.email) === key);
}

/**
 * The holding that belongs to this login.
 * A shared test inbox is copied onto many rows so mail never hits real shareholders —
 * that is not ownership. Several private holders with the same address → no "my shares".
 */
export function holderForEmail(register: AuroraEquityRegister, email: string | null | undefined): Shareholder | null {
  const matches = holdersWithEmail(register, email);
  if (!matches.length) return null;
  const persons = matches.filter((h) => h.kind === "person");
  if (persons.length > 1) return null;
  return persons[0] ?? matches[0] ?? null;
}

/**
 * Anyone — including registrar admins — may only sell or receive through
 * a holding that is uniquely theirs. Name is never an identity.
 */
export function holdersForActor(
  actor: ForumActor,
  register: AuroraEquityRegister,
  _role: ForumHolderRole = "sell"
): Shareholder[] {
  const mine = holderForEmail(register, actor.email);
  return mine ? [mine] : [];
}

export function actorCanUseHolder(
  actor: ForumActor,
  holder: Shareholder,
  register: AuroraEquityRegister,
  _role: ForumHolderRole = "sell"
) {
  const mine = holderForEmail(register, actor.email);
  return Boolean(mine && mine.id === holder.id);
}
