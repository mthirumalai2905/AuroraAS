"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ForumMessage, ForumSnapshot } from "@/lib/data/forum";

const POLL_MS = 5000;

/**
 * Polls one register's forum and tracks what this user has already seen.
 * "Seen" is stored per register + user in localStorage as the timestamp of the newest message read.
 */
export function useForumFeed(registerId: string, userEmail: string, enabled = true) {
  const [forum, setForum] = useState<ForumSnapshot>({ messages: [], offers: [] });
  const [loaded, setLoaded] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const storageKey = `aurora-forum-seen:${registerId}:${userEmail.trim().toLowerCase()}`;
  const me = userEmail.trim().toLowerCase();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const pull = () => {
      fetch(`/api/forum?register=${encodeURIComponent(registerId)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.forum) return;
          setForum(data.forum);
          setLoaded(true);
        })
        .catch(() => {
          /* keep last snapshot */
        });
    };
    pull();
    const t = window.setInterval(pull, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [registerId, enabled]);

  // First visit on this register: everything already on the board counts as seen.
  useEffect(() => {
    if (!loaded || seenAt !== null) return;
    const stored = window.localStorage.getItem(storageKey);
    if (stored !== null) {
      setSeenAt(stored);
      return;
    }
    const latest = forum.messages.at(-1)?.at ?? "";
    window.localStorage.setItem(storageKey, latest);
    setSeenAt(latest);
  }, [forum.messages, loaded, seenAt, storageKey]);

  /** Everyone else's posts and system updates, newest first. */
  const notifications = useMemo<ForumMessage[]>(
    () =>
      forum.messages
        .filter((m) => m.kind !== "offer" && m.authorEmail.trim().toLowerCase() !== me)
        .reverse(),
    [forum.messages, me]
  );

  const unreadCount = useMemo(
    () => (seenAt === null ? 0 : notifications.filter((m) => m.at > seenAt).length),
    [notifications, seenAt]
  );

  const markSeen = useCallback(() => {
    const latest = forum.messages.at(-1)?.at;
    if (!latest || (seenAt !== null && latest <= seenAt)) return;
    window.localStorage.setItem(storageKey, latest);
    setSeenAt(latest);
  }, [forum.messages, seenAt, storageKey]);

  return { forum, setForum, notifications, unreadCount, seenAt, markSeen };
}
