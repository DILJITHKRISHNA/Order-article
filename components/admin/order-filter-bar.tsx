"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EMPTY_ORDER_FILTERS,
  isFiltering,
  ORDER_SORTS,
  type OrderFilters,
  type OrderSort,
} from "@/lib/admin-order-filters";

interface OrderFilterBarProps {
  filters: OrderFilters;
  onChange: (filters: OrderFilters) => void;
}

export function OrderFilterBar({ filters, onChange }: OrderFilterBarProps) {
  const range = (
    label: string,
    minKey: "minQty" | "minPairs",
    maxKey: "maxQty" | "maxPairs"
  ) => (
    <div className="space-y-2">
      <Label htmlFor={`filter-${minKey}`}>{label}</Label>
      <div className="flex items-center gap-2">
        {[minKey, maxKey].map((key) => (
          <Input
            key={key}
            id={`filter-${key}`}
            type="number"
            inputMode="numeric"
            min={1}
            value={filters[key]}
            placeholder={key === minKey ? "Min" : "Max"}
            aria-label={`${label} ${key === minKey ? "minimum" : "maximum"}`}
            onChange={(event) => onChange({ ...filters, [key]: event.target.value })}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
      <div className="space-y-2">
        <Label htmlFor="filter-customer">Customer Name</Label>
        <Input
          id="filter-customer"
          value={filters.customer}
          placeholder="Search customer or shop"
          onChange={(event) => onChange({ ...filters, customer: event.target.value })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="filter-location">Location</Label>
        <Input
          id="filter-location"
          value={filters.location}
          placeholder="Search location"
          onChange={(event) => onChange({ ...filters, location: event.target.value })}
        />
      </div>
      {range("Pairs per order", "minPairs", "maxPairs")}
      {range("Qty per line", "minQty", "maxQty")}
      <div className="space-y-2">
        <Label htmlFor="filter-sort">Sort by</Label>
        <select
          id="filter-sort"
          value={filters.sort}
          onChange={(event) =>
            onChange({ ...filters, sort: event.target.value as OrderSort })
          }
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        >
          {ORDER_SORTS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={!isFiltering(filters)}
        onClick={() => onChange(EMPTY_ORDER_FILTERS)}
      >
        Clear
      </Button>
    </div>
  );
}
