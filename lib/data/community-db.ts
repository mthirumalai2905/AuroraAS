import type { ForumActor } from "@/lib/data/forum";
import { normalizeEmail } from "@/lib/data/forum";
import { newsPostedEmail, type ForumEmail } from "@/lib/data/forum-emails";
import { ensureSchema, getPool, lockRegister, query, queryOne, withTransaction, type Db } from "@/lib/data/pg";
import { loadRegister } from "@/lib/data/register-db";
import { getRegisterInfo } from "@/lib/data/registers";
import { assertWordLimit } from "@/lib/data/trade";
import { DEFAULT_CHANNELS, type CommunitySnapshot, type ForumChannel, type ForumPost } from "@/lib/data/community";

export type CommunityWriteResult =
  | { ok: true; community: CommunitySnapshot; emails?: ForumEmail[] }
  | { ok: false; error: string };

type ChannelRow = {
  id: string;
  slug: string;
  name: string;
  topic: string;
  created_at: string;
  created_by_email: string;
  created_by_name: string;
};

type PostRow = {
  id: string;
  channel_id: string;
  parent_id: string | null;
  at: string;
  author_email: string;
  author_name: string;
  title: string;
  text: string;
};

function nid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function slugify(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || `channel-${Date.now().toString(36)}`;
}

async function seedDefaultChannels(db: Db, registerId: string) {
  const count = await queryOne<{ n: number }>(
    db,
    "SELECT COUNT(*)::int AS n FROM forum_channels WHERE register_id = $1",
    [registerId]
  );
  if ((count?.n ?? 0) > 0) return;
  const now = nowIso();
  for (const ch of DEFAULT_CHANNELS) {
    await db.query(
      `INSERT INTO forum_channels (
        register_id, id, slug, name, topic, created_at, created_by_email, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (register_id, slug) DO NOTHING`,
      [registerId, nid("ch"), ch.slug, ch.name, ch.topic, now, "system", "Aurora"]
    );
  }
}

async function loadSnapshot(db: Db, registerId: string): Promise<CommunitySnapshot> {
  await seedDefaultChannels(db, registerId);
  const channelRows = await query<ChannelRow>(
    db,
    "SELECT * FROM forum_channels WHERE register_id = $1 ORDER BY created_at ASC",
    [registerId]
  );
  const postRows = await query<PostRow>(
    db,
    "SELECT * FROM forum_posts WHERE register_id = $1 ORDER BY at DESC",
    [registerId]
  );
  const repliesByParent = new Map<string, number>();
  const postsByChannel = new Map<string, number>();
  for (const row of postRows) {
    if (row.parent_id) repliesByParent.set(row.parent_id, (repliesByParent.get(row.parent_id) ?? 0) + 1);
    else postsByChannel.set(row.channel_id, (postsByChannel.get(row.channel_id) ?? 0) + 1);
  }
  const channels: ForumChannel[] = channelRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    topic: row.topic,
    createdAt: row.created_at,
    createdByName: row.created_by_name,
    postCount: postsByChannel.get(row.id) ?? 0,
  }));
  const posts: ForumPost[] = postRows.map((row) => ({
    id: row.id,
    channelId: row.channel_id,
    parentId: row.parent_id,
    at: row.at,
    authorName: row.author_name,
    title: row.title,
    text: row.text,
    replyCount: repliesByParent.get(row.id) ?? 0,
  }));
  return { channels, posts };
}

export async function loadCommunity(registerId: string): Promise<CommunitySnapshot> {
  if (!getRegisterInfo(registerId)) throw new Error(`Unknown register "${registerId}".`);
  await ensureSchema();
  const db = getPool();
  return loadSnapshot(db, registerId);
}

export async function applyCommunityWrite(
  registerId: string,
  actor: ForumActor,
  body: Record<string, unknown>
): Promise<CommunityWriteResult> {
  const action = typeof body.action === "string" ? body.action : "";
  try {
    if (!getRegisterInfo(registerId)) return { ok: false, error: `Unknown register "${registerId}".` };
    await ensureSchema();
    const register = await loadRegister(registerId);
    const registerName = getRegisterInfo(registerId)?.name ?? "Register";
    const me = normalizeEmail(actor.email);

    return await withTransaction(async (db): Promise<CommunityWriteResult> => {
      await lockRegister(db, registerId);
      await seedDefaultChannels(db, registerId);

      if (action === "create-channel") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const topic = typeof body.topic === "string" ? body.topic.trim() : "";
        if (!name) return { ok: false, error: "Give the channel a name." };
        if (name.length > 60) return { ok: false, error: "Keep the channel name under 60 characters." };
        const limit = topic ? assertWordLimit(topic) : null;
        if (limit) return { ok: false, error: limit };
        let slug = slugify(name);
        const clash = await queryOne<{ id: string }>(
          db,
          "SELECT id FROM forum_channels WHERE register_id = $1 AND slug = $2",
          [registerId, slug]
        );
        if (clash) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
        await db.query(
          `INSERT INTO forum_channels (
            register_id, id, slug, name, topic, created_at, created_by_email, created_by_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [registerId, nid("ch"), slug, name, topic, nowIso(), me, actor.name]
        );
        return { ok: true, community: await loadSnapshot(db, registerId) };
      }

      if (action === "post-topic") {
        const channelId = typeof body.channelId === "string" ? body.channelId : "";
        const title = typeof body.title === "string" ? body.title.trim() : "";
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!channelId) return { ok: false, error: "Pick a channel." };
        if (!title) return { ok: false, error: "Give the post a title." };
        if (!text) return { ok: false, error: "Write something." };
        const limit = assertWordLimit(`${title} ${text}`);
        if (limit) return { ok: false, error: limit };
        const channel = await queryOne<ChannelRow>(
          db,
          "SELECT * FROM forum_channels WHERE register_id = $1 AND id = $2",
          [registerId, channelId]
        );
        if (!channel) return { ok: false, error: "That channel is gone." };
        const id = nid("post");
        const now = nowIso();
        await db.query(
          `INSERT INTO forum_posts (
            register_id, channel_id, id, parent_id, at, author_email, author_name, title, text
          ) VALUES ($1,$2,$3,NULL,$4,$5,$6,$7,$8)`,
          [registerId, channelId, id, now, me, actor.name, title, text]
        );
        await db.query(
          `INSERT INTO forum_messages (register_id, id, at, author_email, author_name, kind, text, offer_id)
           VALUES ($1,$2,$3,$4,$5,'news',$6,NULL)`,
          [registerId, nid("msg"), now, me, actor.name, `${title}\n\n${text}`]
        );
        const wantNotify = body.notify === true && actor.canWrite;
        return {
          ok: true,
          community: await loadSnapshot(db, registerId),
          emails: wantNotify
            ? [newsPostedEmail({ registerName, register, actorEmail: actor.email, actorName: actor.name, text: title })]
            : [],
        };
      }

      if (action === "reply-topic") {
        const parentId = typeof body.parentId === "string" ? body.parentId : "";
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!parentId) return { ok: false, error: "Missing post." };
        if (!text) return { ok: false, error: "Write a reply." };
        const limit = assertWordLimit(text);
        if (limit) return { ok: false, error: limit };
        const parent = await queryOne<PostRow>(
          db,
          "SELECT * FROM forum_posts WHERE register_id = $1 AND id = $2",
          [registerId, parentId]
        );
        if (!parent || parent.parent_id) return { ok: false, error: "Reply to a top-level post." };
        await db.query(
          `INSERT INTO forum_posts (
            register_id, channel_id, id, parent_id, at, author_email, author_name, title, text
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,'',$8)`,
          [registerId, parent.channel_id, nid("post"), parent.id, nowIso(), me, actor.name, text]
        );
        return { ok: true, community: await loadSnapshot(db, registerId) };
      }

      return { ok: false, error: "Unsupported forum action." };
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Forum write failed." };
  }
}
