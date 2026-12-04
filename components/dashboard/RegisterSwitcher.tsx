"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, Users } from "lucide-react";
import type { Shareholder } from "@/lib/data/aurora-equity";
import { registers, type RegisterInfo } from "@/lib/data/registers";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  current: RegisterInfo;
  subtitle: string;
  holders: Shareholder[];
  currentHolderId?: string | null;
};

export function RegisterSwitcher({ current, subtitle, holders, currentHolderId }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const currentHolder = currentHolderId ? holders.find((h) => h.id === currentHolderId) ?? null : null;

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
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

  const q = query.trim().toLowerCase();
  const registerList = useMemo(
    () => (q ? registers.filter((r) => `${r.name} ${r.ticker} ${r.orgNr}`.toLowerCase().includes(q)) : registers),
    [q]
  );
  const holderList = useMemo(
    () =>
      q
        ? holders.filter((h) =>
            `${h.displayName} ${h.name} ${h.firstName} ${h.investorId} ${h.email} ${h.city}`.toLowerCase().includes(q)
          )
        : holders,
    [holders, q]
  );

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative min-w-0 max-w-[280px] shrink">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-black/[0.04]"
      >
        <span
          className="h-6 w-6 shrink-0 rounded-md"
          style={{ background: `linear-gradient(135deg, ${current.colors[0]}, ${current.colors[1]})` }}
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1 text-[14px] font-semibold leading-tight">
            <span className="truncate">{currentHolder ? currentHolder.displayName : current.name}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform", open && "rotate-180")} />
          </span>
          <span className="block truncate text-[11px] text-neutral-500">
            {currentHolder ? `${current.name} · shareholder #${currentHolder.rank}` : subtitle}
          </span>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
            className="absolute left-0 top-12 z-50 w-[min(380px,calc(100vw-24px))] origin-top-left overflow-hidden rounded-xl border border-black/[0.08] bg-white/95 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.25)] backdrop-blur-xl"
          >
            <div className="border-b border-black/[0.06] p-2">
              <label className="flex h-8 items-center gap-2 rounded-lg bg-black/[0.045] px-2.5">
                <Search className="h-3.5 w-3.5 text-neutral-400" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search companies or ${holders.length} shareholders…`}
                  className="min-w-0 flex-1 bg-transparent text-[13px] placeholder:text-neutral-400 focus:outline-none"
                />
              </label>
            </div>
            <div className="max-h-[min(480px,65vh)] overflow-y-auto p-1">
              {registerList.length > 0 && <SectionLabel>Companies · {registerList.length}</SectionLabel>}
              {registerList.map((r) => {
                const active = r.id === current.id && !currentHolder;
                return (
                  <Link
                    key={r.id}
                    href={r.href}
                    onClick={close}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors",
                      active ? "bg-[#0a84ff]/10" : "hover:bg-black/[0.04]"
                    )}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-md"
                      style={{ background: `linear-gradient(135deg, ${r.colors[0]}, ${r.colors[1]})` }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-neutral-900">{r.name}</span>
                      <span className="block truncate text-[11px] text-neutral-500">
                        {r.ticker} · {fmt.int(r.sharesOutstanding)} shares{r.sample ? " · sample" : ""}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-[#0a84ff]" />}
                  </Link>
                );
              })}

              {holderList.length > 0 && (
                <SectionLabel>
                  <Users className="h-3 w-3" /> Shareholders of {current.shortName} · {holderList.length}
                </SectionLabel>
              )}
              {holderList.map((h) => {
                const active = h.kind === "company" ? h.id === current.id : h.id === currentHolderId;
                const href =
                  h.kind === "company"
                    ? h.name.toUpperCase().includes("AURORA EQUITY")
                      ? "/dashboard"
                      : `/dashboard/${encodeURIComponent(h.id)}`
                    : `${current.href}?holder=${encodeURIComponent(h.id)}`;
                return (
                  <Link
                    key={h.id}
                    href={href}
                    onClick={close}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors",
                      active ? "bg-[#0a84ff]/10" : "hover:bg-black/[0.04]"
                    )}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/[0.05] text-[10.5px] font-semibold tabular-nums text-neutral-500">
                      {h.rank}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-neutral-900">{h.displayName}</span>
                      <span className="block truncate text-[11px] text-neutral-500">
                        {fmt.int(h.shares)} shares · {h.stakeText} · {h.kind === "company" ? "Company" : "Private"}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-[#0a84ff]" />}
                  </Link>
                );
              })}

              {registerList.length === 0 && holderList.length === 0 && (
                <div className="px-3 py-6 text-center text-[12px] text-neutral-400">No company or shareholder matches.</div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-1.5 bg-white/95 px-2.5 pb-1 pt-2 text-[10.5px] font-medium tracking-[0.04em] text-neutral-500 uppercase backdrop-blur">
      {children}
    </div>
  );
}
