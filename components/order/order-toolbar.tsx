"use client";

import { useState } from "react";
import { Download, FolderOpen, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";

import { ArticleCombobox } from "@/components/order/article-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { exportOrderToPdf } from "@/lib/export-order";
import { submitOrderToAdmin } from "@/lib/submit-order";
import { selectOrderLineItems } from "@/lib/order-selectors";
import { deleteDraft } from "@/lib/drafts";
import { saveSubmittedOrderToStorage } from "@/lib/storage";
import type { Zone } from "@/lib/zones";
import { customerSchema } from "@/schemas/customer-schema";
import { useOrderStore } from "@/store/order-store";
import type { ArticleGroup } from "@/types/article";
import type { CustomerDetails, OrderLineItem } from "@/types/order";

interface OrderToolbarProps {
  catalog: ArticleGroup[];
  zone: Zone;
  /** Whether there is a previous saved order to restore. */
  canLoad: boolean;
  onLoad: () => void;
  /** Called once a submitted order is dealt with, or a new order is started. */
  onOrderReset?: () => void;
}

export function OrderToolbar({
  catalog,
  zone,
  canLoad,
  onLoad,
  onOrderReset,
}: OrderToolbarProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Kept after submitting, because the order itself is cleared by then.
  const [submitted, setSubmitted] = useState<{
    customer: CustomerDetails;
    items: OrderLineItem[];
  } | null>(null);

  const customer = useOrderStore((state) => state.customer);
  const rows = useOrderStore((state) => state.rows);
  const selectedArticleNumber = useOrderStore(
    (state) => state.selectedArticleNumber
  );
  const selectArticle = useOrderStore((state) => state.selectArticle);
  const resetOrder = useOrderStore((state) => state.resetOrder);

  const handleArticleSelect = (articleNumber: string) => {
    const selected = selectArticle(articleNumber);
    if (!selected) {
      toast.error("Unable to select article");
    }
  };

  const handleSubmitOrder = async () => {
    const validation = customerSchema.safeParse(customer);
    if (!validation.success) {
      toast.error("Complete customer details before submitting");
      return;
    }

    const items = selectOrderLineItems(rows, catalog);
    if (items.length === 0) {
      toast.error("Add items with quantity before submitting");
      return;
    }

    const submittedAt = new Date().toISOString();

    setIsSubmitting(true);
    try {
      await submitOrderToAdmin(customer, items);
      deleteDraft(zone, customer.orderNumber);
      resetOrder();
      toast.success("Order submitted successfully");
      // Leaving this step is left until the export popup closes.
      setSubmitted({ customer, items });
    } catch (error) {
      saveSubmittedOrderToStorage({
        customer,
        items,
        submittedAt,
      });
      toast.error(
        error instanceof Error
          ? `${error.message} A local backup was saved on this device.`
          : "Failed to submit order. A local backup was saved on this device."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExport = async () => {
    const validation = customerSchema.safeParse(customer);
    if (!validation.success) {
      toast.error("Complete customer details before exporting");
      return;
    }

    const items = selectOrderLineItems(rows, catalog);
    if (items.length === 0) {
      toast.error("Add items with quantity before exporting");
      return;
    }

    setIsExporting(true);
    try {
      await exportOrderToPdf(customer, items);
      toast.success("Order exported to PDF");
    } catch {
      toast.error("Failed to export order");
    } finally {
      setIsExporting(false);
    }
  };

  const closeExportPrompt = () => {
    setSubmitted(null);
    onOrderReset?.();
  };

  const handleExportSubmitted = async () => {
    if (!submitted) return;

    setIsExporting(true);
    try {
      await exportOrderToPdf(submitted.customer, submitted.items);
      toast.success("Order exported to PDF");
      closeExportPrompt();
    } catch {
      // The popup stays open so the export can be tried again.
      toast.error("Failed to export order");
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    deleteDraft(zone, customer.orderNumber);
    resetOrder();
    toast.success("New order started");
    onOrderReset?.();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex w-full flex-col gap-3">
        <span className="text-base font-bold">Select Article</span>
        <ArticleCombobox
          catalog={catalog}
          value={selectedArticleNumber}
          onSelect={handleArticleSelect}
          placeholder="Search article number..."
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onLoad}
          disabled={!canLoad}
        >
          <FolderOpen data-icon="inline-start" />
          Load
        </Button>
        <Button
          type="button"
          onClick={() => void handleSubmitOrder()}
          disabled={isSubmitting}
        >
          <Send data-icon="inline-start" />
          {isSubmitting ? "Submitting..." : "Order Completed"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleExport()}
          disabled={isExporting}
        >
          <Download data-icon="inline-start" />
          {isExporting ? "Exporting..." : "Export PDF"}
        </Button>
        <Button type="button" variant="secondary" onClick={handleReset}>
          <RotateCcw data-icon="inline-start" />
          New Order
        </Button>
      </div>

      <Dialog
        open={submitted !== null}
        onOpenChange={(open) => !open && closeExportPrompt()}
        // A stray tap outside must not lose the chance to export.
        disablePointerDismissal
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Order completed</DialogTitle>
            <DialogDescription>
              Order {submitted?.customer.orderNumber}
              {submitted?.customer.shopName
                ? ` for ${submitted.customer.shopName}`
                : ""}{" "}
              was submitted. Export the article details as a PDF?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeExportPrompt}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportSubmitted()}
            >
              <Download data-icon="inline-start" />
              {isExporting ? "Exporting..." : "Export"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
