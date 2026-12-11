import type { ForumActor } from "@/lib/data/forum";
import { actorCanUseHolder, holderForEmail, normalizeEmail } from "@/lib/data/forum";
import type { ForumEmail } from "@/lib/data/forum-emails";
import { listingPostedEmail } from "@/lib/data/forum-emails";
import { ensureSchema, getPool, lockRegister, query, queryOne, withTransaction, type Db } from "@/lib/data/pg";
import { loadRegister } from "@/lib/data/register-db";
import { getRegisterInfo } from "@/lib/data/registers";
import {
  assertWordLimit,
  type TradeListing,
  type TradeSnapshot,
  type TradeThread,
  type TradeThreadMessage,
  type TradeSide,
} from "@/lib/data/trade";

export type TradeWriteResult =
  | { ok: true; trade: TradeSnapshot; emails?: ForumEmail[] }
  | { ok: false; error: string };

type ListingRow = {
  id: string;
  created_at: string;
  updated_at: string;
  holder_id: string;
  holder_name: string;
  author_email: string;
  author_name: string;
  side: string;
  shares: number;
  price: string | null;
  note: string;
  active: boolean;
  forum_message_id: string | null;
};

type ThreadRow = {
  id: string;
  listing_id: string;
  created_at: string;
  updated_at: string;
  poster_email: string;
  poster_name: string | null;
  counterparty_email: string;
  counterparty_name: string;
  counterparty_holder_id: string | null;
  status: string;
};

type ThreadMessageRow = {
  id: string;
  at: string;
  author_email: string;
  author_name: string;
  text: string;
};

function nid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function mapListing(row: ListingRow): TradeListing {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    holderId: row.holder_id,
    holderName: row.holder_name,
    authorEmail: row.author_email,
    authorName: row.author_name,
    side: row.side as TradeSide,
    shares: row.shares,
    price: row.price ?? "",
    note: row.note,
    active: row.active,
    forumMessageId: row.forum_message_id,
  };
}

function hideForeignEmails(listing: TradeListing, email: string, admin: boolean): TradeListing {
  if (admin || normalizeEmail(listing.authorEmail) === normalizeEmail(email)) return listing;
  return { ...listing, authorEmail: "" };
}

async function loadListings(db: Db, registerId: string): Promise<TradeListing[]> {
  const rows = await query<ListingRow>(
    db,
    "SELECT * FROM trade_listings WHERE register_id = $1 ORDER BY updated_at DESC",
    [registerId]
  );
  return rows.map(mapListing);
}

async function loadListing(db: Db, registerId: string, id: string, forUpdate = false): Promise<TradeListing | null> {
  const sql = forUpdate
    ? "SELECT * FROM trade_listings WHERE register_id = $1 AND id = $2 FOR UPDATE"
    : "SELECT * FROM trade_listings WHERE register_id = $1 AND id = $2";
  const row = await queryOne<ListingRow>(db, sql, [registerId, id]);
  return row ? mapListing(row) : null;
}

async function loadThreadMessages(db: Db, registerId: string, threadId: string): Promise<TradeThreadMessage[]> {
  const rows = await query<ThreadMessageRow>(
    db,
    `SELECT id, at, author_email, author_name, text
     FROM trade_thread_messages WHERE register_id = $1 AND thread_id = $2 ORDER BY at ASC`,
    [registerId, threadId]
  );
  return rows.map((row) => ({
    id: row.id,
    at: row.at,
    authorEmail: row.author_email,
    authorName: row.author_name,
    text: row.text,
  }));
}

async function loadThreadsForUser(
  db: Db,
  registerId: string,
  email: string,
  listings: TradeListing[],
  admin = false
): Promise<TradeThread[]> {
  const me = normalizeEmail(email);
  const rows = await query<ThreadRow>(
    db,
    admin
      ? `SELECT * FROM trade_threads WHERE register_id = $1 ORDER BY updated_at DESC`
      : `SELECT * FROM trade_threads
         WHERE register_id = $1 AND (poster_email = $2 OR counterparty_email = $2)
         ORDER BY updated_at DESC`,
    admin ? [registerId] : [registerId, me]
  );
  const byId = new Map(listings.map((l) => [l.id, l]));
  const out: TradeThread[] = [];
  for (const row of rows) {
    out.push({
      id: row.id,
      listingId: row.listing_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      posterEmail: row.poster_email,
      posterName: row.poster_name ?? "",
      counterpartyEmail: row.counterparty_email,
      counterpartyName: row.counterparty_name,
      counterpartyHolderId: row.counterparty_holder_id,
      status: row.status === "closed" ? "closed" : "open",
      listing: byId.get(row.listing_id) ?? null,
      messages: await loadThreadMessages(db, registerId, row.id),
    });
  }
  return out;
}

export async function loadTrade(registerId: string, email: string, admin = false): Promise<TradeSnapshot> {
  if (!getRegisterInfo(registerId)) throw new Error(`Unknown register "${registerId}".`);
  await ensureSchema();
  const db = getPool();
  const listings = await loadListings(db, registerId);
  const threads = await loadThreadsForUser(db, registerId, email, listings, admin);
  return snapshotForUser(listings, threads, email, admin);
}

function snapshotForUser(
  listings: TradeListing[],
  threads: TradeThread[],
  email: string,
  admin = false
): TradeSnapshot {
  const me = normalizeEmail(email);
  return {
    listings: listings
      .filter((l) => l.active || normalizeEmail(l.authorEmail) === me)
      .map((l) => hideForeignEmails(l, email, admin)),
    threads,
  };
}

export const SUPPORT_EMAIL = "support@synx.tools";

function formatPostal(holder: { name: string; firstName: string; address: string; address2: string; postalCode: string; city: string; country: string }) {
  return [
    [holder.name, holder.firstName].filter(Boolean).join(" "),
    holder.address,
    holder.address2,
    [holder.postalCode, holder.city].filter(Boolean).join(" "),
    holder.country,
  ]
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

export type SubscriptionFormData = {
  company: string;
  orgNr: string;
  sellerName: string;
  sellerAddress: string;
  buyerName: string;
  buyerAddress: string;
  supportEmail: string;
  asking: string;
};

export async function loadSubscriptionForm(
  registerId: string,
  threadId: string,
  email: string,
  admin: boolean
): Promise<SubscriptionFormData | { error: string }> {
  if (!getRegisterInfo(registerId)) return { error: "Unknown register." };
  await ensureSchema();
  const db = getPool();
  const me = normalizeEmail(email);
  const thread = await queryOne<ThreadRow>(
    db,
    "SELECT * FROM trade_threads WHERE register_id = $1 AND id = $2",
    [registerId, threadId]
  );
  if (!thread) return { error: "Thread not found." };
  const party =
    normalizeEmail(thread.poster_email) === me || normalizeEmail(thread.counterparty_email) === me;
  if (!party && !admin) return { error: "This conversation is private." };
  const register = await loadRegister(registerId);
  const listing = thread.listing_id.startsWith("dm:")
    ? null
    : await loadListing(db, registerId, thread.listing_id);
  const poster = register.shareholders.find((h) => normalizeEmail(h.email) === normalizeEmail(thread.poster_email));
  const counter = register.shareholders.find(
    (h) => normalizeEmail(h.email) === normalizeEmail(thread.counterparty_email)
  );
  const sellSide = listing?.side !== "buy";
  const seller = sellSide ? poster : counter;
  const buyer = sellSide ? counter : poster;
  const info = getRegisterInfo(registerId);
  return {
    company: info?.name ?? register.name,
    orgNr: info?.orgNr ?? register.orgNr,
    sellerName: seller?.displayName ?? "",
    sellerAddress: seller ? formatPostal(seller) : "",
    buyerName: buyer?.displayName ?? "",
    buyerAddress: buyer ? formatPostal(buyer) : "",
    supportEmail: SUPPORT_EMAIL,
    asking: listing ? `${listing.side === "sell" ? "Offer to sell" : "Offer to buy"} ${listing.shares.toLocaleString("en-US")} shares${listing.price ? ` @ ${listing.price}` : ""}` : "",
  };
}

export async function applyTradeWrite(
  registerId: string,
  actor: ForumActor,
  body: Record<string, unknown>
): Promise<TradeWriteResult> {
  const action = typeof body.action === "string" ? body.action : "";
  try {
    if (!getRegisterInfo(registerId)) return { ok: false, error: `Unknown register "${registerId}".` };
    await ensureSchema();
    const register = await loadRegister(registerId);
    const registerName = getRegisterInfo(registerId)?.name ?? "Register";
    const me = normalizeEmail(actor.email);

    const inner = await withTransaction(async (db): Promise<TradeWriteResult> => {
      await lockRegister(db, registerId);

      const admin = actor.canWrite;
      const snap = async (): Promise<TradeWriteResult> => {
        const listings = await loadListings(db, registerId);
        const threads = await loadThreadsForUser(db, registerId, me, listings, admin);
        return { ok: true, trade: snapshotForUser(listings, threads, me, admin) };
      };

      if (action === "create-listing") {
        const holderId = typeof body.holderId === "string" ? body.holderId : "";
        const holder = register.shareholders.find((h) => h.id === holderId);
        if (!holder) return { ok: false, error: "Choose your own holding." };
        if (!actorCanUseHolder(actor, holder, register)) {
          return { ok: false, error: "You can only post an offer on a holding registered to your email." };
        }
        const side: TradeSide = body.side === "buy" ? "buy" : body.side === "sell" ? "sell" : ("" as TradeSide);
        if (side !== "sell" && side !== "buy") return { ok: false, error: "Choose sell or buy." };
        const shares = Math.round(Number(body.shares));
        if (!Number.isInteger(shares) || shares <= 0) return { ok: false, error: "Enter how many shares." };
        if (side === "sell" && holder.shares < shares) {
          return { ok: false, error: `${holder.displayName} only holds ${holder.shares.toLocaleString("en-US")} shares.` };
        }
        const price = typeof body.price === "string" ? body.price.trim() : "";
        if (!price) return { ok: false, error: "Enter the asking price. The price you later agree is never shown here." };
        const note = typeof body.note === "string" ? body.note.trim() : "";
        const limit = assertWordLimit(`${price} ${note}`);
        if (limit) return { ok: false, error: limit };
        const now = nowIso();
        const existing = await queryOne<ListingRow>(
          db,
          `SELECT * FROM trade_listings
           WHERE register_id = $1 AND holder_id = $2 AND side = $3 AND author_email = $4
           ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`,
          [registerId, holder.id, side, me]
        );
        if (existing) {
          await db.query(
            `UPDATE trade_listings
             SET shares = $1, price = $2, note = $3, active = TRUE, holder_name = $4, updated_at = $5
             WHERE register_id = $6 AND id = $7`,
            [shares, price, note, holder.displayName, now, registerId, existing.id]
          );
        } else {
          await db.query(
            `INSERT INTO trade_listings (
              register_id, id, created_at, updated_at, holder_id, holder_name, author_email, author_name,
              side, shares, price, note, active, forum_message_id
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,NULL)`,
            [
              registerId,
              nid("list"),
              now,
              now,
              holder.id,
              holder.displayName,
              me,
              actor.name,
              side,
              shares,
              price,
              note,
            ]
          );
        }
        const next = await snap();
        if (!next.ok) return next;
        return {
          ok: true,
          trade: next.trade,
          emails:
            body.notify === true
              ? [
                  listingPostedEmail({
                    registerName,
                    register,
                    actorEmail: actor.email,
                    actorName: actor.name,
                    holderName: holder.displayName,
                    side,
                    shares,
                    note: price ? `${price}${note ? ` — ${note}` : ""}` : note,
                  }),
                ]
              : [],
        };
      }

      if (action === "set-listing-active") {
        const listingId = typeof body.listingId === "string" ? body.listingId : "";
        const listing = await loadListing(db, registerId, listingId, true);
        if (!listing) return { ok: false, error: "Listing not found." };
        if (normalizeEmail(listing.authorEmail) !== me) {
          return { ok: false, error: "Only you can withdraw or republish your own offer." };
        }
        await db.query(
          `UPDATE trade_listings SET active = $1, updated_at = $2 WHERE register_id = $3 AND id = $4`,
          [body.active === true, nowIso(), registerId, listing.id]
        );
        return snap();
      }

      if (action === "start-thread") {
        const listingId = typeof body.listingId === "string" ? body.listingId : "";
        const listing = await loadListing(db, registerId, listingId, true);
        if (!listing || !listing.active) return { ok: false, error: "That offer is not active." };
        if (normalizeEmail(listing.authorEmail) === me) {
          return { ok: false, error: "You cannot open a thread on your own offer. Wait for someone to contact you." };
        }
        const opener = typeof body.text === "string" ? body.text.trim() : "";
        const limit = opener ? assertWordLimit(opener) : null;
        if (limit) return { ok: false, error: limit };
        const existing = await queryOne<{ id: string }>(
          db,
          `SELECT id FROM trade_threads WHERE register_id = $1 AND listing_id = $2 AND counterparty_email = $3`,
          [registerId, listing.id, me]
        );
        const now = nowIso();
        let threadId = existing?.id;
        if (!threadId) {
          const mine = holderForEmail(register, actor.email);
          threadId = nid("th");
          await db.query(
            `INSERT INTO trade_threads (
              register_id, id, listing_id, created_at, updated_at, poster_email, poster_name, counterparty_email,
              counterparty_name, counterparty_holder_id, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open')`,
            [registerId, threadId, listing.id, now, now, listing.authorEmail, listing.holderName, me, actor.name, mine?.id ?? null]
          );
        }
        if (opener) {
          await db.query(
            `INSERT INTO trade_thread_messages (register_id, thread_id, id, at, author_email, author_name, text)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [registerId, threadId, nid("tm"), now, me, actor.name, opener]
          );
          await db.query(`UPDATE trade_threads SET updated_at = $1 WHERE register_id = $2 AND id = $3`, [
            now,
            registerId,
            threadId,
          ]);
        }
        return snap();
      }

      if (action === "start-dm") {
        const holderId = typeof body.holderId === "string" ? body.holderId : "";
        const other = register.shareholders.find((h) => h.id === holderId);
        if (!other) return { ok: false, error: "Shareholder not found." };
        const theirEmail = normalizeEmail(other.email);
        if (!theirEmail) return { ok: false, error: "That shareholder has no inbox on this platform yet." };
        if (holderForEmail(register, actor.email)?.id === other.id) {
          return { ok: false, error: "That is your own row." };
        }
        const listingKey = `dm:${[me, theirEmail].sort().join(":")}`;
        const opener = typeof body.text === "string" ? body.text.trim() : "";
        const limit = opener ? assertWordLimit(opener) : null;
        if (limit) return { ok: false, error: limit };
        const existing = await queryOne<{ id: string }>(
          db,
          `SELECT id FROM trade_threads WHERE register_id = $1 AND listing_id = $2 AND counterparty_email = $3`,
          [registerId, listingKey, me]
        );
        const now = nowIso();
        let threadId = existing?.id;
        if (!threadId) {
          const mine = holderForEmail(register, actor.email);
          threadId = nid("th");
          await db.query(
            `INSERT INTO trade_threads (
              register_id, id, listing_id, created_at, updated_at, poster_email, poster_name, counterparty_email,
              counterparty_name, counterparty_holder_id, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open')`,
            [registerId, threadId, listingKey, now, now, theirEmail, other.displayName, me, actor.name, mine?.id ?? null]
          );
        }
        if (opener) {
          await db.query(
            `INSERT INTO trade_thread_messages (register_id, thread_id, id, at, author_email, author_name, text)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [registerId, threadId, nid("tm"), now, me, actor.name, opener]
          );
          await db.query(`UPDATE trade_threads SET updated_at = $1 WHERE register_id = $2 AND id = $3`, [
            now,
            registerId,
            threadId,
          ]);
        }
        return snap();
      }

      if (action === "post-thread") {
        const threadId = typeof body.threadId === "string" ? body.threadId : "";
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) return { ok: false, error: "Message cannot be empty." };
        const limit = assertWordLimit(text);
        if (limit) return { ok: false, error: limit };
        const thread = await queryOne<ThreadRow>(
          db,
          `SELECT * FROM trade_threads WHERE register_id = $1 AND id = $2 FOR UPDATE`,
          [registerId, threadId]
        );
        if (!thread) return { ok: false, error: "Thread not found." };
        const party =
          normalizeEmail(thread.poster_email) === me || normalizeEmail(thread.counterparty_email) === me;
        if (!party && !admin) return { ok: false, error: "This conversation is private." };
        await db.query(
          `INSERT INTO trade_thread_messages (register_id, thread_id, id, at, author_email, author_name, text)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [registerId, thread.id, nid("tm"), nowIso(), me, actor.name, text]
        );
        await db.query(`UPDATE trade_threads SET updated_at = $1 WHERE register_id = $2 AND id = $3`, [
          nowIso(),
          registerId,
          thread.id,
        ]);
        return snap();
      }

      return { ok: false, error: "Unsupported trade action." };
    });

    return inner;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Trade write failed." };
  }
}
