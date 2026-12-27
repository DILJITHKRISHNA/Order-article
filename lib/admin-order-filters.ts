import type { AdminOrderRow } from "@/types/order";

export const ORDER_SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "customer", label: "Customer name (A–Z)" },
  { id: "pairs", label: "Pairs per order (high to low)" },
  { id: "qty", label: "Qty per line (high to low)" },
] as const;

export type OrderSort = (typeof ORDER_SORTS)[number]["id"];

/** Raw form values; a blank string means "not filtered". */
export interface OrderFilters {
  customer: string;
  location: string;
  minQty: string;
  maxQty: string;
  minPairs: string;
  maxPairs: string;
  sort: OrderSort;
}

export const EMPTY_ORDER_FILTERS: OrderFilters = {
  customer: "",
  location: "",
  minQty: "",
  maxQty: "",
  minPairs: "",
  maxPairs: "",
  sort: "newest",
};

const FIELDS = [
  "customer",
  "location",
  "minQty",
  "maxQty",
  "minPairs",
  "maxPairs",
] as const;

export function isFiltering(filters: OrderFilters): boolean {
  return (
    filters.sort !== "newest" || FIELDS.some((key) => filters[key].trim() !== "")
  );
}

export function filtersToParams(filters: OrderFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FIELDS) {
    const value = filters[key].trim();
    if (value) params.set(key, value);
  }
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  return params;
}

export function filtersFromParams(params: URLSearchParams): OrderFilters {
  const filters = { ...EMPTY_ORDER_FILTERS };
  for (const key of FIELDS) filters[key] = params.get(key) ?? "";
  const sort = ORDER_SORTS.find((item) => item.id === params.get("sort"));
  if (sort) filters.sort = sort.id;
  return filters;
}

/** Total pairs in each order (the sum of all its line quantities). */
export function withOrderPairs(rows: AdminOrderRow[]): AdminOrderRow[] {
  const keyOf = (row: AdminOrderRow) => `${row.orderNumber}-${row.submittedAt}`;
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(keyOf(row), (totals.get(keyOf(row)) ?? 0) + row.qty);
  }
  return rows.map((row) => ({ ...row, orderPairs: totals.get(keyOf(row)) }));
}

/** `rows` must already carry orderPairs and be ordered newest first. */
export function applyOrderFilters(
  rows: AdminOrderRow[],
  filters: OrderFilters
): AdminOrderRow[] {
  const inRange = (value: number, min: string, max: string) =>
    (min.trim() === "" || value >= Number(min)) &&
    (max.trim() === "" || value <= Number(max));
  const query = filters.customer.trim().toLowerCase();
  const place = filters.location.trim().toLowerCase();
  const name = (row: AdminOrderRow) => row.shopName || row.customerName;

  const matches = rows.filter(
    (row) =>
      (!query ||
        row.shopName.toLowerCase().includes(query) ||
        row.customerName.toLowerCase().includes(query)) &&
      (!place || row.location.toLowerCase().includes(place)) &&
      inRange(row.qty, filters.minQty, filters.maxQty) &&
      inRange(row.orderPairs ?? 0, filters.minPairs, filters.maxPairs)
  );

  if (filters.sort === "customer") {
    matches.sort((a, b) => name(a).localeCompare(name(b)));
  } else if (filters.sort === "pairs") {
    matches.sort(
      (a, b) =>
        (b.orderPairs ?? 0) - (a.orderPairs ?? 0) ||
        a.orderNumber.localeCompare(b.orderNumber)
    );
  } else if (filters.sort === "qty") {
    matches.sort((a, b) => b.qty - a.qty);
  }

  return matches;
}
