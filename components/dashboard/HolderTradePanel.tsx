"use client";

// Phase 1 (`aurora-v1`): this panel is not mounted while TRADING_ENABLED is false.
// Do not delete — restore from `main` or flip the flag in lib/config/phase.ts.

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { Shareholder } from "@/lib/data/aurora-equity";
import { normalizeEmail } from "@/lib/data/forum";
import { fmt } from "@/lib/format";
import { MAX_TRADE_WORDS, wordCount, type TradeListing, type TradeSnapshot, type TradeThread } from "@/lib/data/trade";
import { cn } from "@/lib/utils";

type Props = {
  holder: Shareholder;
  userEmail: string;
  registerId: string;
  trade: TradeSnapshot;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
};

export function HolderTradePanel({ holder, userEmail, registerId, trade, onTrade, onNotice }: Props) {
  const mine = normalizeEmail(holder.email) === normalizeEmail(userEmail);
  const listings = trade.listings.filter((l) => l.holderId === holder.id);
  const active = listings.filter((l) => l.active);
  const myThreads = trade.threads.filter((t) => t.listing && listings.some((l) => l.id === t.listingId));
  const [form, setForm] = useState<"sell" | "buy" | null>(null);

  return (
    <section className="rounded-2xl border border-black/[0.07] bg-[#fafafa] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-neutral-900">Sell or buy</div>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            {mine
              ? "Only you can post from this holding. The forum gets the first notice. Price stays in a private thread."
              : "You can see if they want to sell or buy. You cannot post as them."}
          </p>
        </div>
        {mine && (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setForm(form === "sell" ? null : "sell")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12px] font-semibold",
                form === "sell" ? "bg-[#ff3b30] text-white" : "bg-white text-[#c92a2a] ring-1 ring-black/[0.08]"
              )}
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> Sell
            </button>
            <button
              type="button"
              onClick={() => setForm(form === "buy" ? null : "buy")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12px] font-semibold",
                form === "buy" ? "bg-[#30d158] text-white" : "bg-white text-[#1f7a35] ring-1 ring-black/[0.08]"
              )}
            >
              <ArrowDownLeft className="h-3.5 w-3.5" /> Buy
            </button>
          </div>
        )}
      </div>

      {mine && form && (
        <ListingForm
          side={form}
          holder={holder}
          registerId={registerId}
          onTrade={onTrade}
          onNotice={onNotice}
          onDone={() => setForm(null)}
        />
      )}

      <ul className="mt-3 space-y-2">
        {(mine ? listings : active).length === 0 && (
          <li className="text-[12px] text-neutral-400">{mine ? "No sell or buy posts yet." : "No active sell or buy post."}</li>
        )}
        {(mine ? listings : active).map((listing) => (
          <ListingRow
            key={listing.id}
            listing={listing}
            mine={mine}
            registerId={registerId}
            threads={myThreads.filter((t) => t.listingId === listing.id)}
            onTrade={onTrade}
            onNotice={onNotice}
          />
        ))}
      </ul>
    </section>
  );
}

function ListingForm({
  side,
  holder,
  registerId,
  onTrade,
  onNotice,
  onDone,
}: {
  side: "sell" | "buy";
  holder: Shareholder;
  registerId: string;
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
  onDone: () => void;
}) {
  const [shares, setShares] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const words = wordCount(note);
  const over = words > MAX_TRADE_WORDS;

  async function submit(activate: boolean, notify: boolean) {
    if (busy) return;
    const n = Number(String(shares).replace(/[^0-9]/g, ""));
    if (!n) {
      onNotice("Enter how many shares.");
      return;
    }
    if (over) {
      onNotice(`Keep the note under ${MAX_TRADE_WORDS.toLocaleString("en-US")} words.`);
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
          note,
          activate,
          notify: activate && notify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not save the post.");
        return;
      }
      onTrade(data.trade);
      const emailed = Number(data.notified) || 0;
      onNotice(
        activate
          ? emailed
            ? `Posted on the forum and emailed ${emailed} member${emailed === 1 ? "" : "s"}.`
            : "Posted on the forum. Nobody with Activity Yes was emailed."
          : "Saved as inactive. Activate when you want others to see it."
      );
      onDone();
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-black/[0.08] bg-white p-3">
      <div className="text-[12.5px] font-semibold text-neutral-900">
        {side === "sell" ? "How much do you want to sell?" : "How much do you want to buy?"}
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
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={4}
        placeholder="Free text (optional). Keep price for the private thread."
        className="mt-2 w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
      />
      <div className={cn("mt-1 text-[11px]", over ? "text-[#c92a2a]" : "text-neutral-400")}>
        {words.toLocaleString("en-US")} / {MAX_TRADE_WORDS.toLocaleString("en-US")} words
      </div>

      {confirm ? (
        <div className="mt-3 rounded-lg bg-[#0a84ff]/[0.06] p-3 text-[12.5px] leading-relaxed text-neutral-700">
          This {side} post will be posted on the forum and will be visible to the other shareholders. An email will be
          sent to members whose Activity is Yes. Replies and price stay in a private thread — not on the forum.
          <div className="mt-3 flex flex-col gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit(true, true)}
              className="h-9 rounded-lg bg-[#0a84ff] text-[12.5px] font-semibold text-white disabled:opacity-40"
            >
              Activate and notify
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit(true, false)}
              className="h-9 rounded-lg border border-black/[0.1] bg-white text-[12.5px] font-medium disabled:opacity-40"
            >
              Activate without email
            </button>
            <button type="button" onClick={() => setConfirm(false)} className="h-8 text-[12px] text-neutral-500">
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirm(true)}
            className="h-9 rounded-lg bg-neutral-900 px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
          >
            Activate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit(false, false)}
            className="h-9 rounded-lg border border-black/[0.1] bg-white px-3 text-[12.5px] font-medium disabled:opacity-40"
          >
            Save inactive
          </button>
        </div>
      )}
    </div>
  );
}

function ListingRow({
  listing,
  mine,
  registerId,
  threads,
  onTrade,
  onNotice,
}: {
  listing: TradeListing;
  mine: boolean;
  registerId: string;
  threads: TradeThread[];
  onTrade: (trade: TradeSnapshot) => void;
  onNotice: (msg: string) => void;
}) {
  const [openThread, setOpenThread] = useState<string | null>(threads[0]?.id ?? null);
  const [hello, setHello] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, register: registerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Request failed.");
        return;
      }
      onTrade(data.trade);
      const emailed = Number(data.notified) || 0;
      if (emailed) onNotice(`Emailed ${emailed} member${emailed === 1 ? "" : "s"}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-black/[0.07] bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-neutral-900">
            {listing.side === "sell" ? "Selling" : "Buying"} {fmt.int(listing.shares)} shares
          </div>
          {listing.note ? <p className="mt-1 whitespace-pre-wrap text-[12.5px] text-neutral-600">{listing.note}</p> : null}
          <div className="mt-1 text-[11px] text-neutral-400">
            {listing.active ? "Active" : "Inactive"} · {new Date(listing.updatedAt).toLocaleString()}
          </div>
        </div>
        {mine && listing.active && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void post({ action: "set-listing-active", listingId: listing.id, active: false, notify: false })}
            className="h-8 shrink-0 rounded-lg border border-black/[0.08] bg-[#fafafa] px-2.5 text-[11.5px] font-medium"
          >
            Deactivate
          </button>
        )}
        {mine && !listing.active && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmActivate(true)}
            className="h-8 shrink-0 rounded-lg border border-black/[0.08] bg-[#fafafa] px-2.5 text-[11.5px] font-medium"
          >
            Activate
          </button>
        )}
      </div>

      {confirmActivate && (
        <div className="mt-2 rounded-lg bg-[#0a84ff]/[0.06] p-3 text-[12.5px] leading-relaxed text-neutral-700">
          This post will be posted on the forum and visible to other shareholders. An email will be sent to members
          whose Activity is Yes.
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmActivate(false);
                void post({ action: "set-listing-active", listingId: listing.id, active: true, notify: true });
              }}
              className="h-8 rounded-lg bg-[#0a84ff] px-3 text-[12px] font-semibold text-white"
            >
              Activate and notify
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmActivate(false);
                void post({ action: "set-listing-active", listingId: listing.id, active: true, notify: false });
              }}
              className="h-8 rounded-lg border border-black/[0.1] bg-white px-3 text-[12px]"
            >
              Activate without email
            </button>
            <button type="button" onClick={() => setConfirmActivate(false)} className="h-8 px-2 text-[12px] text-neutral-500">
              Cancel
            </button>
          </div>
        </div>
      )}

      {!mine && listing.active && threads.length === 0 && (
        <div className="mt-2">
          <textarea
            value={hello}
            onChange={(e) => setHello(e.target.value)}
            rows={2}
            placeholder="Private first message to them (price stays here, not on the forum)"
            className="w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[12.5px]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void post({ action: "start-thread", listingId: listing.id, text: hello })}
            className="mt-1.5 h-8 rounded-lg bg-neutral-900 px-3 text-[12px] font-semibold text-white disabled:opacity-40"
          >
            I’m interested — start a private thread
          </button>
        </div>
      )}

      {mine && threads.length > 0 && (
        <div className="mt-3 border-t border-black/[0.06] pt-2">
          <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
            Private threads · {threads.length}
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOpenThread(t.id)}
                className={cn(
                  "h-7 rounded-full px-2.5 text-[11px]",
                  openThread === t.id ? "bg-neutral-900 text-white" : "bg-black/[0.05] text-neutral-700"
                )}
              >
                {t.counterpartyName}
              </button>
            ))}
          </div>
          {threads
            .filter((t) => t.id === openThread)
            .map((t) => (
              <ThreadView key={t.id} thread={t} registerId={registerId} busy={busy} onPost={post} />
            ))}
        </div>
      )}

      {!mine && threads.length > 0 && (
        <div className="mt-3">
          {threads.map((t) => (
            <ThreadView key={t.id} thread={t} registerId={registerId} busy={busy} onPost={post} />
          ))}
        </div>
      )}
    </li>
  );
}

function ThreadView({
  thread,
  registerId,
  busy,
  onPost,
}: {
  thread: TradeThread;
  registerId: string;
  busy: boolean;
  onPost: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const words = wordCount(text);
  void registerId;
  return (
    <div className="mt-2 rounded-lg bg-[#f5f5f7] p-2.5">
      <div className="space-y-1.5">
        {thread.messages.length === 0 && <p className="text-[12px] text-neutral-400">No messages yet.</p>}
        {thread.messages.map((m) => (
          <div key={m.id} className="text-[12.5px] text-neutral-800">
            <span className="font-medium">{m.authorName}</span>
            <span className="ml-2 text-[11px] text-neutral-400">{new Date(m.at).toLocaleString()}</span>
            <p className="whitespace-pre-wrap">{m.text}</p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Private reply"
          className="h-8 min-w-0 flex-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[12.5px]"
        />
        <button
          type="button"
          disabled={busy || !text.trim() || words > MAX_TRADE_WORDS}
          onClick={() => {
            const next = text;
            setText("");
            void onPost({ action: "post-thread", threadId: thread.id, text: next });
          }}
          className="h-8 rounded-lg bg-neutral-900 px-3 text-[12px] font-medium text-white disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}
