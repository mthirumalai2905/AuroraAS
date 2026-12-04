"use client";

import { Building2, Crown, Globe2, Layers, Users } from "lucide-react";
import type { AuroraEquityRegister } from "@/lib/data/aurora-equity";
import { fmt } from "@/lib/format";

export function RegisterKpis({ register }: { register: AuroraEquityRegister }) {
  const s = register.summary;
  const cards = [
    {
      icon: Layers,
      label: "Share capital",
      value: fmt.int(register.sharesOutstanding),
      foot: `${register.shareClass.toLowerCase()} · org. nr ${register.orgNr}`,
    },
    {
      icon: Users,
      label: "Shareholders",
      value: fmt.int(s.holders),
      foot: `${s.companies} companies · ${s.persons} private`,
    },
    {
      icon: Crown,
      label: "Largest holder",
      value: fmt.pct(s.largest.pct),
      foot: s.largest.displayName ?? s.largest.name,
    },
    {
      icon: Building2,
      label: "Top 10 concentration",
      value: fmt.pct(s.top10Pct, 1),
      foot: `${fmt.pct(s.companySharesPct, 1)} held via companies`,
    },
    {
      icon: Globe2,
      label: "Domestic ownership",
      value: fmt.pct(s.domesticPct, 1),
      foot: `Norway · ${s.countries} countries in total`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-black/[0.07] bg-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] md:grid-cols-3 xl:grid-cols-5">
      {cards.map((c) => (
        <div key={c.label} className="min-w-0 bg-white px-4 py-3">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
            <c.icon className="h-3.5 w-3.5 text-neutral-400" />
            {c.label}
          </div>
          <div className="mt-1.5 truncate text-[20px] font-semibold leading-none tracking-tight tabular-nums text-neutral-900">
            {c.value}
          </div>
          <div className="mt-1.5 truncate text-[11.5px] text-neutral-400" title={c.foot}>
            {c.foot}
          </div>
        </div>
      ))}
    </div>
  );
}
