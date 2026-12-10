// Who gets an e-mail for each forum event. Pure: builds messages, sends nothing.
import type { AuroraEquityRegister } from "@/lib/data/aurora-equity";
import { testInboxList } from "@/lib/data/test-inboxes";

export type ForumEmail = {
  to: string[];
  subject: string;
  headline: string;
  lines: string[];
  cta: string;
};

export function activeMailEmails(register: AuroraEquityRegister) {
  const out = new Set<string>();
  for (const h of register.shareholders) {
    if (!h.activity) continue;
    const email = h.email.trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith("@example.com")) out.add(email);
  }
  return out;
}

/** Lower-cased, de-duplicated addresses. When test inboxes are set, real holders are never included. */
export function recipients(list: Array<string | null | undefined>, exclude: Array<string | null | undefined> = []) {
  const skip = new Set(exclude.filter(Boolean).map((e) => e!.trim().toLowerCase()));
  const allow = testInboxList();
  const out = new Set<string>();
  for (const raw of list) {
    const email = raw?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    if (email.endsWith("@example.com") || skip.has(email)) continue;
    if (allow.length && !allow.includes(email)) continue;
    out.add(email);
  }
  return [...out];
}

/** Drop any address that is not an Activity = Yes holder on this book. */
export function restrictEmailsToActiveHolders(register: AuroraEquityRegister, emails: ForumEmail[]): ForumEmail[] {
  const allowed = activeMailEmails(register);
  return emails
    .map((email) => ({ ...email, to: email.to.filter((addr) => allowed.has(addr.trim().toLowerCase())) }))
    .filter((email) => email.to.length > 0);
}

export function previewForumNotifyCount(
  register: AuroraEquityRegister,
  action: string,
  actorEmail: string,
  offer?: {
    sellerEmail: string;
    sellerHolderId: string;
    buyerEmail: string | null;
    buyerHolderId: string | null;
  } | null
) {
  const me = actorEmail.trim().toLowerCase();
  const allowed = activeMailEmails(register);
  const count = (list: Array<string | null | undefined>) => {
    const set = new Set<string>();
    for (const raw of list) {
      const email = raw?.trim().toLowerCase();
      if (!email || email === me || !allowed.has(email)) continue;
      set.add(email);
    }
    return set.size;
  };

  if (action === "post-chat" || action === "post-news") return count([...allowed]);
  if (action === "post-offer") return count([...allowed]);
  if (!offer) return 0;
  if (action === "interest") {
    return count([offer.sellerEmail, holderEmail(register, offer.sellerHolderId)]);
  }
  if (action === "vote" || action === "cancel") {
    return count([offer.sellerEmail, offer.buyerEmail, holderEmail(register, offer.sellerHolderId), holderEmail(register, offer.buyerHolderId)]);
  }
  return 0;
}

export function holderEmail(register: AuroraEquityRegister, holderId: string | null | undefined) {
  if (!holderId) return null;
  return register.shareholders.find((h) => h.id === holderId)?.email ?? null;
}

const n = (shares: number) => shares.toLocaleString("en-US");

export function newsPostedEmail(input: {
  registerName: string;
  register: AuroraEquityRegister;
  actorEmail: string;
  actorName: string;
  text: string;
}): ForumEmail {
  return {
    to: recipients(
      input.register.shareholders.filter((h) => h.activity).map((h) => h.email),
      [input.actorEmail]
    ),
    subject: `${input.registerName}: ${input.actorName} posted news`,
    headline: `News on ${input.registerName}`,
    lines: [`${input.actorName} posted:`, `“${input.text}”`],
    cta: "Open the forum",
  };
}

export function listingPostedEmail(input: {
  registerName: string;
  register: AuroraEquityRegister;
  actorEmail: string;
  actorName: string;
  holderName: string;
  side: "sell" | "buy";
  shares: number;
  note: string;
}): ForumEmail {
  const verb = input.side === "sell" ? "selling" : "buying";
  return {
    to: recipients(
      input.register.shareholders.filter((h) => h.activity).map((h) => h.email),
      [input.actorEmail]
    ),
    subject: `${input.registerName}: ${input.holderName} is ${verb} ${n(input.shares)} shares`,
    headline: `${input.holderName} is ${verb} shares`,
    lines: [
      `${input.holderName} posted that they are ${verb} ${n(input.shares)} shares on ${input.registerName} (by ${input.actorName}).`,
      ...(input.note ? [`“${input.note}”`] : []),
      "This is a public notice only. Price and replies stay in a private thread with the poster.",
    ],
    cta: "Open the register",
  };
}

export function offerPostedEmail(input: {
  registerName: string;
  register: AuroraEquityRegister;
  actorEmail: string;
  actorName: string;
  sellerHolderEmail: string | null;
  sellerHolderName: string;
  shares: number;
  note: string;
}): ForumEmail {
  return {
    to: recipients(
      input.register.shareholders.filter((h) => h.activity).map((h) => h.email),
      [input.actorEmail, input.sellerHolderEmail]
    ),
    subject: `${input.registerName}: ${input.sellerHolderName} is offering ${n(input.shares)} shares`,
    headline: `New share offer on ${input.registerName}`,
    lines: [
      `${input.sellerHolderName} has offered ${n(input.shares)} shares on the shareholder forum (posted by ${input.actorName}).`,
      ...(input.note ? [`“${input.note}”`] : []),
      "Open the forum if you would like to buy. The transfer is written to the register only after both sides vote yes.",
    ],
    cta: "Open the forum",
  };
}

export function interestEmail(input: {
  registerName: string;
  actorEmail: string;
  actorName: string;
  buyerHolderName: string;
  sellerEmail: string;
  sellerHolderEmail: string | null;
  shares: number;
}): ForumEmail {
  return {
    to: recipients([input.sellerEmail, input.sellerHolderEmail], [input.actorEmail]),
    subject: `${input.registerName}: a buyer is interested in your ${n(input.shares)} shares`,
    headline: "A buyer wants your shares",
    lines: [
      `${input.actorName} wants to buy your ${n(input.shares)} shares as ${input.buyerHolderName}.`,
      "Both of you now vote yes or no in the forum. Nothing moves until both say yes.",
    ],
    cta: "Vote in the forum",
  };
}

export function voteNeededEmail(input: {
  registerName: string;
  actorEmail: string;
  actorName: string;
  otherPartyEmail: string | null;
  otherHolderEmail: string | null;
  shares: number;
  sellerHolderName: string;
  buyerHolderName: string;
}): ForumEmail {
  return {
    to: recipients([input.otherPartyEmail, input.otherHolderEmail], [input.actorEmail]),
    subject: `${input.registerName}: your vote is needed (${n(input.shares)} shares)`,
    headline: "Your vote is needed",
    lines: [
      `${input.actorName} voted yes on the transfer of ${n(input.shares)} shares from ${input.sellerHolderName} to ${input.buyerHolderName}.`,
      "Vote yes to settle the trade, or no to decline it.",
    ],
    cta: "Vote in the forum",
  };
}

export function settledEmail(input: {
  registerName: string;
  emails: Array<string | null | undefined>;
  shares: number;
  sellerHolderName: string;
  buyerHolderName: string;
}): ForumEmail {
  return {
    to: recipients(input.emails),
    subject: `${input.registerName}: trade settled · ${n(input.shares)} shares`,
    headline: "Trade settled",
    lines: [
      `${n(input.shares)} shares moved from ${input.sellerHolderName} to ${input.buyerHolderName}.`,
      "Both sides voted yes. The debit and credit are written to the shareholder register and stakes are recalculated.",
    ],
    cta: "View the register",
  };
}

export function closedEmail(input: {
  registerName: string;
  actorEmail: string;
  actorName: string;
  otherPartyEmail: string | null;
  otherHolderEmail: string | null;
  shares: number;
  outcome: "declined" | "cancelled";
}): ForumEmail {
  return {
    to: recipients([input.otherPartyEmail, input.otherHolderEmail], [input.actorEmail]),
    subject: `${input.registerName}: offer ${input.outcome} (${n(input.shares)} shares)`,
    headline: `Offer ${input.outcome}`,
    lines: [
      input.outcome === "declined"
        ? `${input.actorName} voted no on the ${n(input.shares)}-share offer. No change was made to the register.`
        : `${input.actorName} cancelled the ${n(input.shares)}-share offer. No change was made to the register.`,
    ],
    cta: "Open the forum",
  };
}
