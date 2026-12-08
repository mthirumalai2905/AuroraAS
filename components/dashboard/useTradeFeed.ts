"use client";

import { useCallback, useEffect, useState } from "react";
import type { TradeSnapshot } from "@/lib/data/trade";

const POLL_MS = 5000;
const empty: TradeSnapshot = { listings: [], threads: [] };

export function useTradeFeed(registerId: string, enabled = true) {
  const [trade, setTrade] = useState<TradeSnapshot>(empty);

  const pull = useCallback(() => {
    if (!enabled) return;
    fetch(`/api/trade?register=${encodeURIComponent(registerId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.trade) setTrade(data.trade);
      })
      .catch(() => {
        /* keep last snapshot */
      });
  }, [enabled, registerId]);

  useEffect(() => {
    if (!enabled) return;
    pull();
    const t = window.setInterval(pull, POLL_MS);
    return () => window.clearInterval(t);
  }, [enabled, pull]);

  return { trade, setTrade, refresh: pull };
}
