"use client";

import { useEffect, useMemo, useState } from "react";
import { Hash, MessageSquare, Plus } from "lucide-react";
import type { CommunitySnapshot, ForumChannel } from "@/lib/data/community";
import { MAX_TRADE_WORDS, wordCount } from "@/lib/data/trade";
import type { Stakeholder } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Props = {
  user: Stakeholder;
  registerId: string;
  canWrite?: boolean;
  onNotice: (msg: string) => void;
};

function timeLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ForumCommunity({ user, registerId, canWrite = false, onNotice }: Props) {
  const [community, setCommunity] = useState<CommunitySnapshot>({ channels: [], posts: [] });
  const [channelId, setChannelId] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [newChannel, setNewChannel] = useState(false);
  const [channelName, setChannelName] = useState("");
  const [channelTopic, setChannelTopic] = useState("");
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      fetch(`/api/community?register=${encodeURIComponent(registerId)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.community) return;
          setCommunity(data.community);
        })
        .catch(() => {
          /* keep last */
        });
    };
    pull();
    const t = window.setInterval(pull, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [registerId]);

  useEffect(() => {
    if (channelId && community.channels.some((c) => c.id === channelId)) return;
    setChannelId(community.channels[0]?.id ?? null);
    setPostId(null);
  }, [community.channels, channelId]);

  const channel = community.channels.find((c) => c.id === channelId) ?? null;
  const topics = useMemo(
    () => community.posts.filter((p) => p.channelId === channelId && !p.parentId),
    [community.posts, channelId]
  );
  const active = topics.find((p) => p.id === postId) ?? null;
  const replies = useMemo(
    () => community.posts.filter((p) => p.parentId === postId).sort((a, b) => a.at.localeCompare(b.at)),
    [community.posts, postId]
  );

  async function post(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/community", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, register: registerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.community) {
        onNotice(typeof data.error === "string" ? data.error : "Forum request failed.");
        return;
      }
      setCommunity(data.community);
      if (typeof data.notified === "number" && data.notified > 0) {
        onNotice(`Posted. Emailed ${data.notified} shareholder${data.notified === 1 ? "" : "s"}.`);
      }
      return data.community as CommunitySnapshot;
    } finally {
      setBusy(false);
    }
  }

  async function submitTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!channel || !title.trim() || !text.trim()) return;
    if (wordCount(`${title} ${text}`) > MAX_TRADE_WORDS) {
      onNotice(`Keep it under ${MAX_TRADE_WORDS.toLocaleString("en-US")} words.`);
      return;
    }
    const next = await post({
      action: "post-topic",
      channelId: channel.id,
      title,
      text,
      notify: canWrite && notify,
    });
    if (next) {
      setTitle("");
      setText("");
    }
  }

  async function submitReply(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    const next = await post({ action: "reply-topic", parentId: active.id, text: reply });
    if (next) setReply("");
  }

  async function submitChannel(e: React.FormEvent) {
    e.preventDefault();
    const next = await post({ action: "create-channel", name: channelName, topic: channelTopic });
    if (next) {
      const created = (next.channels as ForumChannel[]).find((c) => c.name === channelName.trim());
      setNewChannel(false);
      setChannelName("");
      setChannelTopic("");
      if (created) {
        setChannelId(created.id);
        setPostId(null);
      }
    }
  }

  return (
    <div className="flex h-full min-h-0 bg-white">
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-black/[0.08] bg-[#fafafa]">
        <div className="flex items-center justify-between px-3 py-3">
          <div className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">Channels</div>
          <button
            type="button"
            onClick={() => setNewChannel((v) => !v)}
            className="grid h-7 w-7 place-items-center rounded-lg text-neutral-500 hover:bg-black/[0.06]"
            title="New channel"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {newChannel && (
          <form onSubmit={submitChannel} className="space-y-2 border-b border-black/[0.06] px-3 pb-3">
            <input
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="Channel name"
              className="h-8 w-full rounded-lg border border-black/[0.1] bg-white px-2 text-[12.5px]"
            />
            <input
              value={channelTopic}
              onChange={(e) => setChannelTopic(e.target.value)}
              placeholder="What is this for?"
              className="h-8 w-full rounded-lg border border-black/[0.1] bg-white px-2 text-[12.5px]"
            />
            <button
              type="submit"
              disabled={busy || !channelName.trim()}
              className="h-8 w-full rounded-lg bg-neutral-900 text-[12px] font-semibold text-white disabled:opacity-40"
            >
              Create channel
            </button>
          </form>
        )}
        <nav className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
          {community.channels.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setChannelId(c.id);
                setPostId(null);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px]",
                c.id === channelId ? "bg-white font-semibold text-neutral-900 shadow-xs" : "text-neutral-600 hover:bg-white/70"
              )}
            >
              <Hash className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="text-[11px] tabular-nums text-neutral-400">{c.postCount}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col border-r border-black/[0.08]">
          <header className="border-b border-black/[0.08] px-5 py-4">
            <div className="flex items-center gap-2 text-[16px] font-semibold text-neutral-900">
              <MessageSquare className="h-4 w-4 text-[#0a84ff]" />
              {channel ? `# ${channel.name}` : "Forum"}
            </div>
            <p className="mt-1 text-[13px] text-neutral-500">
              {channel?.topic || "Public discussion. Anyone on this book can post. Offers stay on the shareholder list."}
            </p>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {topics.length === 0 && (
              <p className="px-5 py-10 text-center text-[13px] text-neutral-400">No posts in this channel yet.</p>
            )}
            {topics.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPostId(p.id)}
                className={cn(
                  "block w-full border-b border-black/[0.05] px-5 py-3.5 text-left hover:bg-[#fafafa]",
                  p.id === postId && "bg-[#0a84ff]/[0.05]"
                )}
              >
                <div className="text-[14px] font-semibold text-neutral-900">{p.title}</div>
                <div className="mt-0.5 line-clamp-2 text-[13px] text-neutral-600">{p.text}</div>
                <div className="mt-1.5 text-[11.5px] text-neutral-400">
                  {p.authorName} · {timeLabel(p.at)} · {p.replyCount} {p.replyCount === 1 ? "reply" : "replies"}
                </div>
              </button>
            ))}
          </div>
          <form onSubmit={submitTopic} className="border-t border-black/[0.08] p-4">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Post title"
              className="h-9 w-full rounded-lg border border-black/[0.1] px-3 text-[13px]"
            />
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="Write freely. This channel is public to everyone on this book."
              className="mt-2 w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              {canWrite ? (
                <label className="flex items-center gap-2 text-[12px] text-neutral-500">
                  <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                  Email members with Activity Yes
                </label>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={busy || !title.trim() || !text.trim()}
                className="h-9 rounded-lg bg-neutral-900 px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Post
              </button>
            </div>
          </form>
        </section>

        <section className="flex w-[min(420px,40%)] shrink-0 flex-col">
          {active ? (
            <>
              <header className="border-b border-black/[0.08] px-5 py-4">
                <div className="text-[15px] font-semibold text-neutral-900">{active.title}</div>
                <div className="mt-1 text-[12px] text-neutral-400">
                  {active.authorName} · {timeLabel(active.at)}
                </div>
                <p className="mt-3 whitespace-pre-wrap text-[13.5px] leading-relaxed text-neutral-800">{active.text}</p>
              </header>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {replies.length === 0 && <p className="text-[13px] text-neutral-400">No replies yet.</p>}
                {replies.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[#f5f5f7] px-3 py-2.5">
                    <div className="text-[11.5px] text-neutral-400">
                      {r.authorName} · {timeLabel(r.at)}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[13px] text-neutral-800">{r.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={submitReply} className="border-t border-black/[0.08] p-4">
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  rows={2}
                  placeholder="Reply in this thread"
                  className="w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
                />
                <button
                  type="submit"
                  disabled={busy || !reply.trim()}
                  className="mt-2 h-8 rounded-lg bg-neutral-900 px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
                >
                  Reply
                </button>
              </form>
            </>
          ) : (
            <div className="grid flex-1 place-items-center px-8 text-center text-[13px] text-neutral-400">
              Open a post to read the thread.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
