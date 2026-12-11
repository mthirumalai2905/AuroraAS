export const MAX_TRADE_WORDS = 2000;

export type TradeSide = "sell" | "buy";

export type TradeListing = {
  id: string;
  createdAt: string;
  updatedAt: string;
  holderId: string;
  holderName: string;
  authorEmail: string;
  authorName: string;
  side: TradeSide;
  shares: number;
  /** Asking price shown on the book. Agreed price is never stored. */
  price: string;
  note: string;
  active: boolean;
  forumMessageId: string | null;
};

export type TradeThreadMessage = {
  id: string;
  at: string;
  authorEmail: string;
  authorName: string;
  text: string;
};

export type TradeThread = {
  id: string;
  listingId: string;
  createdAt: string;
  updatedAt: string;
  posterEmail: string;
  posterName: string;
  counterpartyEmail: string;
  counterpartyName: string;
  counterpartyHolderId: string | null;
  status: "open" | "closed";
  listing: TradeListing | null;
  messages: TradeThreadMessage[];
};

export type TradeSnapshot = {
  listings: TradeListing[];
  threads: TradeThread[];
};

export function wordCount(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function assertWordLimit(text: string) {
  const n = wordCount(text);
  if (n > MAX_TRADE_WORDS) {
    return `Keep it to ${MAX_TRADE_WORDS.toLocaleString("en-US")} words (now ${n.toLocaleString("en-US")}).`;
  }
  return null;
}

export function listingIntro(listing: Pick<TradeListing, "holderName" | "side" | "shares" | "price" | "note">) {
  const verb = listing.side === "sell" ? "selling" : "buying";
  const ask = listing.price.trim() ? ` asking ${listing.price.trim()}` : "";
  const head = `${listing.holderName} is ${verb} ${listing.shares.toLocaleString("en-US")} shares${ask}.`;
  const note = listing.note.trim();
  return note ? `${head}\n\n${note}` : head;
}

export function formatOffer(listing: Pick<TradeListing, "shares" | "price">) {
  const shares = listing.shares.toLocaleString("en-US");
  const price = listing.price.trim();
  return price ? `${shares} @ ${price}` : `${shares} shares`;
}
