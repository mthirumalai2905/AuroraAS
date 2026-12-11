import { applyRegisterWriteOn, invalidateRegisterCache, loadEvents, loadRegister } from "@/lib/data/register-db";
import type { AuroraEquityRegister } from "@/lib/data/aurora-equity";
import type { RegisterEvent } from "@/lib/data/register-log";
import {
  actorCanUseHolder,
  holderForEmail,
  normalizeEmail,
  type ForumActor,
  type ForumMessage,
  type ForumOffer,
  type ForumSnapshot,
} from "@/lib/data/forum";
import { AURORA_REGISTER_ID, getRegisterInfo } from "@/lib/data/registers";
import { assertWordLimit } from "@/lib/data/trade";
import {
  closedEmail,
  holderEmail,
  interestEmail,
  newsPostedEmail,
  offerPostedEmail,
  settledEmail,
  voteNeededEmail,
  type ForumEmail,
} from "@/lib/data/forum-emails";
import { ensureSchema, getPool, query, queryOne, withTransaction, type Db } from "@/lib/data/pg";

export type { ForumActor, ForumMessage, ForumOffer, ForumSnapshot };

export type ForumWriteResult =
  | {
      ok: true;
      forum: ForumSnapshot;
      register?: AuroraEquityRegister;
      events?: RegisterEvent[];
      /** Notifications to send after the response (see app/api/forum/route.ts). */
      emails?: ForumEmail[];
    }
  | { ok: false; error: string };

type OfferRow = {
  id: string;
  created_at: string;
  updated_at: string;
  shares: number;
  seller_email: string;
  seller_name: string;
  seller_holder_id: string;
  seller_holder_name: string;
  seller_vote: string;
  buyer_email: string | null;
  buyer_name: string | null;
  buyer_holder_id: string | null;
  buyer_holder_name: string | null;
  buyer_vote: string;
  status: string;
  settled_at: string | null;
  settlement_group_id: string | null;
};

type MessageRow = {
  id: string;
  at: string;
  author_email: string;
  author_name: string;
  kind: string;
  text: string;
  offer_id: string | null;
};

function nid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function mapOffer(row: OfferRow): ForumOffer {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    shares: row.shares,
    sellerEmail: row.seller_email,
    sellerName: row.seller_name,
    sellerHolderId: row.seller_holder_id,
    sellerHolderName: row.seller_holder_name,
    sellerVote: row.seller_vote as ForumOffer["sellerVote"],
    buyerEmail: row.buyer_email,
    buyerName: row.buyer_name,
    buyerHolderId: row.buyer_holder_id,
    buyerHolderName: row.buyer_holder_name,
    buyerVote: row.buyer_vote as ForumOffer["buyerVote"],
    status: row.status as ForumOffer["status"],
    settledAt: row.settled_at,
    settlementGroupId: row.settlement_group_id,
  };
}

async function loadOffer(db: Db, registerId: string, id: string, forUpdate = false): Promise<ForumOffer | null> {
  const sql = forUpdate
    ? "SELECT * FROM forum_offers WHERE register_id = $1 AND id = $2 FOR UPDATE"
    : "SELECT * FROM forum_offers WHERE register_id = $1 AND id = $2";
  const row = await queryOne<OfferRow>(db, sql, [registerId, id]);
  return row ? mapOffer(row) : null;
}

async function loadOffers(db: Db, registerId: string): Promise<ForumOffer[]> {
  const rows = await query<OfferRow>(
    db,
    "SELECT * FROM forum_offers WHERE register_id = $1 ORDER BY created_at ASC",
    [registerId]
  );
  return rows.map(mapOffer);
}

async function loadMessages(db: Db, registerId: string): Promise<ForumMessage[]> {
  const offers = new Map((await loadOffers(db, registerId)).map((o) => [o.id, o]));
  const rows = await query<MessageRow>(
    db,
    "SELECT * FROM forum_messages WHERE register_id = $1 ORDER BY at ASC",
    [registerId]
  );
  return rows.map((row) => ({
    id: row.id,
    at: row.at,
    authorEmail: row.author_email,
    authorName: row.author_name,
    kind: row.kind as ForumMessage["kind"],
    text: row.text,
    offerId: row.offer_id,
    offer: row.offer_id ? offers.get(row.offer_id) ?? null : null,
  }));
}

async function loadForumFor(registerId: string): Promise<ForumSnapshot> {
  if (!getRegisterInfo(registerId)) throw new Error(`Unknown register "${registerId}".`);
  await ensureSchema();
  const db = getPool();
  return { messages: await loadMessages(db, registerId), offers: await loadOffers(db, registerId) };
}

export async function loadForum(registerId: string = AURORA_REGISTER_ID): Promise<ForumSnapshot> {
  return loadForumFor(registerId);
}

function canSellAs(actor: ForumActor, holder: Parameters<typeof actorCanUseHolder>[1], register: AuroraEquityRegister) {
  return actorCanUseHolder(actor, holder, register, "sell");
}

async function insertMessage(
  db: Db,
  registerId: string,
  input: {
    authorEmail: string;
    authorName: string;
    kind: ForumMessage["kind"];
    text: string;
    offerId?: string | null;
  }
) {
  await db.query(
    `INSERT INTO forum_messages (register_id, id, at, author_email, author_name, kind, text, offer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [registerId, nid("msg"), nowIso(), input.authorEmail, input.authorName, input.kind, input.text, input.offerId ?? null]
  );
}

async function persistOffer(db: Db, registerId: string, offer: ForumOffer) {
  await db.query(
    `UPDATE forum_offers SET
      updated_at = $1, shares = $2, seller_vote = $3, buyer_email = $4, buyer_name = $5,
      buyer_holder_id = $6, buyer_holder_name = $7, buyer_vote = $8, status = $9,
      settled_at = $10, settlement_group_id = $11
     WHERE register_id = $12 AND id = $13`,
    [
      offer.updatedAt,
      offer.shares,
      offer.sellerVote,
      offer.buyerEmail,
      offer.buyerName,
      offer.buyerHolderId,
      offer.buyerHolderName,
      offer.buyerVote,
      offer.status,
      offer.settledAt,
      offer.settlementGroupId,
      registerId,
      offer.id,
    ]
  );
}

function isParty(actor: ForumActor, email: string | null) {
  return Boolean(normalizeEmail(email) && normalizeEmail(email) === normalizeEmail(actor.email));
}

async function trySettle(
  db: Parameters<typeof applyRegisterWriteOn>[0],
  registerId: string,
  offer: ForumOffer
): Promise<ForumWriteResult | null> {
  if (offer.sellerVote !== "yes" || offer.buyerVote !== "yes") return null;
  if (!normalizeEmail(offer.buyerEmail) || !offer.buyerHolderName) {
    return { ok: false as const, error: "Buyer email is missing." };
  }

  const current = await loadOffer(db, registerId, offer.id, true);
  if (!current) return { ok: false as const, error: "Offer not found." };
  if (current.status === "settled") return { ok: true as const, forum: await loadForumFor(registerId) };

  const result = await applyRegisterWriteOn(db, registerId, `forum:${offer.sellerEmail}`, {
    action: "transfer-shares",
    source: "forum",
    shares: offer.shares,
    fromId: offer.sellerHolderId,
    toId: offer.buyerHolderId ?? "",
    toName: offer.buyerHolderName,
    toEmail: offer.buyerEmail,
  });
  if (!result.ok) return { ok: false as const, error: result.error };

  const credited = holderForEmail(result.register, offer.buyerEmail);
  const now = nowIso();
  const next: ForumOffer = {
    ...offer,
    buyerHolderId: credited?.id ?? offer.buyerHolderId,
    buyerHolderName: credited?.displayName ?? offer.buyerHolderName,
    status: "settled",
    settledAt: now,
    updatedAt: now,
    settlementGroupId: `forum-${offer.id}`,
  };
  await persistOffer(db, registerId, next);
  await insertMessage(db, registerId, {
    authorEmail: "system",
    authorName: "Forum",
    kind: "system",
    text: `Settled ${offer.shares.toLocaleString("en-US")} shares: ${offer.sellerHolderName} → ${next.buyerHolderName} (${offer.buyerEmail}). Stake written on this shareholder register.`,
    offerId: offer.id,
  });
  const registerName = getRegisterInfo(registerId)?.name ?? "Register";
  return {
    ok: true as const,
    forum: { messages: [], offers: [] },
    register: result.register,
    events: result.events,
    emails: [
      settledEmail({
        registerName,
        emails: [
          offer.sellerEmail,
          offer.buyerEmail,
          holderEmail(result.register, offer.sellerHolderId),
          holderEmail(result.register, next.buyerHolderId),
        ],
        shares: offer.shares,
        sellerHolderName: offer.sellerHolderName,
        buyerHolderName: next.buyerHolderName ?? "buyer",
      }),
    ],
  };
}

async function publishedForumResult(registerId: string, result: ForumWriteResult): Promise<ForumWriteResult> {
  if (!result.ok) return result;
  invalidateRegisterCache(registerId);
  return {
    ...result,
    forum: await loadForumFor(registerId),
    register: result.register ? await loadRegister(registerId) : result.register,
    events: result.events ? await loadEvents(registerId) : result.events,
  };
}

export async function applyForumWrite(
  registerId: string,
  actor: ForumActor,
  body: Record<string, unknown>
): Promise<ForumWriteResult> {
  const action = typeof body.action === "string" ? body.action : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";

  try {
    if (action === "post-offer" || action === "interest" || action === "vote" || action === "cancel") {
      return { ok: false, error: "Sell and buy start from your own shareholder row, not the forum." };
    }
    if (!getRegisterInfo(registerId)) return { ok: false, error: `Unknown register "${registerId}".` };
    await ensureSchema();
    const register = await loadRegister(registerId);
    const registerName = getRegisterInfo(registerId)?.name ?? "Register";

    const inner = await withTransaction(async (db): Promise<ForumWriteResult> => {

    if (action === "post-chat") {
      if (!text) return { ok: false, error: "Message cannot be empty." };
      const limit = assertWordLimit(text);
      if (limit) return { ok: false, error: limit };
      const kind = actor.canWrite ? "news" : "chat";
      await insertMessage(db, registerId, {
        authorEmail: actor.email,
        authorName: actor.name,
        kind,
        text,
      });
      const wantNotify = body.notify === true && actor.canWrite;
      return {
        ok: true as const,
        forum: { messages: [], offers: [] },
        emails: wantNotify
          ? [
              newsPostedEmail({
                registerName,
                register,
                actorEmail: actor.email,
                actorName: actor.name,
                text,
              }),
            ]
          : [],
      };
    }

    if (action === "post-offer") {
      const shares = Math.round(Number(body.shares));
      const holderId = typeof body.holderId === "string" ? body.holderId : "";
      const holder = register.shareholders.find((h) => h.id === holderId);
      if (!holder) return { ok: false, error: "Choose the holder you are offering from." };
      if (!canSellAs(actor, holder, register)) return { ok: false, error: "You cannot offer shares for that holder." };
      if (!Number.isInteger(shares) || shares <= 0) return { ok: false, error: "Share amount must be a positive integer." };
      if (holder.shares < shares) {
        return { ok: false, error: `${holder.displayName} only holds ${holder.shares.toLocaleString("en-US")} shares.` };
      }

      const now = nowIso();
      const offerId = nid("offer");
      await db.query(
        `INSERT INTO forum_offers (
          register_id, id, created_at, updated_at, shares, seller_email, seller_name, seller_holder_id, seller_holder_name,
          seller_vote, buyer_email, buyer_name, buyer_holder_id, buyer_holder_name, buyer_vote, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', NULL, NULL, NULL, NULL, 'pending', 'open')`,
        [registerId, offerId, now, now, shares, actor.email, actor.name, holder.id, holder.displayName]
      );

      await insertMessage(db, registerId, {
        authorEmail: actor.email,
        authorName: actor.name,
        kind: "offer",
        text: text || `Offering ${shares.toLocaleString("en-US")} shares from ${holder.displayName}. Anyone interested?`,
        offerId,
      });
      return {
        ok: true as const,
        forum: { messages: [], offers: [] },
        emails: [
          offerPostedEmail({
            registerName,
            register,
            actorEmail: actor.email,
            actorName: actor.name,
            sellerHolderEmail: holder.email,
            sellerHolderName: holder.displayName,
            shares,
            note: text,
          }),
        ],
      };
    }

    if (action === "interest") {
      const offerId = typeof body.offerId === "string" ? body.offerId : "";
      const holderId = typeof body.holderId === "string" ? body.holderId : "";
      const offer = await loadOffer(db, registerId, offerId, true);
      if (!offer) return { ok: false, error: "Offer not found." };
      if (offer.status !== "open") return { ok: false, error: "This offer is no longer open." };
      if (isParty(actor, offer.sellerEmail)) return { ok: false, error: "Seller cannot take their own offer." };
      if (normalizeEmail(holderEmail(register, offer.sellerHolderId)) === normalizeEmail(actor.email)) {
        return { ok: false, error: "You cannot buy a holding that is already tied to your email." };
      }

      const requested = holderId ? register.shareholders.find((h) => h.id === holderId) : undefined;
      const holder =
        requested && actorCanUseHolder(actor, requested, register, "buy")
          ? requested
          : holderForEmail(register, actor.email);
      const buyerHolderName = holder?.displayName ?? actor.name;
      if (holder && holder.id === offer.sellerHolderId) {
        return { ok: false, error: "Buyer and seller cannot be the same holder." };
      }

      await persistOffer(db, registerId, {
        ...offer,
        updatedAt: nowIso(),
        buyerEmail: actor.email,
        buyerName: actor.name,
        buyerHolderId: holder?.id ?? null,
        buyerHolderName,
        buyerVote: "pending",
        status: "matched",
      });
      await insertMessage(db, registerId, {
        authorEmail: actor.email,
        authorName: actor.name,
        kind: "system",
        text: holder
          ? `${actor.name} (${actor.email}) is interested as ${holder.displayName}. Both sides vote yes or no.`
          : `${actor.name} (${actor.email}) is interested. If both vote yes they will be added to this register with the shares.`,
        offerId,
      });
      return {
        ok: true as const,
        forum: { messages: [], offers: [] },
        emails: [
          interestEmail({
            registerName,
            actorEmail: actor.email,
            actorName: actor.name,
            buyerHolderName,
            sellerEmail: offer.sellerEmail,
            sellerHolderEmail: holderEmail(register, offer.sellerHolderId),
            shares: offer.shares,
          }),
        ],
      };
    }

    if (action === "vote") {
      const offerId = typeof body.offerId === "string" ? body.offerId : "";
      const vote = body.vote === "yes" || body.vote === "no" ? body.vote : "";
      const offer = await loadOffer(db, registerId, offerId, true);
      if (!offer) return { ok: false, error: "Offer not found." };
      if (offer.status === "settled" || offer.status === "declined" || offer.status === "cancelled") {
        return { ok: false, error: "This offer is already closed." };
      }
      if (!vote) return { ok: false, error: "Vote must be yes or no." };

      const isSeller = isParty(actor, offer.sellerEmail);
      const isBuyer = isParty(actor, offer.buyerEmail);
      if (!isSeller && !isBuyer) return { ok: false, error: "Only the two parties can vote." };

      const next: ForumOffer = {
        ...offer,
        updatedAt: nowIso(),
        sellerVote: isSeller ? vote : offer.sellerVote,
        buyerVote: isBuyer ? vote : offer.buyerVote,
      };

      if (next.sellerVote === "no" || next.buyerVote === "no") {
        next.status = "declined";
        await persistOffer(db, registerId, next);
        await insertMessage(db, registerId, {
          authorEmail: "system",
          authorName: "Forum",
          kind: "system",
          text: `${actor.name} voted no. Offer declined. No register change.`,
          offerId,
        });
        return {
          ok: true as const,
          forum: { messages: [], offers: [] },
          emails: [
            closedEmail({
              registerName,
              actorEmail: actor.email,
              actorName: actor.name,
              otherPartyEmail: isSeller ? offer.buyerEmail : offer.sellerEmail,
              otherHolderEmail: holderEmail(register, isSeller ? offer.buyerHolderId : offer.sellerHolderId),
              shares: offer.shares,
              outcome: "declined",
            }),
          ],
        };
      }

      await persistOffer(db, registerId, next);
      if (next.sellerVote === "yes" && next.buyerVote === "yes") {
        const settled = await trySettle(db, registerId, next);
        if (settled && !settled.ok) throw new Error(settled.error);
        if (settled) return settled;
      }
      const waitingOnOther = vote === "yes" && (isSeller ? next.buyerVote : next.sellerVote) === "pending";
      return {
        ok: true as const,
        forum: { messages: [], offers: [] },
        emails: waitingOnOther
          ? [
              voteNeededEmail({
                registerName,
                actorEmail: actor.email,
                actorName: actor.name,
                otherPartyEmail: isSeller ? offer.buyerEmail : offer.sellerEmail,
                otherHolderEmail: holderEmail(register, isSeller ? offer.buyerHolderId : offer.sellerHolderId),
                shares: offer.shares,
                sellerHolderName: offer.sellerHolderName,
                buyerHolderName: offer.buyerHolderName ?? "buyer",
              }),
            ]
          : [],
      };
    }

    if (action === "cancel") {
      const offerId = typeof body.offerId === "string" ? body.offerId : "";
      const offer = await loadOffer(db, registerId, offerId, true);
      if (!offer) return { ok: false, error: "Offer not found." };
      if (!isParty(actor, offer.sellerEmail) && !actor.canWrite) {
        return { ok: false, error: "Only the seller can cancel." };
      }
      if (offer.status === "settled") return { ok: false, error: "A settled offer cannot be cancelled." };
      await persistOffer(db, registerId, { ...offer, status: "cancelled", updatedAt: nowIso() });
      await insertMessage(db, registerId, {
        authorEmail: "system",
        authorName: "Forum",
        kind: "system",
        text: `Offer cancelled by ${actor.name}.`,
        offerId,
      });
      return {
        ok: true as const,
        forum: { messages: [], offers: [] },
        emails: offer.buyerEmail
          ? [
              closedEmail({
                registerName,
                actorEmail: actor.email,
                actorName: actor.name,
                otherPartyEmail: offer.buyerEmail,
                otherHolderEmail: holderEmail(register, offer.buyerHolderId),
                shares: offer.shares,
                outcome: "cancelled",
              }),
            ]
          : [],
      };
    }

    return { ok: false, error: "Unsupported forum action." };
    });

    return publishedForumResult(registerId, inner);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Forum write failed." };
  }
}
