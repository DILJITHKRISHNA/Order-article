"use client";

import { useEffect, useState } from "react";
import { ListOrdered } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isSummaryMode, SUMMARY_MODES, type SummaryMode } from "@/lib/summary-mode";
import { getZoneLabel, type Zone } from "@/lib/zones";

/** Lets the admin choose how users in this zone see their order summary. */
export function SummaryViewCard({ zone }: { zone: Zone }) {
  const [mode, setMode] = useState<SummaryMode | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/admin/settings", {
          credentials: "include",
          cache: "no-store",
        });
        const data = (await response.json()) as { summaryMode?: unknown };
        if (!cancelled && isSummaryMode(data.summaryMode)) setMode(data.summaryMode);
      } catch {
        // Both options stay unselected until one is saved.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [zone]);

  const save = async (next: SummaryMode) => {
    if (next === mode) return;
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ summaryMode: next }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to save the setting");
        return;
      }
      setMode(next);
      toast.success("Order summary view updated");
    } catch {
      toast.error("Unable to reach the server. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ListOrdered className="size-4" />
          Order Summary View – {getZoneLabel(zone)}
        </CardTitle>
        <CardDescription>
          {SUMMARY_MODES.find((item) => item.id === mode)?.description ??
            "Choose how selected sizes are listed for users in this zone."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="group"
          aria-label="Order summary view"
          className="inline-flex gap-1 rounded-lg border bg-muted/50 p-1"
        >
          {SUMMARY_MODES.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant={mode === item.id ? "default" : "ghost"}
              aria-pressed={mode === item.id}
              disabled={isSaving}
              onClick={() => void save(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
