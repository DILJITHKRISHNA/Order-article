"use client";

import { useEffect, useState } from "react";
import { Download, Eye, EyeOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DeleteAllOrdersDialog({
  lineItems,
  onClose,
  onDeleted,
  onDownload,
}: {
  lineItems: number;
  onClose: () => void;
  onDeleted: () => void;
  onDownload: () => void;
}) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // The last password the server judged, so an older answer never applies.
  const [checked, setChecked] = useState({ password: "", valid: false });
  const isChecked = password !== "" && checked.password === password;
  const isVerified = isChecked && checked.valid;

  useEffect(() => {
    if (!password) return;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/orders/all", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        if (!response.ok) throw new Error();
        const { valid } = (await response.json()) as { valid: boolean };
        setChecked({ password, valid });
      } catch {
        toast.error("Could not check the password");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [password]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch("/api/admin/orders/all", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "Failed to delete orders");
      }
      toast.success("All submitted orders deleted");
      onDeleted();
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete orders"
      );
      setIsDeleting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isDeleting && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete all submitted orders?</DialogTitle>
          <DialogDescription>
            This permanently deletes every submitted order ({lineItems}{" "}
            {lineItems === 1 ? "line item" : "line items"}), including those
            hidden by filters. It cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <Button type="button" variant="outline" onClick={onDownload}>
          <Download data-icon="inline-start" />
          Download Excel first
        </Button>
        <div className="space-y-2">
          <Label htmlFor="delete-all-password">Admin password</Label>
          <div className="relative">
            <Input
              id="delete-all-password"
              type={showPassword ? "text" : "password"}
              // Stops the browser filling it in, which would skip the check.
              autoComplete="new-password"
              value={password}
              disabled={isDeleting}
              onChange={(event) => setPassword(event.target.value)}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
            </button>
          </div>
          <p
            className={`min-h-5 text-xs ${isVerified ? "text-muted-foreground" : "text-destructive"}`}
            aria-live="polite"
          >
            {isChecked
              ? checked.valid
                ? "Password correct"
                : "Incorrect password"
              : ""}
          </p>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isDeleting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!isVerified || isDeleting}
            onClick={() => void handleDelete()}
          >
            <Trash2 data-icon="inline-start" />
            {isDeleting ? "Deleting..." : "Confirm delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
