"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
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

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch("/api/admin/orders/all", {
        method: "DELETE",
        credentials: "include",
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
            disabled={isDeleting}
            onClick={() => void handleDelete()}
          >
            <Trash2 data-icon="inline-start" />
            {isDeleting ? "Deleting..." : "Delete all"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
