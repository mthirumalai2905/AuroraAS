"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  Keyboard,
  Lock,
  LogOut,
  Expand,
  MessagesSquare,
  Shrink,
  SlidersHorizontal,
  Pencil,
  Plus,
  Rows2,
  Rows4,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useClerk } from "@clerk/nextjs";
import { LogoMark } from "@/components/ui/Logo";
import { ShareholderDrawer } from "@/components/dashboard/ShareholderDrawer";
import { ForumBoard } from "@/components/dashboard/ForumBoard";
import { ForumNotifications } from "@/components/dashboard/ForumNotifications";
import { useForumFeed } from "@/components/dashboard/useForumFeed";
import { useTradeFeed } from "@/components/dashboard/useTradeFeed";
import { RegistrarChatDrawer, type StagedAction } from "@/components/dashboard/RegistrarChatDrawer";
import { SheetGrid, formatKind, toCSV, type Stats } from "@/components/dashboard/SheetGrid";
import { companyHoldingsColumns, companyMatrixColumns, ledgerSheetColumns, registerLogColumns, shareholderColumns } from "@/components/dashboard/sheets";
import type { AuroraEquityRegister, Shareholder, ShareholderKind } from "@/lib/data/aurora-equity";
import { holderForEmail } from "@/lib/data/forum";
import { buildCompanyMatrix } from "@/lib/data/company-matrix";
import { buildLedgerTransactions } from "@/lib/data/ledger";
import { composeRegister, eventsToLiveLedger, type RegisterEvent } from "@/lib/data/register-log";
import { canWriteDashboard, type Stakeholder } from "@/lib/auth";
import type { RegisterInfo } from "@/lib/data/registers";
import { RegisterSwitcher } from "@/components/dashboard/RegisterSwitcher";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TRADING_ENABLED } from "@/lib/config/phase";

const SHEETS = [
  { id: "register", label: "Aurora Equity" },
  { id: "ledger", label: "Trade Ledger" },
  { id: "log", label: "Register log" },
  { id: "companies", label: "Companies" },
  { id: "matrix", label: "Ownership matrix" },
] as const;
type SheetId = (typeof SHEETS)[number]["id"];
type KindFilter = "all" | ShareholderKind;

type Props = {
  user: Stakeholder;
  registerInfo: RegisterInfo;
  capTable: AuroraEquityRegister;
  events: RegisterEvent[];
  /** When set, the dashboard opens focused on this one shareholder. */
  focusHolderId?: string | null;
  /** Sample / dummy books: no Neon writes, no forum mail. */
  displayOnly?: boolean;
};

export function Dashboard({
  user,
  registerInfo,
  capTable,
  events,
  focusHolderId = null,
  displayOnly = false,
}: Props) {
  const router = useRouter();
  const { signOut } = useClerk();
  const canWrite = Boolean(!displayOnly && user.canWrite && canWriteDashboard(user.email));
  const [sheet, setSheet] = useState<SheetId>(focusHolderId ? "ledger" : "register");
  const [direction, setDirection] = useState(1);
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [density, setDensity] = useState<"compact" | "comfortable">("comfortable");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [holderDrawer, setHolderDrawer] = useState<Shareholder | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [toast, setToast] = useState<{ id: number; msg: string } | null>(null);
  const [shareholdersState, setShareholdersState] = useState<Shareholder[]>(capTable.shareholders);
  const [eventsState, setEventsState] = useState<RegisterEvent[]>(events);
  const [showBatchCols, setShowBatchCols] = useState(false);
  const [writeModalOpen, setWriteModalOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [forumOpen, setForumOpen] = useState(false);
  // Links in notification e-mails end in ?forum=open: open the forum panel straight away.
  useEffect(() => {
    if (displayOnly) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("forum") !== "open") return;
    setForumOpen(true);
    url.searchParams.delete("forum");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [displayOnly]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [spreadsheetMode, setSpreadsheetMode] = useState(false);

  // Remember view preferences in this browser.
  useEffect(() => {
    const saved = window.localStorage.getItem("aurora-dashboard-view");
    if (!saved) return;
    try {
      const v = JSON.parse(saved) as { density?: "compact" | "comfortable"; spreadsheetMode?: boolean };
      if (v.density === "compact" || v.density === "comfortable") setDensity(v.density);
      if (typeof v.spreadsheetMode === "boolean") setSpreadsheetMode(v.spreadsheetMode);
    } catch {
      /* ignore bad saved value */
    }
  }, []);
  useEffect(() => {
    window.localStorage.setItem("aurora-dashboard-view", JSON.stringify({ density, spreadsheetMode }));
  }, [density, spreadsheetMode]);
  const forumFeed = useForumFeed(registerInfo.id, user.email, !displayOnly);
  // Trading UI is off on aurora-v1. Hook stays so Phase 2 can be flipped back on.
  const tradeFeed = useTradeFeed(registerInfo.id, TRADING_ENABLED && !displayOnly);
  const { markSeen: markForumSeen } = forumFeed;
  // While the forum panel is open, everything arriving counts as read.
  useEffect(() => {
    if (forumOpen) markForumSeen();
  }, [forumOpen, markForumSeen, forumFeed.forum.messages.length]);
  const [newHolder, setNewHolder] = useState({
    name: "",
    firstName: "",
    investorId: "",
    shares: "",
    email: "",
    activity: false,
    city: "OSLO",
    country: "Norway",
    address: "",
    postalCode: "",
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const isRegister = sheet === "register";

  const liveCapTable = useMemo(
    () =>
      composeRegister(shareholdersState, {
        name: capTable.name,
        orgNr: capTable.orgNr,
        asOf: capTable.asOf,
        shareClass: capTable.shareClass,
      }),
    [capTable.asOf, capTable.name, capTable.orgNr, capTable.shareClass, shareholdersState]
  );
  const myHolding = useMemo(() => holderForEmail(liveCapTable, user.email), [liveCapTable, user.email]);
  const liveTransactions = useMemo(() => eventsToLiveLedger(eventsState), [eventsState]);
  const focusHolder = useMemo(
    () => (focusHolderId ? liveCapTable.shareholders.find((h) => h.id === focusHolderId) ?? null : null),
    [focusHolderId, liveCapTable.shareholders]
  );

  const applyPersisted = useCallback((register: AuroraEquityRegister, nextEvents: RegisterEvent[]) => {
    setShareholdersState(register.shareholders);
    setEventsState(nextEvents);
  }, []);

  // Keep the register live: re-pull every 15s and apply only when something was written since.
  const syncSignature = useRef("");
  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      fetch(`/api/register?register=${encodeURIComponent(registerInfo.id)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.register) return;
          const nextEvents: RegisterEvent[] = data.events ?? [];
          const signature = `${data.register.shareholders.length}:${nextEvents.length}:${nextEvents.at(-1)?.id ?? ""}`;
          if (signature !== syncSignature.current) {
            syncSignature.current = signature;
            applyPersisted(data.register, nextEvents);
          }
        })
        .catch(() => {
          /* keep the last book on screen */
        });
    };
    pull();
    const t = window.setInterval(pull, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [applyPersisted, registerInfo.id]);

  const notify = useCallback((msg: string) => setToast({ id: Date.now(), msg }), []);
  const closeHolderDrawer = useCallback(() => setHolderDrawer(null), []);
  const [entireScreen, setEntireScreen] = useState(false);

  // "Entire screen" = real browser full screen (hides tabs, address bar and taskbar).
  useEffect(() => {
    const onChange = () => {
      setEntireScreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleEntireScreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    if (!document.documentElement.requestFullscreen) {
      notify("This browser does not support full screen mode.");
      return;
    }
    document.documentElement.requestFullscreen().catch(() => notify("The browser blocked full screen mode."));
  }, [notify]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setChatOpen((o) => !o);
      } else if (e.key === "Escape" && forumOpen) {
        setForumOpen(false);
      } else if (e.key === "Escape" && chatOpen) {
        setChatOpen(false);
      } else if (
        e.key.toLowerCase() === "f" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        toggleEntireScreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chatOpen, forumOpen, toggleEntireScreen]);

  const holdersRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return liveCapTable.shareholders.filter(
      (h) =>
        (kindFilter === "all" || h.kind === kindFilter) &&
        (!q ||
          `${h.stakeText} ${h.shares} ${h.name} ${h.firstName} ${h.investorId} ${h.address} ${h.address2} ${h.postalCode} ${h.city} ${h.country} ${h.email} ${h.activity ? "yes" : "no"}`
            .toLowerCase()
            .includes(q))
    );
  }, [liveCapTable.shareholders, kindFilter, query]);

  const allLedgerRows = useMemo(
    () => buildLedgerTransactions(liveCapTable.shareholders, liveTransactions),
    [liveCapTable.shareholders, liveTransactions]
  );

  const ledgerRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = focusHolder
      ? allLedgerRows.filter((tx) => tx.sellerId === focusHolder.id || tx.buyerId === focusHolder.id)
      : allLedgerRows;
    if (!q) return base;
    return base.filter((tx) =>
      `${tx.id} ${tx.dateLabel} ${tx.batchGroup} ${tx.sellerName} ${tx.buyerName} ${tx.shares} ${tx.auditHash}`
        .toLowerCase()
        .includes(q)
    );
  }, [allLedgerRows, focusHolder, query]);

  const selectHolderById = useCallback(
    (holderId: string) => {
      const found = liveCapTable.shareholders.find((h) => h.id === holderId);
      if (found) setHolderDrawer(found);
    },
    [liveCapTable.shareholders]
  );

  const openShareholder = useCallback((h: Shareholder) => {
    setHolderDrawer(h);
  }, []);

  const companyRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return liveCapTable.shareholders.filter(
      (h) =>
        h.kind === "company" &&
        (!q ||
          `${h.name} ${h.firstName} ${h.investorId} ${h.address} ${h.city} ${h.country} ${h.email}`
            .toLowerCase()
            .includes(q))
    );
  }, [liveCapTable.shareholders, query]);

  const matrixRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return buildCompanyMatrix(liveCapTable.shareholders).filter(
      (h) =>
        !q ||
        `${h.name} ${h.investorId} ${h.city} ${h.country} ${h.band} ${h.leaderName} ${h.nextPeerName ?? ""}`
          .toLowerCase()
          .includes(q)
    );
  }, [liveCapTable.shareholders, query]);

  const cCols = useMemo(
    () =>
      companyHoldingsColumns({
        allShareholders: liveCapTable.shareholders,
        liveTransactions,
        onInspectHolder: setHolderDrawer,
      }),
    [liveCapTable.shareholders, liveTransactions]
  );
  const logRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = [...eventsState]
      .reverse()
      .filter((e) => !focusHolder || e.holderId === focusHolder.id || e.counterpartyId === focusHolder.id);
    if (!q) return rows;
    return rows.filter((e) =>
      `${e.kind} ${e.holderName} ${e.counterpartyName ?? ""} ${e.field ?? ""} ${e.note ?? ""} ${e.actor} ${e.source} ${e.auditHash}`
        .toLowerCase()
        .includes(q)
    );
  }, [eventsState, focusHolder, query]);
  const mCols = useMemo(() => companyMatrixColumns(registerInfo.shortName), [registerInfo.shortName]);
  const sheetLabel = (id: SheetId) => (id === "register" ? registerInfo.shortName : SHEETS.find((s) => s.id === id)?.label ?? id);
  const logCols = useMemo(() => registerLogColumns(), []);
  const lCols = useMemo(() => ledgerSheetColumns(selectHolderById), [selectHolderById]);
  const sCols = useMemo(
    () =>
      shareholderColumns({
        showBatchColumns: showBatchCols && registerInfo.hasBatchColumns,
        allShareholders: liveCapTable.shareholders,
        liveTransactions,
        onInspectHolder: setHolderDrawer,
      }),
    [showBatchCols, registerInfo.hasBatchColumns, liveCapTable.shareholders, liveTransactions]
  );

  const counts: Record<SheetId, number> = {
    register: holdersRows.length,
    ledger: ledgerRows.length,
    log: logRows.length,
    companies: companyRows.length,
    matrix: matrixRows.length,
  };

  function switchSheet(id: SheetId) {
    const from = SHEETS.findIndex((s) => s.id === sheet);
    const to = SHEETS.findIndex((s) => s.id === id);
    setDirection(to >= from ? 1 : -1);
    setSheet(id);
  }

  function exportCSV() {
    const csv =
      sheet === "register"
        ? toCSV(sCols, holdersRows)
        : sheet === "ledger"
          ? toCSV(lCols, ledgerRows)
          : sheet === "log"
            ? toCSV(logCols, logRows)
            : sheet === "companies"
              ? toCSV(cCols, companyRows)
              : toCSV(mCols, matrixRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${registerInfo.id}-${sheet}-${capTable.asOf}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${sheetLabel(sheet)} as CSV`);
  }

  async function logout() {
    try {
      await signOut({ redirectUrl: "/sign-in" });
    } catch {
      router.push("/sign-in");
      router.refresh();
    }
  }

  const handleWriteShareholderCell = useCallback(
    async (row: Shareholder, columnKey: string, rawValue: string) => {
      if (!canWrite) {
        notify("Read-only access. Only paal@synx.tools and thiru@synx.tools have write access.");
        return;
      }

      const res = await fetch("/api/register/write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ register: registerInfo.id, action: "cell-update", source: "grid", id: row.id, columnKey, value: rawValue }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.register) {
        notify(data.error ?? "Write denied by server.");
        return;
      }

      applyPersisted(data.register, data.events ?? eventsState);
      notify(`Saved changes to ${row.name}`);
    },
    [applyPersisted, canWrite, eventsState, notify]
  );

  async function handleAddShareholder(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) {
      notify("Read-only access. Only paal@synx.tools and thiru@synx.tools have write access.");
      return;
    }
    const parsedShares = Number(newHolder.shares.replace(/[^0-9]/g, ""));
    if (!newHolder.name.trim() || !Number.isFinite(parsedShares) || parsedShares <= 0) {
      notify("Please enter a valid shareholder name and share count.");
      return;
    }

    const res = await fetch("/api/register/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ register: registerInfo.id, action: "add-shareholder", source: "modal", holder: newHolder }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.register) {
      notify(data.error ?? "Write denied by server.");
      return;
    }

    applyPersisted(data.register, data.events ?? eventsState);
    setWriteModalOpen(false);
    setNewHolder({
      name: "",
      firstName: "",
      investorId: "",
      shares: "",
      email: "",
      activity: false,
      city: "OSLO",
      country: "Norway",
      address: "",
      postalCode: "",
    });
    notify(`Added ${newHolder.name.trim()} (${fmt.int(parsedShares)} shares) to register`);
  }

  const handleExecuteChatAction = useCallback(
    async (action: StagedAction): Promise<{ ok: boolean; error?: string }> => {
      if (!canWrite) {
        return {
          ok: false,
          error: "Read-only access. Only paal@synx.tools and thiru@synx.tools have write access.",
        };
      }

      if (action.kind === "transfer") {
        const res = await fetch("/api/register/write", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ register: registerInfo.id,
            action: "transfer-shares",
            source: "copilot",
            shares: action.shares,
            fromId: action.fromId,
            fromBefore: action.fromBefore,
            fromAfter: action.fromAfter,
            toId: action.toId,
            toName: action.toName,
            toBefore: action.toBefore,
            toAfter: action.toAfter,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.register) {
          return { ok: false, error: data.error ?? "Transfer rejected by server." };
        }
        applyPersisted(data.register, data.events ?? eventsState);
        notify(`Transferred ${fmt.int(action.shares)} shares from ${action.fromName} to ${action.toName}`);
        return { ok: true };
      }

      if (action.kind === "add_holder") {
        const res = await fetch("/api/register/write", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ register: registerInfo.id, action: "add-shareholder", source: "copilot", holder: action }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.register) {
          return { ok: false, error: data.error ?? "Add entry rejected by server." };
        }
        applyPersisted(data.register, data.events ?? eventsState);
        notify(`Added ${action.name} (${fmt.int(action.shares)} shares)`);
        return { ok: true };
      }

      if (action.kind === "update_field") {
        const res = await fetch("/api/register/write", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ register: registerInfo.id,
            action: "cell-update",
            source: "copilot",
            id: action.holderId,
            columnKey: action.field,
            value: action.afterValue,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.register) {
          return { ok: false, error: data.error ?? "Update rejected by server." };
        }
        applyPersisted(data.register, data.events ?? eventsState);
        notify(`Updated ${action.fieldLabel} for ${action.holderName}`);
        return { ok: true };
      }

      return { ok: false, error: "Unsupported action." };
    },
    [applyPersisted, canWrite, eventsState, notify]
  );

  const handleRevertChatAction = useCallback(
    async (action: StagedAction): Promise<{ ok: boolean; error?: string }> => {
      if (!canWrite) return { ok: false, error: "Read-only access." };
      const res = await fetch("/api/register/write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ register: registerInfo.id, action: "revert", source: "revert", target: action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.register) {
        return { ok: false, error: data.error ?? "Could not revert transaction." };
      }
      applyPersisted(data.register, data.events ?? eventsState);
      notify("Reverted and written to the register log");
      return { ok: true };
    },
    [applyPersisted, canWrite, eventsState, notify]
  );

  const gridProps = { density, onStats: setStats, onNotice: notify, canWrite, spreadsheetMode };

  return (
    <div className="fixed inset-0 flex flex-col bg-[#f5f5f7] text-neutral-900 [color-scheme:light] selection:bg-[#0a84ff]/20 selection:text-neutral-900">
      {/* App bar */}
      <header
        className={cn(
          "relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-black/[0.06] bg-white/75 px-3 backdrop-blur-xl md:px-4",
          entireScreen && "hidden"
        )}
      >
        <Link href="/" className="flex items-center gap-2 rounded-lg p-1 transition-colors hover:bg-black/[0.04]" aria-label="Aurora Equity website">
          <LogoMark className="h-6 w-6" />
        </Link>
        <RegisterSwitcher
          current={registerInfo}
          subtitle={
            displayOnly
              ? `Sample register · as of ${fmt.date(capTable.asOf)}`
              : `${user.entity} · as of ${fmt.date(capTable.asOf)}`
          }
          holders={liveCapTable.shareholders}
          currentHolderId={focusHolder?.id ?? null}
        />

        <label className="group mx-auto hidden h-9 min-w-0 flex-1 max-w-md items-center gap-2 rounded-xl bg-black/[0.045] px-3 transition-all focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(10,132,255,0.25)] md:flex">
          <Search className="h-4 w-4 text-neutral-400" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              sheet === "ledger"
                ? "Search ledger refs, counterparties, audit hashes…"
                : sheet === "log"
                  ? "Search adds, credits, debits, actors, audit hashes…"
                  : sheet === "companies" || sheet === "matrix"
                    ? "Search registered companies, org. numbers, cities…"
                    : "Search shareholders, org. numbers, cities, e-mails…"
            }
            className="min-w-0 flex-1 bg-transparent text-[13px] placeholder:text-neutral-400 focus:outline-none"
          />
          <kbd className="rounded-md border border-black/10 bg-white px-1.5 py-0.5 font-sans text-[10px] text-neutral-400">Ctrl K</kbd>
        </label>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 md:ml-0 xl:gap-2">
          {canWrite && isRegister && (
            <button
              onClick={() => setWriteModalOpen(true)}
              title="Write a new shareholder entry"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0a84ff] px-2.5 text-[13px] font-medium text-white shadow-[0_1px_2px_rgba(10,132,255,0.28)] transition-all hover:bg-[#0070e0] active:scale-[0.97] xl:px-3"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden lg:inline">Write entry</span>
            </button>
          )}
          {!displayOnly && (
            <>
              {TRADING_ENABLED && myHolding && (
                <button
                  onClick={() => setHolderDrawer(myHolding)}
                  title="Open your holding — sell or buy from here"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-black/[0.08] bg-white px-2.5 text-[13px] font-medium text-neutral-800 shadow-[0_1px_1px_rgba(0,0,0,0.04)] transition-all hover:bg-neutral-50 active:scale-[0.97] xl:px-3"
                >
                  <User className="h-4 w-4 text-[#0a84ff]" />
                  <span className="hidden lg:inline">My shares</span>
                </button>
              )}
              <button
                onClick={() => setForumOpen(true)}
                title="Shareholder news and messages"
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-[13px] font-medium shadow-[0_1px_1px_rgba(0,0,0,0.04)] transition-all active:scale-[0.97] xl:px-3",
                  forumOpen
                    ? "border-[#0a84ff]/30 bg-[#0a84ff]/10 text-[#0a6bd6]"
                    : "border-black/[0.08] bg-white text-neutral-800 hover:bg-neutral-50"
                )}
              >
                <MessagesSquare className="h-4 w-4 text-[#0a84ff]" />
                <span className="hidden lg:inline">Forum</span>
              </button>
              <ForumNotifications
                notifications={forumFeed.notifications}
                unreadCount={forumFeed.unreadCount}
                seenAt={forumFeed.seenAt}
                userEmail={user.email}
                onOpenForum={() => setForumOpen(true)}
                onMarkSeen={forumFeed.markSeen}
              />
            </>
          )}
          <button
            onClick={() => setChatOpen((o) => !o)}
            title="Open Registrar Copilot (Ctrl+J)"
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-[13px] font-medium shadow-[0_1px_1px_rgba(0,0,0,0.04)] transition-all active:scale-[0.97] xl:px-3",
              chatOpen
                ? "border-[#231d3a] bg-[#231d3a] text-white"
                : "border-black/[0.08] bg-white text-neutral-800 hover:bg-neutral-50"
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#0a84ff]" />
            <span className="hidden lg:inline">Copilot</span>
          </button>

          <span className="mx-0.5 hidden h-6 w-px bg-black/[0.08] sm:block" />

          <div className="relative">
            <button
              onClick={() => setMenuOpen((o) => !o)}
              title={canWrite ? `Write access · ${user.email}` : "Read-only access"}
              className="flex h-9 items-center gap-1.5 rounded-xl pl-1 pr-1.5 transition-colors hover:bg-black/[0.04]"
            >
              <span className="relative grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-[11px] font-semibold text-white">
                {user.name.split(" ").map((n) => n[0]).join("").slice(0, 3)}
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 grid h-3.5 w-3.5 place-items-center rounded-full ring-2 ring-white",
                    canWrite ? "bg-[#0a84ff]" : "bg-neutral-400"
                  )}
                >
                  {canWrite ? <Pencil className="h-2 w-2 text-white" /> : <Lock className="h-2 w-2 text-white" />}
                </span>
              </span>
              <ChevronDown className={cn("h-3.5 w-3.5 text-neutral-400 transition-transform", menuOpen && "rotate-180")} />
            </button>
            <Popover open={menuOpen} onClose={() => setMenuOpen(false)} className="right-0 w-64">
              <div className="border-b border-black/[0.06] px-3 py-3">
                <div className="text-[13px] font-semibold">{user.name}</div>
                <div className="text-[12px] text-neutral-500">{user.role}</div>
                <div className="text-[12px] text-neutral-500">{user.email}</div>
                <div
                  className={cn(
                    "mt-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    canWrite ? "bg-[#0a84ff]/12 text-[#0a6bd6]" : "bg-black/[0.05] text-neutral-600"
                  )}
                >
                  {canWrite ? <Pencil className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {canWrite ? "Write access" : "Read-only"}
                </div>
              </div>
              <Link href="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] hover:bg-black/[0.04]">
                Back to aurora-as.com
              </Link>
              <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-[#d70015] hover:bg-[#ff3b30]/[0.06]">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </Popover>
          </div>
        </div>
      </header>

      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          entireScreen ? "gap-0 p-0" : "gap-2.5 p-2.5 md:p-3.5"
        )}
      >
        <AnimatePresence initial={false}>
          {!entireScreen && !focusHolder && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col gap-2.5 overflow-hidden"
            >
              <div className="flex min-w-0 items-center justify-between gap-4 px-0.5">
                <h1 suppressHydrationWarning className="flex shrink-0 items-center gap-2 text-[17px] font-semibold tracking-tight">
                  Welcome, {user.name.split(" ")[0]}
                  {registerInfo.sample && (
                    <span
                      title="Generated opening register for this portfolio company. Trades and edits you make here are saved for real."
                      className="rounded-full bg-[#ff9f0a]/15 px-2 py-0.5 text-[11px] font-medium tracking-normal text-[#b25000]"
                    >
                      Sample register
                    </span>
                  )}
                </h1>
                <p className="min-w-0 truncate text-[12.5px] text-neutral-500">
                  {sheet === "companies"
                    ? `${liveCapTable.summary.companies} registered companies on the ${capTable.name} register · ${fmt.pct(liveCapTable.summary.companySharesPct, 1)} of share capital`
                    : sheet === "matrix"
                      ? `Ownership matrix of registered companies in ${capTable.name} · ranked by stake, city cluster and control band`
                      : sheet === "log"
                        ? `${eventsState.length} persisted register events · every add, credit, debit and field change`
                        : `Shareholder register of ${capTable.name} (org. nr ${capTable.orgNr}) · ${fmt.int(liveCapTable.sharesOutstanding)} shares across ${liveCapTable.summary.holders} holders`}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toolbar */}
        <div className={cn("flex flex-wrap items-center gap-2", entireScreen && "hidden")}>
          <AnimatePresence initial={false}>
            {isRegister && (
              <motion.div
                key="kind"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center gap-2 overflow-hidden"
              >
                <Segmented
                  id="kind"
                  value={kindFilter}
                  onChange={setKindFilter}
                  options={[
                    { value: "all", label: "All holders" },
                    { value: "company", label: `Companies · ${liveCapTable.summary.companies}` },
                    { value: "person", label: `Private · ${liveCapTable.summary.persons}` },
                  ]}
                />
                {registerInfo.hasBatchColumns && (
                <button
                  type="button"
                  onClick={() => setShowBatchCols((v) => !v)}
                  title="Show or hide the 24 historical October batch transfer columns"
                  aria-pressed={showBatchCols}
                  className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-medium transition-all active:scale-[0.97]", showBatchCols ? "border-[#0a84ff]/30 bg-[#0a84ff]/10 text-[#0a6bd6]" : "border-black/[0.08] bg-white text-neutral-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:bg-neutral-50")}
                >
                  <span
                    className={cn(
                      "grid h-3.5 w-3.5 place-items-center rounded-[4px] border transition-colors",
                      showBatchCols ? "border-[#0a84ff] bg-[#0a84ff] text-white" : "border-black/25 bg-white"
                    )}
                  >
                    {showBatchCols && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                  </span>
                  Batch columns
                </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <label className="flex h-9 items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3 md:hidden">
            <Search className="h-3.5 w-3.5 text-neutral-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="w-28 bg-transparent text-[13px] focus:outline-none" />
          </label>

          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => setShortcutsOpen((o) => !o)}
              title="View options and keyboard shortcuts"
              aria-label="View options"
              className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-medium transition-all active:scale-[0.97]", shortcutsOpen ? "border-[#0a84ff]/30 bg-[#0a84ff]/10 text-[#0a6bd6]" : "border-black/[0.08] bg-white text-neutral-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:bg-neutral-50")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>View</span>
            </button>
            <Popover open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} className="right-0 w-72">
              <div className="space-y-3 border-b border-black/[0.06] px-3 pt-3 pb-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-neutral-700">Row height</span>
                  <Segmented
                    id="density-menu"
                    value={density}
                    onChange={setDensity}
                    options={[
                      { value: "comfortable", label: <Rows2 className="h-4 w-4" />, title: "Comfortable rows" },
                      { value: "compact", label: <Rows4 className="h-4 w-4" />, title: "Compact rows" },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={spreadsheetMode}
                  onClick={() => setSpreadsheetMode((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <span>
                    <span className="block text-[12.5px] text-neutral-700">Spreadsheet tools</span>
                    <span className="block text-[11px] text-neutral-400">Formula bar, A·B·C columns, cell borders</span>
                  </span>
                  <span
                    className={cn(
                      "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200",
                      spreadsheetMode ? "bg-[#30d158]" : "bg-black/[0.15]"
                    )}
                  >
                    <motion.span
                      layout
                      transition={{ type: "spring", stiffness: 600, damping: 35 }}
                      className={cn(
                        "absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)]",
                        spreadsheetMode ? "right-[2px]" : "left-[2px]"
                      )}
                    />
                  </span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1.5 text-[12px] font-semibold text-neutral-900">
                <Keyboard className="h-3.5 w-3.5 text-neutral-400" /> Keyboard shortcuts
              </div>
              <dl className="space-y-1 px-3 pb-3 text-[12.5px]">
                {(
                  [
                    ["Move between cells", "Arrow keys"],
                    ["Select a range", "Shift + arrows"],
                    ["Copy selection", "Ctrl C"],
                    ...(canWrite && isRegister ? ([["Edit a cell", "Enter / double-click"]] as const) : []),
                    ["Shareholder details", "Enter"],
                    ["Search", "Ctrl K"],
                    ["Copilot", "Ctrl J"],
                    ["Entire screen", "F"],
                  ] as const
                ).map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <dt className="text-neutral-600">{label}</dt>
                    <dd>
                      <kbd className="rounded-md border border-black/10 bg-neutral-50 px-1.5 py-0.5 font-sans text-[11px] text-neutral-600">
                        {keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </Popover>
          </div>

          <button
            onClick={toggleEntireScreen}
            title={entireScreen ? "Exit entire screen (F or Esc)" : "Use the entire screen (F)"}
            className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-medium transition-all active:scale-[0.97]", entireScreen ? "border-[#0a84ff]/30 bg-[#0a84ff]/10 text-[#0a6bd6]" : "border-black/[0.08] bg-white text-neutral-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:bg-neutral-50")}
          >
            {entireScreen ? <Shrink className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
            <span>{entireScreen ? "Exit entire screen" : "Entire screen"}</span>
          </button>
          <button
            onClick={exportCSV}
            title="Export this sheet as CSV"
            className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-medium transition-all active:scale-[0.97]", "border-black/[0.08] bg-white text-neutral-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:bg-neutral-50")}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
        </div>

        {/* Workbook */}
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-hidden bg-white",
            entireScreen ? "rounded-none border-0" : "rounded-xl border border-black/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
          )}
        >
          <div className="relative min-h-0 flex-1">
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.div
                key={sheet}
                custom={direction}
                variants={{
                  enter: (d: number) => ({ opacity: 0, x: d * 24 }),
                  center: { opacity: 1, x: 0 },
                  exit: (d: number) => ({ opacity: 0, x: d * -24 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
              >
                {sheet === "register" && (
                  <SheetGrid
                    id="register"
                    rows={holdersRows}
                    columns={sCols}
                    getRowId={(h) => h.id}
                    onOpenRow={openShareholder}
                    onWriteCell={canWrite ? handleWriteShareholderCell : undefined}
                    emptyMessage="No shareholders match your search."
                    {...gridProps}
                  />
                )}
                {sheet === "ledger" && (
                  <SheetGrid
                    id="ledger"
                    rows={ledgerRows}
                    columns={lCols}
                    getRowId={(tx) => tx.id}
                    onOpenRow={(tx) => selectHolderById(tx.buyerId)}
                    emptyMessage="No ledger entries match your search."
                    {...gridProps}
                    canWrite={false}
                  />
                )}
                {sheet === "log" && (
                  <SheetGrid
                    id="log"
                    rows={logRows}
                    columns={logCols}
                    getRowId={(e) => e.id}
                    emptyMessage="No register events match your search."
                    {...gridProps}
                    canWrite={false}
                  />
                )}
                {sheet === "companies" && (
                  <SheetGrid
                    id="companies"
                    rows={companyRows}
                    columns={cCols}
                    getRowId={(h) => h.id}
                    onOpenRow={openShareholder}
                    emptyMessage="No registered companies match your search."
                    {...gridProps}
                    canWrite={false}
                  />
                )}
                {sheet === "matrix" && (
                  <SheetGrid
                    id="matrix"
                    rows={matrixRows}
                    columns={mCols}
                    getRowId={(h) => h.id}
                    onOpenRow={(row) => {
                      const found = liveCapTable.shareholders.find((h) => h.id === row.id);
                      if (found) openShareholder(found);
                    }}
                    emptyMessage="No registered companies match your search."
                    {...gridProps}
                    canWrite={false}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Sheet tabs + stats */}
          <div className="flex h-11 shrink-0 items-center gap-2 border-t border-black/[0.07] bg-[#fafafa] px-2">
            <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-none">
              {SHEETS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => switchSheet(s.id)}
                  className={cn("relative flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors", sheet === s.id ? "font-semibold text-neutral-900" : "text-neutral-500 hover:text-neutral-800")}
                >
                  {sheet === s.id && (
                    <motion.span
                      layoutId="sheet-tab"
                      className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.06)]"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                  <span className="relative">{sheetLabel(s.id)}</span>
                  <span className={cn("relative rounded-full px-1.5 text-[11px] tabular-nums", sheet === s.id ? "bg-[#0a84ff]/12 text-[#0a6bd6]" : "bg-black/[0.05] text-neutral-500")}>
                    {counts[s.id]}
                  </span>
                </button>
              ))}
            </div>
            <StatsBar stats={stats} />
          </div>
        </div>
      </div>

      {entireScreen && (
        <button
          onClick={toggleEntireScreen}
          title="Exit entire screen (Esc or F)"
          className="fixed right-3 bottom-14 z-50 inline-flex h-9 items-center gap-1.5 rounded-full border-2 border-black bg-white px-3.5 text-[12.5px] font-semibold text-black shadow-[0_4px_14px_rgba(0,0,0,0.18)] transition-all hover:bg-black hover:text-white active:scale-[0.97]"
        >
          <Shrink className="h-3.5 w-3.5" /> Exit entire screen
          <kbd className="rounded border border-current/30 px-1 font-sans text-[10px] font-medium opacity-70">Esc</kbd>
        </button>
      )}

      <AnimatePresence>
        {forumOpen && (
          <>
            <motion.div
              key="forum-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setForumOpen(false)}
              className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
            />
            <motion.aside
              key="forum-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="fixed top-0 right-0 bottom-0 z-[55] flex w-[min(620px,100vw)] flex-col border-l border-black/[0.08] bg-white shadow-2xl"
              onKeyDown={(e) => e.key === "Escape" && setForumOpen(false)}
            >
              <ForumBoard
                user={user}
                registerId={registerInfo.id}
                canWrite={canWrite}
                forum={forumFeed.forum}
                onForum={forumFeed.setForum}
                onNotice={notify}
                onClose={() => setForumOpen(false)}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ShareholderDrawer
        holder={holderDrawer}
        register={liveCapTable}
        registerId={registerInfo.id}
        userEmail={user.email}
        liveTransactions={liveTransactions}
        trade={TRADING_ENABLED ? tradeFeed.trade : undefined}
        onTrade={TRADING_ENABLED ? tradeFeed.setTrade : undefined}
        displayOnly={displayOnly}
        onSelectHolder={setHolderDrawer}
        onClose={closeHolderDrawer}
        onNotice={notify}
      />
      <RegistrarChatDrawer
        open={chatOpen}
        onOpen={() => setChatOpen(true)}
        onClose={() => setChatOpen(false)}
        register={liveCapTable}
        registerId={registerInfo.id}
        canWrite={canWrite}
        userEmail={user.email}
        onExecuteAction={handleExecuteChatAction}
        onRevertAction={handleRevertChatAction}
      />

      <AnimatePresence>
        {canWrite && writeModalOpen && (
          <>
            <motion.div
              key="write-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setWriteModalOpen(false)}
              className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
            />
            <motion.div
              key="write-modal"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="fixed top-1/2 left-1/2 z-[55] w-[min(480px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3.5">
                <div>
                  <h2 className="text-[15px] font-semibold text-neutral-900">Write shareholder entry</h2>
                  <p className="text-[12px] text-neutral-500">Authorized as {user.email}</p>
                </div>
                <button
                  onClick={() => setWriteModalOpen(false)}
                  className="grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-neutral-500 hover:bg-black/[0.1]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAddShareholder} className="mt-4 space-y-3 text-[13px]">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Name / Company *</span>
                    <input
                      required
                      value={newHolder.name}
                      onChange={(e) => setNewHolder({ ...newHolder, name: e.target.value })}
                      placeholder="e.g. SYNX AS"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">First name / Contact</span>
                    <input
                      value={newHolder.firstName}
                      onChange={(e) => setNewHolder({ ...newHolder, firstName: e.target.value })}
                      placeholder="Optional"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Number of shares *</span>
                    <input
                      required
                      type="number"
                      min={1}
                      value={newHolder.shares}
                      onChange={(e) => setNewHolder({ ...newHolder, shares: e.target.value })}
                      placeholder="100000"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 tabular-nums focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Org. nr / Investor ID</span>
                    <input
                      value={newHolder.investorId}
                      onChange={(e) => setNewHolder({ ...newHolder, investorId: e.target.value })}
                      placeholder="9-digit org nr or DOB"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 font-mono focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">E-mail</span>
                  <input
                    type="email"
                    value={newHolder.email}
                    onChange={(e) => setNewHolder({ ...newHolder, email: e.target.value })}
                    placeholder="investor@domain.no"
                    className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-lg border border-black/10 bg-black/[0.02] px-3 py-2">
                  <span>
                    <span className="block text-[11.5px] font-medium text-neutral-700">Activity</span>
                    <span className="block text-[11px] text-neutral-500">Yes means they can receive forum e-mails. No means they never get them.</span>
                  </span>
                  <select
                    value={newHolder.activity ? "yes" : "no"}
                    onChange={(e) => setNewHolder({ ...newHolder, activity: e.target.value === "yes" })}
                    className="h-8 rounded-lg border border-black/15 bg-white px-2 text-[12.5px] font-medium"
                  >
                    <option value="no">No</option>
                    <option value="yes">Yes</option>
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Address</span>
                    <input
                      value={newHolder.address}
                      onChange={(e) => setNewHolder({ ...newHolder, address: e.target.value })}
                      placeholder="Street address"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Postal code</span>
                    <input
                      value={newHolder.postalCode}
                      onChange={(e) => setNewHolder({ ...newHolder, postalCode: e.target.value })}
                      placeholder="0250"
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">City</span>
                    <input
                      value={newHolder.city}
                      onChange={(e) => setNewHolder({ ...newHolder, city: e.target.value })}
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-600">Country</span>
                    <input
                      value={newHolder.country}
                      onChange={(e) => setNewHolder({ ...newHolder, country: e.target.value })}
                      className="h-9 w-full rounded-lg border border-black/15 px-2.5 focus:border-[#0a84ff] focus:outline-none"
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setWriteModalOpen(false)}
                    className="h-9 rounded-xl border border-black/10 px-3.5 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-9 rounded-xl bg-[#0a84ff] px-4 text-[13px] font-medium text-white hover:bg-[#0070e0]"
                  >
                    Save to register
                  </button>
                </div>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="fixed bottom-16 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-neutral-900/90 px-4 py-2.5 text-[13px] text-white shadow-xl backdrop-blur"
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StatsBar({ stats }: { stats: Stats | null }) {
  if (!stats) return null;
  const f = (n: number) => (stats.kind ? formatKind(stats.kind, n) : fmt.dec(n));
  const items: [string, string][] =
    stats.numericCount > 0
      ? [
          ["Sum", f(stats.sum)],
          ["Avg", f(stats.avg)],
          ["Min", f(stats.min)],
          ["Max", f(stats.max)],
          ["Count", fmt.int(stats.count)],
        ]
      : [["Count", fmt.int(stats.count)]];
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1 overflow-hidden">
      {items.map(([k, v], i) => (
        <span key={k} className={cn("items-center gap-1.5 rounded-lg px-2 py-1 text-[12px]", i === 0 || k === "Count" ? "flex" : "hidden xl:flex", i === 0 && "bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.08)]")}>
          <span className="text-neutral-400">{k}</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={v}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="font-medium tabular-nums text-neutral-800"
            >
              {v}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </div>
  );
}

function Segmented<T extends string>({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
}) {
  return (
    <div className="flex h-9 items-center rounded-xl bg-black/[0.055] p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn("relative flex h-full items-center rounded-[9px] px-3 text-[13px] font-medium transition-colors", value === o.value ? "text-neutral-900" : "text-neutral-500 hover:text-neutral-700")}
        >
          {value === o.value && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 rounded-[9px] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.05)]"
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
            />
          )}
          <span className="relative whitespace-nowrap">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function Popover({ open, onClose, className, children }: { open: boolean; onClose: () => void; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.95, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: -4 }}
          transition={{ type: "spring", stiffness: 500, damping: 34 }}
          className={cn(
            "absolute top-11 z-50 origin-top rounded-xl border border-black/[0.08] bg-white/95 p-1 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.25)] backdrop-blur-xl",
            className
          )}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
