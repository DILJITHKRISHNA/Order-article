"use client";

import { useEffect, useState } from "react";

import {
  DEFAULT_SUMMARY_MODE,
  isSummaryMode,
  type SummaryMode,
} from "@/lib/summary-mode";

/** The zone's summary view. Re-read when `refreshKey` changes, so an admin's switch is picked up. */
export function useSummaryMode(refreshKey: string): SummaryMode {
  const [mode, setMode] = useState<SummaryMode>(DEFAULT_SUMMARY_MODE);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/settings", {
          credentials: "include",
          cache: "no-store",
        });
        const data = (await response.json()) as { summaryMode?: unknown };
        if (!cancelled && isSummaryMode(data.summaryMode)) setMode(data.summaryMode);
      } catch {
        // Keep the current view.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return mode;
}
