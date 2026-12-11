"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { holderKindStyle } from "@/components/dashboard/sheets";
import { HolderTradePanel } from "@/components/dashboard/HolderTradePanel";
import type { AuroraEquityRegister, Shareholder } from "@/lib/data/aurora-equity";
import type { TradeSnapshot } from "@/lib/data/trade";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  holder: Shareholder | null;
  register: AuroraEquityRegister;
  registerId?: string;
  userEmail?: string;
  myHolderId?: string | null;
  trade?: TradeSnapshot;
  onTrade?: (trade: TradeSnapshot) => void;
  displayOnly?: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
  onOpenInbox?: (threadId?: string) => void;
};

export function ShareholderDrawer({
  holder,
  register,
  registerId,
  userEmail,
  myHolderId = null,
  trade,
  onTrade,
  displayOnly = false,
  onClose,
  onNotice,
  onOpenInbox,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <AnimatePresence>
      {holder && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]"
          />
          <motion.aside
            key="panel"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ type: "spring", stiffness: 340, damping: 36 }}
            className="fixed inset-y-2 right-2 z-50 flex w-[min(480px,calc(100vw-16px))] flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-white/95 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.38)] backdrop-blur-2xl"
          >
            <Body
              holder={holder}
              register={register}
              registerId={registerId}
              userEmail={userEmail}
              myHolderId={myHolderId}
              trade={trade}
              onTrade={onTrade}
              displayOnly={displayOnly}
              onClose={onClose}
              onNotice={onNotice}
              onOpenInbox={onOpenInbox}
            />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Body({
  holder: h,
  register,
  registerId,
  userEmail,
  myHolderId = null,
  trade,
  onTrade,
  displayOnly = false,
  onClose,
  onNotice,
  onOpenInbox,
}: Props & { holder: Shareholder }) {
  const k = holderKindStyle[h.kind];
  const mine = Boolean(myHolderId && h.id === myHolderId);
  const [hello, setHello] = useState("");
  const [busy, setBusy] = useState(false);

  async function messageThem() {
    if (!registerId || busy || mine) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          register: registerId,
          action: "start-dm",
          holderId: h.id,
          text: hello,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.trade) {
        onNotice(typeof data.error === "string" ? data.error : "Could not start a private message.");
        return;
      }
      onTrade?.(data.trade);
      const thread = (data.trade as TradeSnapshot).threads[0];
      onClose();
      onOpenInbox?.(thread?.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-black/[0.06] bg-white px-5 py-4">
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-semibold"
          style={{ background: `${k.color}1f`, color: k.color }}
        >
          {h.name
            .replace(/[^\p{L}\s]/gu, "")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[16px] font-semibold text-neutral-900">
            {h.name}
            {h.firstName && h.kind === "person" ? (
              <span className="ml-1.5 font-normal text-neutral-600">{h.firstName}</span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-neutral-500">
            <span className={cn("rounded-full px-2 py-px text-[10.5px] font-medium", k.pill)}>{k.label}</span>
            <span>{fmt.int(h.shares)} shares</span>
            <span>·</span>
            <span>{h.stakeText}</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-neutral-500 transition-colors hover:bg-black/[0.1]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 scrollbar-thin">
        {mine ? (
          <p className="text-[12.5px] leading-relaxed text-neutral-600">
            This is your row on the {register.name} shareholders book. Only you can set an offer here.
          </p>
        ) : (
          <p className="text-[12.5px] leading-relaxed text-neutral-600">
            Message them on this platform. E-mail addresses are never shown. If you want their shares, open their
            offer on the list and negotiate in a private thread.
          </p>
        )}

        {!displayOnly && trade && onTrade && registerId && userEmail && (
          <HolderTradePanel
            holder={h}
            userEmail={userEmail}
            isMine={mine}
            registerId={registerId}
            trade={trade}
            onTrade={onTrade}
            onNotice={onNotice}
            onOpenInbox={onOpenInbox}
          />
        )}

        {!mine && !displayOnly && registerId && (
          <section className="rounded-2xl border border-black/[0.07] bg-white p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <MessageCircle className="h-4 w-4 text-[#0a84ff]" />
              Private message
            </div>
            <textarea
              value={hello}
              onChange={(e) => setHello(e.target.value)}
              rows={3}
              placeholder={`Write to ${h.displayName}. They will see this in their inbox, not on the forum.`}
              className="mt-2 w-full resize-none rounded-lg border border-black/[0.1] px-3 py-2 text-[13px]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void messageThem()}
              className="mt-2 h-9 rounded-lg bg-neutral-900 px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
            >
              Send private message
            </button>
          </section>
        )}
      </div>
    </>
  );
}
