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

/** Prefer an existing person row for this email; otherwise the first holding. */
export function holderForEmail(register: AuroraEquityRegister, email: string | null | undefined): Shareholder | null {
  const matches = holdersWithEmail(register, email);
  return matches.find((h) => h.kind === "person") ?? matches[0] ?? null;
}

/**
 * Anyone — including registrar admins — may only sell or receive through
 * holdings whose email matches theirs. Name is never an identity.
 */
export function holdersForActor(
  actor: ForumActor,
  register: AuroraEquityRegister,
  _role: ForumHolderRole = "sell"
): Shareholder[] {
  return holdersWithEmail(register, actor.email);
}

export function actorCanUseHolder(
  actor: ForumActor,
  holder: Shareholder,
  _role: ForumHolderRole = "sell"
) {
  return normalizeEmail(holder.email) === normalizeEmail(actor.email);
}
