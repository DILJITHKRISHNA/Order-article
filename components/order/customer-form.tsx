"use client";

import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, BookUser, FolderOpen, History } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  customerSchema,
  type CustomerFormValues,
} from "@/schemas/customer-schema";
import { deleteDraft, findDraftsForShop, listDrafts, type OrderDraft } from "@/lib/drafts";
import { selectTotalPairs } from "@/lib/order-selectors";
import type { Zone } from "@/lib/zones";
import { dealerSchema } from "@/schemas/dealer-schema";
import { useOrderStore } from "@/store/order-store";
import type { Dealer } from "@/types/order";

const MAX_SUGGESTIONS = 6;

/** Suggestions are optional: any failure just means no suggestions. */
async function fetchDealers(): Promise<Dealer[] | null> {
  try {
    const response = await fetch("/api/dealers", { credentials: "include" });
    if (!response.ok) return null;
    return ((await response.json()) as { dealers: Dealer[] }).dealers;
  } catch {
    return null;
  }
}

function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function CustomerForm({
  zone,
  onNext,
  onResume,
  canLoad,
  onLoad,
}: {
  zone: Zone;
  onNext: () => void;
  /** Called after an earlier unsubmitted order was loaded into the form. */
  onResume: (hasItems: boolean) => void;
  /** Whether there is a previous saved order to restore. */
  canLoad: boolean;
  onLoad: () => void;
}) {
  const customer = useOrderStore((state) => state.customer);
  const setCustomer = useOrderStore((state) => state.setCustomer);
  const hydrateOrder = useOrderStore((state) => state.hydrateOrder);
  const catalog = useOrderStore((state) => state.catalog);

  const {
    register,
    trigger,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    values: customer,
    mode: "onBlur",
  });

  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSavingDealer, setIsSavingDealer] = useState(false);
  const [drafts] = useState<OrderDraft[]>(() => listDrafts(zone));

  useEffect(() => {
    let cancelled = false;
    void fetchDealers().then((list) => {
      if (!cancelled && list) setDealers(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = useMemo(() => {
    const query = customer.shopName.trim().toLowerCase();
    if (!query) return [];
    return dealers
      .filter(
        (dealer) =>
          dealer.customerName.toLowerCase().includes(query) ||
          dealer.shopName.toLowerCase().includes(query)
      )
      .slice(0, MAX_SUGGESTIONS);
  }, [dealers, customer.shopName]);

  const matchingDrafts = useMemo(
    () =>
      findDraftsForShop(drafts, customer.shopName, customer.orderNumber).slice(0, 3),
    [drafts, customer.shopName, customer.orderNumber]
  );

  const handleResumeDraft = (draft: OrderDraft) => {
    // Drop the half-typed order we are leaving (only if it has no items, so a
    // started order is never lost), then load the earlier one.
    if (useOrderStore.getState().rows.length === 0) {
      deleteDraft(zone, customer.orderNumber);
    }
    hydrateOrder(draft.customer, draft.rows);
    onResume(draft.rows.length > 0);
  };

  const applyDealer = (dealer: Dealer) => {
    // Saved blanks (e.g. from an uploaded sheet) never overwrite what was typed.
    setCustomer({
      shopName: dealer.shopName,
      location: dealer.location,
      phoneNumber: dealer.phoneNumber,
    });
    setShowSuggestions(false);
  };

  // Load fills in the saved dealer for the typed shop name. With no shop name
  // typed, it restores the last unsubmitted order instead.
  const handleLoadClick = async () => {
    const normalize = (value: string) =>
      value.trim().replace(/\s+/g, " ").toLowerCase();
    const query = normalize(customer.shopName);
    if (!query) {
      onLoad();
      return;
    }

    const list = (await fetchDealers()) ?? dealers;
    setDealers(list);
    const dealer = list.find((item) => normalize(item.shopName) === query);
    if (!dealer) {
      toast.error(`No saved dealer named "${customer.shopName.trim()}"`);
      return;
    }
    applyDealer(dealer);
    toast.success(`Loaded details for ${dealer.shopName}`);
  };

  const handleNext = async () => {
    // Shows the field errors and only continues when the details are valid.
    const isValid = await trigger();
    if (!isValid) {
      toast.error("Complete the customer details to continue");
      return;
    }
    onNext();
  };

  const handleSaveDealer = async () => {
    const parsed = dealerSchema.safeParse({
      customerName: customer.customerName,
      shopName: customer.shopName,
      executiveName: customer.executiveName,
      location: customer.location,
      phoneNumber: customer.phoneNumber,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Fill in the dealer details first");
      return;
    }

    setIsSavingDealer(true);
    try {
      const response = await fetch("/api/dealers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to save dealer");
        return;
      }
      toast.success(`${parsed.data.shopName} saved as a dealer`);
      const list = await fetchDealers();
      if (list) setDealers(list);
    } catch {
      toast.error("Unable to reach the server. Please try again.");
    } finally {
      setIsSavingDealer(false);
    }
  };

  const shopNameField = register("shopName", {
    onChange: (event) => {
      setCustomer({ shopName: event.target.value });
      setShowSuggestions(true);
    },
    // Delay so a click on a suggestion registers before the list closes.
    onBlur: () => setTimeout(() => setShowSuggestions(false), 150),
  });

  return (
    <div className="grid gap-5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      <div className="space-y-2">
        <Label htmlFor="orderNumber">Order Number</Label>
        <Input
          id="orderNumber"
          readOnly
          className="bg-muted/50 font-mono text-sm"
          {...register("orderNumber")}
        />
        {errors.orderNumber && (
          <p className="text-xs font-normal text-destructive">
            {errors.orderNumber.message}
          </p>
        )}
      </div>

      <div className="relative space-y-2">
        <Label htmlFor="shopName">Shop Name</Label>
        <Input
          id="shopName"
          placeholder="Enter shop name"
          autoComplete="off"
          {...shopNameField}
          onFocus={() => setShowSuggestions(true)}
        />
        {showSuggestions && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {suggestions.map((dealer) => (
              <li key={dealer.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  // mousedown fires before the input's blur, so the pick isn't lost.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    applyDealer(dealer);
                  }}
                  className="flex w-full flex-col rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent"
                >
                  <span className="font-medium">{dealer.shopName}</span>
                  <span className="text-xs text-muted-foreground">
                    {[dealer.customerName, dealer.location, dealer.phoneNumber]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {errors.shopName && (
          <p className="text-xs font-normal text-destructive">
            {errors.shopName.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="executiveName">Executive Name</Label>
        <Input
          id="executiveName"
          placeholder="Executive name"
          readOnly
          className="bg-muted/50"
          {...register("executiveName", {
            onChange: (event) =>
              setCustomer({ executiveName: event.target.value }),
          })}
        />
        {errors.executiveName && (
          <p className="text-xs font-normal text-destructive">
            {errors.executiveName.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="location">Location</Label>
        <Input
          id="location"
          placeholder="City or region (optional)"
          {...register("location", {
            onChange: (event) => setCustomer({ location: event.target.value }),
          })}
        />
        {errors.location && (
          <p className="text-xs font-normal text-destructive">
            {errors.location.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="phoneNumber">Phone Number</Label>
        <Input
          id="phoneNumber"
          type="tel"
          placeholder="+1 555 000 0000"
          {...register("phoneNumber", {
            onChange: (event) =>
              setCustomer({ phoneNumber: event.target.value }),
          })}
        />
        {errors.phoneNumber && (
          <p className="text-xs font-normal text-destructive">
            {errors.phoneNumber.message}
          </p>
        )}
      </div>

      {matchingDrafts.length > 0 ? (
        <div className="space-y-2 sm:col-span-2 lg:col-span-3">
          {matchingDrafts.map((draft) => (
            <div
              key={draft.customer.orderNumber}
              className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
            >
              <History className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{draft.customer.shopName}</span>{" "}
                has an unsubmitted order
                <span className="text-muted-foreground">
                  {" · "}
                  {selectTotalPairs(draft.rows, catalog)} pairs · saved{" "}
                  {timeAgo(draft.savedAt)}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleResumeDraft(draft)}
              >
                Resume
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 lg:col-span-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleLoadClick()}
          disabled={!canLoad && !customer.shopName.trim()}
        >
          <FolderOpen data-icon="inline-start" />
          Load
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleSaveDealer()}
          disabled={isSavingDealer}
        >
          <BookUser data-icon="inline-start" />
          {isSavingDealer ? "Saving..." : "Add Dealer"}
        </Button>
        <Button type="button" onClick={() => void handleNext()}>
          Next
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </div>
  );
}
