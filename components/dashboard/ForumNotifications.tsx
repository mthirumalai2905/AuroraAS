"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, MessageSquare, Zap } from "lucide-react";
import type { ForumMessage } from "@/lib/data/forum";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  notifications: ForumMessage[];
  unreadCount: number;
  seenAt: string | null;
  userEmail: string;
  onOpenForum: () => void;
  onMarkSeen: () => void;
};

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

function describe(m: ForumMessage) {
  if (m.kind === "news") return m.text;
  if (m.kind === "offer" && m.offer) {
    return `${m.authorName} offered ${fmt.int(m.offer.shares)} shares from ${m.offer.sellerHolderName}`;
  }
  if (m.kind === "chat") return `${m.authorName}: ${m.text}`;
  return m.text;
}

export function ForumNotifications({ notifications, unreadCount, seenAt, userEmail, onOpenForum, onMarkSeen }: Props) {
  const [open, setOpen] = useState(false);
  // Remember which items were unread when the list was opened, so they stay highlighted while reading.
  const [unreadSince, setUnreadSince] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const me = userEmail.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      setUnreadSince(seenAt);
      onMarkSeen();
    }
    setOpen((o) => !o);
  }

  const items = notifications.slice(0, 20);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        title={unreadCount ? `${unreadCount} new forum update${unreadCount === 1 ? "" : "s"}` : "Notifications"}
        aria-label="Notifications"
        className={cn(
          "relative grid h-9 w-9 place-items-center rounded-xl border shadow-[0_1px_1px_rgba(0,0,0,0.04)] transition-all active:scale-[0.97]",
          open ? "border-[#0a84ff]/30 bg-[#0a84ff]/10 text-[#0a6bd6]" : "border-black/[0.08] bg-white text-neutral-700 hover:bg-neutral-50"
        )}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ff3b30] px-1 text-[10.5px] font-semibold tabular-nums text-white ring-2 ring-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
            className="absolute right-0 top-11 z-50 w-[min(360px,calc(100vw-24px))] origin-top-right overflow-hidden rounded-xl border border-black/[0.08] bg-white/95 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.25)] backdrop-blur-xl"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-3.5 py-2.5">
              <div className="text-[13px] font-semibold">Notifications</div>
              <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                <CheckCheck className="h-3.5 w-3.5" /> marked as read
              </span>
            </div>
            <div className="max-h-[min(420px,60vh)] overflow-y-auto p-1">
              {items.length === 0 && (
                <div className="px-4 py-10 text-center text-[12.5px] text-neutral-400">
                  No forum activity yet. Sell and buy notices show up here.
                </div>
              )}
              {items.map((m) => {
                const unread = unreadSince !== null && m.at > unreadSince;
                const forMe =
                  m.offer &&
                  [m.offer.sellerEmail, m.offer.buyerEmail].some((e) => e && e.trim().toLowerCase() === me);
                const Icon = m.kind === "news" || m.kind === "system" ? Zap : MessageSquare;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenForum();
                    }}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-black/[0.04]",
                      unread && "bg-[#0a84ff]/[0.06]"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
                        m.kind === "offer"
                          ? "bg-[#ff9f0a]/15 text-[#b25000]"
                          : m.kind === "system"
                            ? "bg-[#30d158]/15 text-[#248a3d]"
                            : "bg-[#0a84ff]/12 text-[#0a6bd6]"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[12.5px] leading-snug text-neutral-800">{describe(m)}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-400">
                        {ago(m.at)}
                        {forMe && <span className="rounded-full bg-[#5e5ce6]/12 px-1.5 text-[10px] font-medium text-[#4b49c8]">For you</span>}
                      </span>
                    </span>
                    {unread && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#0a84ff]" />}
                  </button>
                );
              })}
            </div>
            <div className="border-t border-black/[0.06] p-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenForum();
                }}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium text-[#0a6bd6] hover:bg-[#0a84ff]/[0.08]"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Open forum
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
