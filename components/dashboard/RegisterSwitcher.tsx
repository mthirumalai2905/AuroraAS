"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Building2 } from "lucide-react";
import { registers, type RegisterInfo } from "@/lib/data/registers";
import { cn } from "@/lib/utils";

type Props = {
  current: RegisterInfo;
};

export function RegisterSwitcher({ current }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={rootRef} className="relative min-w-0 max-w-[280px] shrink">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title="Companies you can share-trade in"
        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-black/[0.04]"
      >
        <span
          className="h-6 w-6 shrink-0 rounded-md"
          style={{ background: `linear-gradient(135deg, ${current.colors[0]}, ${current.colors[1]})` }}
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1 text-[14px] font-semibold leading-tight">
            <span className="truncate">{current.shortName}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform", open && "rotate-180")} />
          </span>
          <span className="block truncate text-[11px] text-neutral-500">Shareholders book</span>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
            className="absolute left-0 top-12 z-50 w-[min(320px,calc(100vw-24px))] origin-top-left overflow-hidden rounded-xl border border-black/[0.08] bg-white/95 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.25)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-1.5 px-3 pt-3 pb-1.5 text-[10.5px] font-medium tracking-[0.04em] text-neutral-500 uppercase">
              <Building2 className="h-3 w-3" /> Companies
            </div>
            <div className="p-1 pb-2">
              {registers.map((r) => {
                const active = r.id === current.id;
                return (
                  <Link
                    key={r.id}
                    href={r.href}
                    onClick={() => setOpen(false)}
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
                      <span className="block truncate text-[13px] font-medium text-neutral-900">{r.shortName}</span>
                      <span className="block truncate text-[11px] text-neutral-500">
                        {r.sample ? "Book not imported yet" : "Shareholders book"}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-[#0a84ff]" />}
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
