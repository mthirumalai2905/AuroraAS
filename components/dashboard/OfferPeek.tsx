"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { formatOffer, MAX_TRADE_WORDS, wordCount, type TradeListing, type TradeSnapshot } from "@/lib/data/trade";

type Props = {
  listing: TradeListing | null;
  registerId: string;
  mine: boolean;
  onClose: () => void;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
  onOpenInbox: (threadId?: string) => void;
};

export function OfferPeek({ listing, registerId, mine, onClose, onTrade, onNotice, onOpenInbox }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const words = wordCount(text);

  async function startThread() {
    if (!listing || mine || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          register: registerId,
          action: "start-thread",
          listingId: listing.id,
          text,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not open a private thread.");
        return;
      }
      onTrade(data.trade as TradeSnapshot);
      const thread = (data.trade as TradeSnapshot).threads.find((t) => t.listingId === listing.id);
      onClose();
      onOpenInbox(thread?.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {listing && (
        <>
          <motion.div
            key="offer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
          />
          <motion.div
            key="offer-modal"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="fixed top-1/2 left-1/2 z-[55] w-[min(440px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium tracking-wide text-neutral-400 uppercase">
                  {listing.side === "sell" ? "Offer to sell" : "Offer to buy"}
                </div>
                <h2 className="mt-1 text-[16px] font-semibold text-neutral-900">{listing.holderName}</h2>
                <p className="mt-1 text-[13px] text-neutral-700">{formatOffer(listing)}</p>
              </div>
              <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-black/[0.05]" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {listing.note ? <p className="mt-3 whitespace-pre-wrap text-[13px] text-neutral-600">{listing.note}</p> : null}
            <p className="mt-3 text-[12.5px] leading-relaxed text-neutral-500">
              This is an asking notice only. No shares move in this system. Message them privately, agree outside the
              list, then download the subscription form and send it to support@synx.tools.
            </p>
            {mine ? (
              <p className="mt-4 text-[12.5px] text-neutral-500">This is your offer. Others can write to you from this cell.</p>
            ) : (
              <div className="mt-4">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={3}
                  placeholder="Private first message (not shown on the forum)"
                  className="w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
                />
                <button
                  type="button"
                  disabled={busy || words > MAX_TRADE_WORDS}
                  onClick={() => void startThread()}
                  className="mt-2 h-9 w-full rounded-lg bg-neutral-900 text-[13px] font-semibold text-white disabled:opacity-40"
                >
                  Open a private thread
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
