"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, X } from "lucide-react";
import type { ForumMessage, ForumSnapshot } from "@/lib/data/forum";
import { MAX_TRADE_WORDS, wordCount } from "@/lib/data/trade";
import type { Stakeholder } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Props = {
  user: Stakeholder;
  registerId: string;
  canWrite?: boolean;
  forum: ForumSnapshot;
  onForum: (forum: ForumSnapshot) => void;
  onNotice: (msg: string) => void;
  onClose?: () => void;
};

function timeLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ForumBoard({ user, registerId, canWrite = false, forum, onForum, onNotice, onClose }: Props) {
  const [text, setText] = useState("");
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const words = wordCount(text);
  const over = words > MAX_TRADE_WORDS;
  const news = [...forum.messages].filter((m) => m.kind !== "offer").reverse();

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [forum.messages.length]);

  async function postNote(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !text.trim() || over) return;
    setBusy(true);
    try {
      const res = await fetch("/api/forum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          register: registerId,
          action: "post-chat",
          text,
          notify: canWrite && notify,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.forum) {
        onNotice(typeof data.error === "string" ? data.error : "Forum request failed.");
        return;
      }
      onForum(data.forum);
      setText("");
      if (typeof data.notified === "number" && data.notified > 0) {
        onNotice(`Posted. Emailed ${data.notified} shareholder${data.notified === 1 ? "" : "s"}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-white">
      <div className="flex items-center justify-between border-b border-black/[0.08] px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-[14px] font-semibold text-neutral-900">
            <MessageSquare className="h-4 w-4 text-[#0a84ff]" />
            Shareholder news
          </div>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            Investment news and messages for the register. Newest first.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forum"
            className="grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-neutral-500 hover:bg-black/[0.1]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 scrollbar-thin">
        {news.length === 0 && (
          <p className="py-16 text-center text-[14px] text-neutral-400">
            No posts yet. Share investment news or a message for shareholders.
          </p>
        )}
        {news.map((m) => (
          <NewsItem key={m.id} message={m} mine={m.authorEmail.toLowerCase() === user.email.toLowerCase()} />
        ))}
      </div>

      <form onSubmit={postNote} className="border-t border-black/[0.08] bg-[#fafafa] px-4 py-3">
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write investment news, a sale notice, or a message…"
          className="min-h-11 w-full resize-none rounded-lg border border-black/[0.1] bg-white px-3 py-2 text-[13px] focus:outline-none"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className={cn("text-[11px]", over ? "text-[#c92a2a]" : "text-neutral-400")}>
            {words.toLocaleString("en-US")} / {MAX_TRADE_WORDS.toLocaleString("en-US")} words
          </span>
          <div className="flex items-center gap-3">
            {canWrite && (
              <label className="flex items-center gap-1.5 text-[12px] text-neutral-600">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                  className="accent-[#0a84ff]"
                />
                Email Activity Yes
              </label>
            )}
            <button
              type="submit"
              disabled={busy || !text.trim() || over}
              className="h-9 rounded-lg bg-[#0a84ff] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
            >
              Post
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function NewsItem({ message, mine }: { message: ForumMessage; mine: boolean }) {
  return (
    <div className={cn("max-w-[640px]", mine ? "ml-auto" : "mr-auto")}>
      <div className="mb-1 flex items-baseline gap-2 text-[11px] text-neutral-400">
        <span className="font-medium text-neutral-600">{message.authorName}</span>
        <span>{timeLabel(message.at)}</span>
        {message.kind === "news" && (
          <span className="rounded-full bg-[#0a84ff]/10 px-1.5 text-[10px] font-semibold text-[#0a6bd6]">News</span>
        )}
      </div>
      <div
        className={cn(
          "whitespace-pre-wrap rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-relaxed",
          message.kind === "news" || message.kind === "system"
            ? "border-black/[0.06] bg-[#f5f5f7] text-neutral-700"
            : mine
              ? "border-[#0a84ff]/20 bg-[#0a84ff]/[0.06] text-neutral-900"
              : "border-black/[0.08] bg-white text-neutral-800"
        )}
      >
        {message.text}
      </div>
    </div>
  );
}
