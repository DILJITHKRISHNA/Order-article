"use client";

import { useEffect, useRef, useState } from "react";
import { Upload, Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getZoneLabel, type Zone } from "@/lib/zones";

export function DealerSheetCard({ zone }: { zone: Zone }) {
  const [count, setCount] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/admin/dealers", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as { count: number };
        if (!response.ok) throw new Error("Failed");
        if (!cancelled) setCount(data.count);
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load dealer info");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpload = async (selected: File | undefined) => {
    if (!selected) return;
    setIsBusy(true);

    try {
      const form = new FormData();
      form.append("file", selected);
      const response = await fetch("/api/admin/dealers", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const data = (await response.json()) as {
        error?: string;
        imported: number;
        skipped: number;
        count: number;
      };

      if (!response.ok) throw new Error(data.error ?? "Upload failed");

      setCount(data.count);
      toast.success(
        `${data.imported} dealers uploaded` +
          (data.skipped ? `, ${data.skipped} rows without a shop name skipped` : "")
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setIsBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-5" />
          Dealer List – {getZoneLabel(zone)}
        </CardTitle>
        <CardDescription>
          Upload an Excel file with the columns &quot;Shop Name&quot;,
          &quot;Location&quot; and &quot;Phone Number&quot;. Users in this zone
          see these as suggestions while typing a shop name. New rows are added
          and matching ones updated.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(event) => void handleUpload(event.target.files?.[0])}
        />
        <Button
          type="button"
          disabled={isBusy}
          onClick={() => inputRef.current?.click()}
        >
          <Upload data-icon="inline-start" />
          {isBusy ? "Uploading..." : "Upload Dealer Excel"}
        </Button>
        {count !== null ? (
          <Badge variant="outline">{count} saved dealers</Badge>
        ) : null}
      </CardContent>
    </Card>
  );
}
