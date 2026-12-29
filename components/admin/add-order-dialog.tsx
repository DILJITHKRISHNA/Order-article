"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
import type { OrderLineItem, SubmittedOrderRecord } from "@/types/order";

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

/**
 * Adds an order, or edits `order` when one is given. Mounted only while open,
 * so every opening starts from a fresh copy.
 */
export function AddOrderDialog({
  order,
  onClose,
  onSaved,
}: {
  order?: SubmittedOrderRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [catalog, setCatalog] = useState<ArticleGroup[]>([]);
  const [customer, setCustomer] = useState({
    ...EMPTY_CUSTOMER,
    customerName: "",
    ...order?.customer,
  });
  const [items, setItems] = useState<OrderLineItem[]>(order?.items ?? []);
  // The item loaded into the pickers for changing, if any.
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [article, setArticle] = useState<string | null>(null);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState("1");
  const [orderNumber] = useState(
    () => order?.customer.orderNumber ?? generateOrderNumber()
  );
  // Older orders may carry a customer name, so editing keeps a field for it.
  const fields = order
    ? [{ key: "customerName", label: "Customer Name (optional)" } as const, ...CUSTOMER_FIELDS]
    : CUSTOMER_FIELDS;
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
      const bySku = new Map(
        current
          .filter((item) => item.sku !== editingSku)
          .map((item) => [item.sku, item])
      );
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
    setEditingSku(null);
  };

  const editItem = (item: OrderLineItem) => {
    setEditingSku(item.sku);
    setArticle(item.article);
    setColor(item.color);
    setSize(item.size);
    setQty(String(item.qty));
  };

  const setItemQty = (sku: string, value: number) =>
    setItems((current) =>
      current.map((item) => (item.sku === sku ? { ...item, qty: value } : item))
    );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (items.some((item) => !Number.isInteger(item.qty) || item.qty < 1)) {
      toast.error("Every item needs a quantity of at least 1");
      return;
    }
    const parsed = submitOrderSchema.safeParse({
      customer: { ...customer, orderNumber },
      items,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the order details");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch(
        order ? "/api/admin/orders/order" : "/api/admin/orders",
        {
          method: order ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(
            order
              ? { ...parsed.data, submittedAt: order.submittedAt }
              : parsed.data
          ),
        }
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to save the order");
        return;
      }
      toast.success(`Order ${orderNumber} ${order ? "updated" : "added"}`);
      onSaved();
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
          <DialogTitle>{order ? "Edit Order" : "Add Order"}</DialogTitle>
          <DialogDescription>Order number {orderNumber}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map(({ key, label }) => (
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
                {editingSku ? "Update item" : "Add item"}
              </Button>
            </div>

            {items.length > 0 ? (
              <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
                {items.map((item) => (
                  <li key={item.sku} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="flex-1">
                      {item.article} · {item.color} · size {item.size}
                    </span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      aria-label={`Quantity for ${item.sku}`}
                      className="h-8 w-20"
                      value={item.qty || ""}
                      onChange={(event) =>
                        setItemQty(item.sku, Number(event.target.value))
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Change ${item.sku}`}
                      onClick={() => editItem(item)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${item.sku}`}
                      onClick={() => {
                        setItems(items.filter((other) => other.sku !== item.sku));
                        if (editingSku === item.sku) setEditingSku(null);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={isSaving}>
            {isSaving ? "Saving..." : order ? "Update Order" : "Save Order"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
