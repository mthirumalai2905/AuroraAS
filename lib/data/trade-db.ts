import type { ForumActor } from "@/lib/data/forum";
import { actorCanUseHolder, holderForEmail, normalizeEmail } from "@/lib/data/forum";
import type { ForumEmail } from "@/lib/data/forum-emails";
import { listingPostedEmail } from "@/lib/data/forum-emails";
import { ensureSchema, getPool, lockRegister, query, queryOne, withTransaction, type Db } from "@/lib/data/pg";
import { loadRegister } from "@/lib/data/register-db";
import { getRegisterInfo } from "@/lib/data/registers";
import {
  assertWordLimit,
  listingIntro,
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
    note: row.note,
    active: row.active,
    forumMessageId: row.forum_message_id,
  };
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

async function loadThreadsForUser(db: Db, registerId: string, email: string, listings: TradeListing[]): Promise<TradeThread[]> {
  const me = normalizeEmail(email);
  const rows = await query<ThreadRow>(
    db,
    `SELECT * FROM trade_threads
     WHERE register_id = $1 AND (poster_email = $2 OR counterparty_email = $2)
     ORDER BY updated_at DESC`,
    [registerId, me]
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

export async function loadTrade(registerId: string, email: string): Promise<TradeSnapshot> {
  if (!getRegisterInfo(registerId)) throw new Error(`Unknown register "${registerId}".`);
  await ensureSchema();
  const db = getPool();
  const listings = await loadListings(db, registerId);
  const threads = await loadThreadsForUser(db, registerId, email, listings);
  return snapshotForUser(listings, threads, email);
}

async function insertForumNews(db: Db, registerId: string, listing: TradeListing) {
  const id = nid("msg");
  await db.query(
    `INSERT INTO forum_messages (register_id, id, at, author_email, author_name, kind, text, offer_id)
     VALUES ($1, $2, $3, $4, $5, 'news', $6, NULL)`,
    [registerId, id, nowIso(), listing.authorEmail, listing.authorName, listingIntro(listing)]
  );
  return id;
}

function snapshotForUser(listings: TradeListing[], threads: TradeThread[], email: string): TradeSnapshot {
  const me = normalizeEmail(email);
  return {
    listings: listings.filter((l) => l.active || normalizeEmail(l.authorEmail) === me),
    threads,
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

      if (action === "create-listing") {
        const holderId = typeof body.holderId === "string" ? body.holderId : "";
        const holder = register.shareholders.find((h) => h.id === holderId);
        if (!holder) return { ok: false, error: "Choose your own holding." };
        if (!actorCanUseHolder(actor, holder)) {
          return { ok: false, error: "You can only sell or buy from a holding registered to your email." };
        }
        const side: TradeSide = body.side === "buy" ? "buy" : body.side === "sell" ? "sell" : ("" as TradeSide);
        if (side !== "sell" && side !== "buy") return { ok: false, error: "Choose sell or buy." };
        const shares = Math.round(Number(body.shares));
        if (!Number.isInteger(shares) || shares <= 0) return { ok: false, error: "Enter how many shares." };
        if (side === "sell" && holder.shares < shares) {
          return { ok: false, error: `${holder.displayName} only holds ${holder.shares.toLocaleString("en-US")} shares.` };
        }
        const note = typeof body.note === "string" ? body.note.trim() : "";
        const limit = assertWordLimit(note);
        if (limit) return { ok: false, error: limit };
        const activate = body.activate === true;
        const now = nowIso();
        const listing: TradeListing = {
          id: nid("list"),
          createdAt: now,
          updatedAt: now,
          holderId: holder.id,
          holderName: holder.displayName,
          authorEmail: me,
          authorName: actor.name,
          side,
          shares,
          note,
          active: false,
          forumMessageId: null,
        };
        if (activate) {
          listing.active = true;
          listing.forumMessageId = await insertForumNews(db, registerId, listing);
        }
        await db.query(
          `INSERT INTO trade_listings (
            register_id, id, created_at, updated_at, holder_id, holder_name, author_email, author_name,
            side, shares, note, active, forum_message_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            registerId,
            listing.id,
            listing.createdAt,
            listing.updatedAt,
            listing.holderId,
            listing.holderName,
            listing.authorEmail,
            listing.authorName,
            listing.side,
            listing.shares,
            listing.note,
            listing.active,
            listing.forumMessageId,
          ]
        );
        const listings = await loadListings(db, registerId);
        const threads = await loadThreadsForUser(db, registerId, me, listings);
        return {
          ok: true,
          trade: snapshotForUser(listings, threads, me),
          emails:
            activate
              ? [
                  listingPostedEmail({
                    registerName,
                    register,
                    actorEmail: actor.email,
                    actorName: actor.name,
                    holderName: holder.displayName,
                    side,
                    shares,
                    note,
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
          return { ok: false, error: "Only you can activate or deactivate your own post." };
        }
        const active = body.active === true;
        if (listing.active === active) {
          const listings = await loadListings(db, registerId);
          return { ok: true, trade: snapshotForUser(listings, await loadThreadsForUser(db, registerId, me, listings), me) };
        }
        let forumMessageId = listing.forumMessageId;
        if (active && !forumMessageId) {
          forumMessageId = await insertForumNews(db, registerId, { ...listing, active: true });
        }
        await db.query(
          `UPDATE trade_listings SET active = $1, forum_message_id = $2, updated_at = $3
           WHERE register_id = $4 AND id = $5`,
          [active, forumMessageId, nowIso(), registerId, listing.id]
        );
        const listings = await loadListings(db, registerId);
        const threads = await loadThreadsForUser(db, registerId, me, listings);
        const next = listings.find((l) => l.id === listing.id);
        return {
          ok: true,
          trade: snapshotForUser(listings, threads, me),
          emails:
            active && next && !listing.forumMessageId
              ? [
                  listingPostedEmail({
                    registerName,
                    register,
                    actorEmail: actor.email,
                    actorName: actor.name,
                    holderName: next.holderName,
                    side: next.side,
                    shares: next.shares,
                    note: next.note,
                  }),
                ]
              : [],
        };
      }

      if (action === "start-thread") {
        const listingId = typeof body.listingId === "string" ? body.listingId : "";
        const listing = await loadListing(db, registerId, listingId, true);
        if (!listing || !listing.active) return { ok: false, error: "That post is not active." };
        if (normalizeEmail(listing.authorEmail) === me) {
          return { ok: false, error: "You cannot open a thread on your own post. Wait for someone to contact you." };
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
              register_id, id, listing_id, created_at, updated_at, poster_email, counterparty_email,
              counterparty_name, counterparty_holder_id, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open')`,
            [registerId, threadId, listing.id, now, now, listing.authorEmail, me, actor.name, mine?.id ?? null]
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
        const listings = await loadListings(db, registerId);
        return { ok: true, trade: snapshotForUser(listings, await loadThreadsForUser(db, registerId, me, listings), me) };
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
        if (normalizeEmail(thread.poster_email) !== me && normalizeEmail(thread.counterparty_email) !== me) {
          return { ok: false, error: "This conversation is private." };
        }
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
        const listings = await loadListings(db, registerId);
        return { ok: true, trade: snapshotForUser(listings, await loadThreadsForUser(db, registerId, me, listings), me) };
      }

      return { ok: false, error: "Unsupported trade action." };
    });

    return inner;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Trade write failed." };
  }
}
