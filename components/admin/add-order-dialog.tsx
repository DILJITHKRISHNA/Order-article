"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ArticleCombobox } from "@/components/order/article-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getArticleGroup } from "@/lib/articles-loader";
import { generateOrderNumber } from "@/lib/order-number";
import { getSplitSizesForRange } from "@/lib/order-selectors";
import { submitOrderSchema } from "@/schemas/submit-order-schema";
import type { ArticleGroup } from "@/types/article";
import type { OrderLineItem } from "@/types/order";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30";

const EMPTY_CUSTOMER = {
  executiveName: "",
  shopName: "",
  location: "",
  phoneNumber: "",
};

const CUSTOMER_FIELDS = [
  { key: "executiveName", label: "Executive Name" },
  { key: "shopName", label: "Shop Name" },
  { key: "location", label: "Location (optional)" },
  { key: "phoneNumber", label: "Phone Number" },
] as const;

const unique = (values: string[]) =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

/** Mounted only while open, so every opening starts with a blank order. */
export function AddOrderDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => void;
}) {
  const [catalog, setCatalog] = useState<ArticleGroup[]>([]);
  const [customer, setCustomer] = useState(EMPTY_CUSTOMER);
  const [items, setItems] = useState<OrderLineItem[]>([]);
  const [article, setArticle] = useState<string | null>(null);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState("1");
  const [orderNumber] = useState(generateOrderNumber);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/admin/articles/catalog", {
          credentials: "include",
          cache: "no-store",
        });
        const data = (await response.json()) as {
          articles?: ArticleGroup[];
          error?: string;
        };
        if (cancelled) return;
        if (data.articles) setCatalog(data.articles);
        else toast.error(data.error ?? "Failed to load articles");
      } catch {
        if (!cancelled) toast.error("Failed to load articles");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const group = article ? getArticleGroup(catalog, article) : undefined;
  const colors = unique(group?.splitVariants.map((v) => v.color) ?? []);
  const ofColor = (variants: ArticleGroup["splitVariants"]) =>
    unique(variants.filter((v) => v.color === color).map((v) => v.size));
  const ranges = ofColor(group?.sizeVariants ?? []);
  const sizes = ofColor(group?.splitVariants ?? []);

  const addItems = () => {
    const count = Number(qty);
    if (!article || !color || !size || !Number.isInteger(count) || count < 1) {
      toast.error("Choose an article, color, size and quantity");
      return;
    }
    // A range (e.g. 6X10) adds each of its sizes with the same quantity.
    const chosen = ranges.includes(size)
      ? getSplitSizesForRange(article, color, size, catalog)
      : [size];
    if (chosen.length === 0) {
      toast.error("No sizes found in that range");
      return;
    }

    setItems((current) => {
      const bySku = new Map(current.map((item) => [item.sku, item]));
      for (const value of chosen) {
        const sku = `${article}-${color}-${value}`;
        bySku.set(sku, {
          article,
          color,
          size: value,
          sku,
          qty: (bySku.get(sku)?.qty ?? 0) + count,
        });
      }
      return [...bySku.values()];
    });
    setSize("");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = submitOrderSchema.safeParse({
      customer: { ...customer, orderNumber, customerName: "" },
      items,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the order details");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to add the order");
        return;
      }
      toast.success(`Order ${orderNumber} added`);
      onAdded();
      onClose();
    } catch {
      toast.error("Unable to reach the server. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add Order</DialogTitle>
          <DialogDescription>Order number {orderNumber}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {CUSTOMER_FIELDS.map(({ key, label }) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={`add-${key}`}>{label}</Label>
                <Input
                  id={`add-${key}`}
                  value={customer[key]}
                  inputMode={key === "phoneNumber" ? "tel" : undefined}
                  onChange={(event) =>
                    setCustomer({ ...customer, [key]: event.target.value })
                  }
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t pt-4">
            <Label>Article</Label>
            <ArticleCombobox
              catalog={catalog}
              value={article}
              disabled={catalog.length === 0}
              onSelect={(next) => {
                setArticle(next);
                setColor("");
                setSize("");
              }}
            />
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_6rem_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="add-color">Color</Label>
                <select
                  id="add-color"
                  className={SELECT_CLASS}
                  value={color}
                  disabled={!article}
                  onChange={(event) => {
                    setColor(event.target.value);
                    setSize("");
                  }}
                >
                  <option value="">Select</option>
                  {colors.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-size">Size</Label>
                <select
                  id="add-size"
                  className={SELECT_CLASS}
                  value={size}
                  disabled={!color}
                  onChange={(event) => setSize(event.target.value)}
                >
                  <option value="">Select</option>
                  <optgroup label="Size range">
                    {ranges.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Single size">
                    {sizes.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-qty">Qty</Label>
                <Input
                  id="add-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={qty}
                  onChange={(event) => setQty(event.target.value)}
                />
              </div>
              <Button type="button" variant="outline" onClick={addItems}>
                <Plus data-icon="inline-start" />
                Add item
              </Button>
            </div>

            {items.length > 0 ? (
              <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
                {items.map((item) => (
                  <li key={item.sku} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="flex-1">
                      {item.article} · {item.color} · size {item.size} × {item.qty}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${item.sku}`}
                      onClick={() =>
                        setItems(items.filter((other) => other.sku !== item.sku))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={isSaving}>
            {isSaving ? "Saving..." : "Save Order"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
