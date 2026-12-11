"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { Shareholder } from "@/lib/data/aurora-equity";
import { fmt } from "@/lib/format";
import { formatOffer, MAX_TRADE_WORDS, wordCount, type TradeListing, type TradeSnapshot } from "@/lib/data/trade";
import { cn } from "@/lib/utils";

type Props = {
  holder: Shareholder;
  userEmail: string;
  isMine: boolean;
  registerId: string;
  trade: TradeSnapshot;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
  onOpenInbox?: (threadId?: string) => void;
};

export function HolderTradePanel({
  holder,
  isMine: mine,
  registerId,
  trade,
  onTrade,
  onNotice,
  onOpenInbox,
}: Props) {
  const listings = trade.listings.filter((l) => l.holderId === holder.id);
  const [form, setForm] = useState<"sell" | "buy" | null>(mine ? "sell" : null);
  const myThreads = trade.threads.filter((t) => t.listing && listings.some((l) => l.id === t.listingId));

  if (!mine) {
    const active = listings.filter((l) => l.active);
    return (
      <section className="rounded-2xl border border-black/[0.07] bg-[#fafafa] p-4">
        <div className="text-[13px] font-semibold text-neutral-900">Public offers</div>
        <p className="mt-0.5 text-[12px] text-neutral-500">Asking notices only. No shares move here.</p>
        <ul className="mt-3 space-y-2">
          {active.length === 0 && <li className="text-[12px] text-neutral-400">No offer on this row.</li>}
          {active.map((listing) => (
            <li key={listing.id} className="rounded-xl border border-black/[0.07] bg-white p-3 text-[13px]">
              <div className="font-semibold">
                {listing.side === "sell" ? "Offer to sell" : "Offer to buy"} · {formatOffer(listing)}
              </div>
              {listing.note ? <p className="mt-1 text-[12.5px] text-neutral-600">{listing.note}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-black/[0.07] bg-[#fafafa] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-neutral-900">Your offers</div>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            Publish how many shares you want to sell or buy, and the asking price. Clicking another person’s offer
            opens a private thread. The register is not updated until the company receives a signed form.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setForm("sell")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12px] font-semibold",
              form === "sell" ? "bg-[#ff3b30] text-white" : "bg-white text-[#c92a2a] ring-1 ring-black/[0.08]"
            )}
          >
            <ArrowUpRight className="h-3.5 w-3.5" /> Sell
          </button>
          <button
            type="button"
            onClick={() => setForm("buy")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12px] font-semibold",
              form === "buy" ? "bg-[#30d158] text-white" : "bg-white text-[#1f7a35] ring-1 ring-black/[0.08]"
            )}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" /> Buy
          </button>
        </div>
      </div>

      {form && (
        <OfferForm
          side={form}
          holder={holder}
          existing={listings.find((l) => l.side === form) ?? null}
          registerId={registerId}
          onTrade={onTrade}
          onNotice={onNotice}
        />
      )}

      {myThreads.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
            Private threads · {myThreads.length}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {myThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenInbox?.(t.id)}
                className="h-7 rounded-full bg-white px-2.5 text-[11px] ring-1 ring-black/[0.08]"
              >
                {t.counterpartyName}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function OfferForm({
  side,
  holder,
  existing,
  registerId,
  onTrade,
  onNotice,
}: {
  side: "sell" | "buy";
  holder: Shareholder;
  existing: TradeListing | null;
  registerId: string;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
}) {
  const [shares, setShares] = useState(existing ? String(existing.shares) : "");
  const [price, setPrice] = useState(existing?.price ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [busy, setBusy] = useState(false);
  const words = wordCount(`${price} ${note}`);

  async function publish(active = true) {
    if (busy) return;
    const n = Number(String(shares).replace(/[^0-9]/g, ""));
    if (!n) {
      onNotice("Enter how many shares.");
      return;
    }
    if (!price.trim()) {
      onNotice("Enter the asking price.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          register: registerId,
          action: "create-listing",
          holderId: holder.id,
          side,
          shares: n,
          price: price.trim(),
          note,
          activate: active,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not save the offer.");
        return;
      }
      onTrade(data.trade);
      onNotice(active ? "Offer is now visible on the shareholders book." : "Saved.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    if (!existing || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          register: registerId,
          action: "set-listing-active",
          listingId: existing.id,
          active: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not withdraw the offer.");
        return;
      }
      onTrade(data.trade);
      onNotice("Offer withdrawn from the list.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-black/[0.08] bg-white p-3">
      <div className="text-[12.5px] font-semibold text-neutral-900">
        {side === "sell" ? "Offer to sell" : "Offer to buy"}
      </div>
      <input
        value={shares}
        onChange={(e) => setShares(e.target.value)}
        placeholder="Number of shares"
        className="mt-2 h-9 w-full rounded-lg border border-black/[0.1] px-3 text-[13px] tabular-nums"
      />
      {side === "sell" ? (
        <div className="mt-1 text-[11px] text-neutral-400">You hold {fmt.int(holder.shares)} shares on this row.</div>
      ) : null}
      <input
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        placeholder="Asking price (e.g. 10 NOK per share)"
        className="mt-2 h-9 w-full rounded-lg border border-black/[0.1] px-3 text-[13px]"
      />
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        placeholder="Optional note. Agreed price stays in the private thread, never on this list."
        className="mt-2 w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
      />
      <div className={cn("mt-1 text-[11px]", words > MAX_TRADE_WORDS ? "text-[#c92a2a]" : "text-neutral-400")}>
        {words} / {MAX_TRADE_WORDS} words
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || words > MAX_TRADE_WORDS}
          onClick={() => void publish(true)}
          className="h-9 rounded-lg bg-neutral-900 px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
        >
          Publish on the list
        </button>
        {existing?.active && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void withdraw()}
            className="h-9 rounded-lg border border-black/[0.1] bg-white px-3 text-[12.5px] font-medium disabled:opacity-40"
          >
            Withdraw
          </button>
        )}
      </div>
    </div>
  );
}
