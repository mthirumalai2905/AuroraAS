"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, MessageCircle, X } from "lucide-react";
import { MAX_TRADE_WORDS, formatOffer, wordCount, type TradeSnapshot, type TradeThread } from "@/lib/data/trade";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onClose: () => void;
  registerId: string;
  userEmail: string;
  userName: string;
  trade: TradeSnapshot;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
  focusThreadId?: string | null;
};

function otherName(thread: TradeThread, userEmail: string) {
  const me = userEmail.trim().toLowerCase();
  if (thread.counterpartyEmail.toLowerCase() === me) {
    return thread.posterName || thread.listing?.holderName || "Shareholder";
  }
  return thread.counterpartyName;
}

export function InboxDrawer({
  open,
  onClose,
  registerId,
  userEmail,
  userName,
  trade,
  onTrade,
  onNotice,
  focusThreadId = null,
}: Props) {
  const threads = trade.threads;
  const [activeId, setActiveId] = useState<string | null>(focusThreadId ?? threads[0]?.id ?? null);
  const active = threads.find((t) => t.id === (focusThreadId && threads.some((x) => x.id === focusThreadId) ? focusThreadId : activeId)) ?? threads[0] ?? null;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="inbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
          />
          <motion.aside
            key="inbox"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="fixed top-0 right-0 bottom-0 z-[55] flex w-[min(720px,100vw)] bg-white shadow-2xl"
          >
            <div className="flex w-[240px] shrink-0 flex-col border-r border-black/[0.08] bg-[#fafafa]">
              <div className="flex items-center justify-between px-3 py-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <MessageCircle className="h-4 w-4 text-[#0a84ff]" />
                  Messages
                </div>
                <button type="button" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-full hover:bg-black/[0.06]" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {threads.length === 0 && (
                  <p className="px-3 py-8 text-center text-[12px] text-neutral-400">
                    Private threads appear here when you write to someone, or they write to you.
                  </p>
                )}
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveId(t.id)}
                    className={cn(
                      "mb-0.5 w-full rounded-lg px-2.5 py-2 text-left",
                      t.id === active?.id ? "bg-white shadow-xs" : "hover:bg-white/80"
                    )}
                  >
                    <div className="truncate text-[13px] font-medium">{otherName(t, userEmail)}</div>
                    <div className="truncate text-[11px] text-neutral-500">
                      {t.listing ? formatOffer(t.listing) : "Private message"}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              {active ? (
                <ThreadPane
                  thread={active}
                  registerId={registerId}
                  userEmail={userEmail}
                  userName={userName}
                  onTrade={onTrade}
                  onNotice={onNotice}
                />
              ) : (
                <div className="grid flex-1 place-items-center text-[13px] text-neutral-400">Select a conversation.</div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function ThreadPane({
  thread,
  registerId,
  userEmail,
  userName,
  onTrade,
  onNotice,
}: {
  thread: TradeThread;
  registerId: string;
  userEmail: string;
  userName: string;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const words = wordCount(text);
  const formHref = `/api/trade/subscription?register=${encodeURIComponent(registerId)}&thread=${encodeURIComponent(thread.id)}`;

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim() || busy || words > MAX_TRADE_WORDS) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ register: registerId, action: "post-thread", threadId: thread.id, text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not send.");
        return;
      }
      onTrade(data.trade);
      setText("");
    } finally {
      setBusy(false);
    }
  }

  const heading = useMemo(() => otherName(thread, userEmail), [thread, userEmail]);

  return (
    <>
      <header className="border-b border-black/[0.08] px-5 py-4">
        <div className="text-[15px] font-semibold text-neutral-900">{heading}</div>
        <p className="mt-1 text-[12.5px] text-neutral-500">
          {thread.listing
            ? `${thread.listing.side === "sell" ? "Offer to sell" : "Offer to buy"} ${formatOffer(thread.listing)}. Private thread — not on the forum.`
            : "Private thread — not on the forum. Other people cannot see this."}
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-neutral-500">
          If you agree on the number of shares and the terms, download the form, sign it, and email it to{" "}
          <span className="font-medium text-neutral-800">support@synx.tools</span>. The company updates the register by
          hand. This platform does not execute the trade.
        </p>
        <a
          href={formHref}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-3 text-[12.5px] font-medium hover:bg-neutral-50"
        >
          <Download className="h-3.5 w-3.5" /> Download subscription form
        </a>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {thread.messages.length === 0 && <p className="text-[13px] text-neutral-400">No messages yet.</p>}
        {thread.messages.map((m) => {
          const mine = m.authorEmail.toLowerCase() === userEmail.toLowerCase() || m.authorName === userName;
          return (
            <div key={m.id} className={cn("max-w-[85%] rounded-2xl px-3 py-2", mine ? "ml-auto bg-[#0a84ff] text-white" : "bg-[#f5f5f7] text-neutral-800")}>
              <div className={cn("text-[11px]", mine ? "text-white/70" : "text-neutral-400")}>
                {m.authorName} · {new Date(m.at).toLocaleString()}
              </div>
              <p className="mt-0.5 whitespace-pre-wrap text-[13px]">{m.text}</p>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="border-t border-black/[0.08] p-4">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="Private message"
          className="w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className={cn("text-[11px]", words > MAX_TRADE_WORDS ? "text-[#c92a2a]" : "text-neutral-400")}>
            {words} / {MAX_TRADE_WORDS} words
          </span>
          <button
            type="submit"
            disabled={busy || !text.trim() || words > MAX_TRADE_WORDS}
            className="h-8 rounded-lg bg-neutral-900 px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </form>
    </>
  );
}
