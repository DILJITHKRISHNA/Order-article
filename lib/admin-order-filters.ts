import type { AdminOrderRow } from "@/types/order";

export const ORDER_SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "customer", label: "Customer name (A–Z)" },
  { id: "pairs", label: "Pairs per order (high to low)" },
  { id: "qty", label: "Qty per line (high to low)" },
] as const;

export type OrderSort = (typeof ORDER_SORTS)[number]["id"];

/** Table columns that have an Excel-style tick list. */
export const ORDER_COLUMNS = [
  { key: "orderNumber", label: "Order #" },
  { key: "executiveName", label: "Executive Name" },
  { key: "customerName", label: "Customer" },
  { key: "shopName", label: "Shop" },
  { key: "location", label: "Location" },
  { key: "phoneNumber", label: "Phone" },
  { key: "article", label: "Article" },
  { key: "color", label: "Color" },
  { key: "size", label: "Size" },
  { key: "qty", label: "Qty" },
  { key: "orderPairs", label: "Order Pairs" },
  { key: "submittedAt", label: "Submitted" },
] as const;

export type OrderColumn = (typeof ORDER_COLUMNS)[number]["key"];

export function isOrderColumn(value: unknown): value is OrderColumn {
  return ORDER_COLUMNS.some((column) => column.key === value);
}

/**
 * One column's ticks: the values to keep, or to hide when `exclude` is set.
 * Whichever list is shorter is stored, which keeps the request URL small.
 */
export interface ColumnFilter {
  values: string[];
  exclude: boolean;
}

export type ColumnFilters = Partial<Record<OrderColumn, ColumnFilter>>;

/** Raw form values; a blank string means "not filtered". */
export interface OrderFilters {
  customer: string;
  location: string;
  minQty: string;
  maxQty: string;
  minPairs: string;
  maxPairs: string;
  sort: OrderSort;
  columns: ColumnFilters;
  /** The viewer's time zone, so "Submitted" dates match what they see. */
  timeZone: string;
}

export const EMPTY_ORDER_FILTERS: OrderFilters = {
  customer: "",
  location: "",
  minQty: "",
  maxQty: "",
  minPairs: "",
  maxPairs: "",
  sort: "newest",
  columns: {},
  timeZone: "UTC",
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
    filters.sort !== "newest" ||
    Object.keys(filters.columns).length > 0 ||
    FIELDS.some((key) => filters[key].trim() !== "")
  );
}

export function filtersToParams(filters: OrderFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FIELDS) {
    const value = filters[key].trim();
    if (value) params.set(key, value);
  }
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (Object.keys(filters.columns).length > 0) {
    params.set("columns", JSON.stringify(filters.columns));
  }
  params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
  return params;
}

export function filtersFromParams(params: URLSearchParams): OrderFilters {
  const filters = { ...EMPTY_ORDER_FILTERS };
  for (const key of FIELDS) filters[key] = params.get(key) ?? "";
  const sort = ORDER_SORTS.find((item) => item.id === params.get("sort"));
  if (sort) filters.sort = sort.id;
  filters.columns = parseColumns(params.get("columns"));
  filters.timeZone = params.get("tz") || "UTC";
  return filters;
}

function parseColumns(raw: string | null): ColumnFilters {
  const columns: ColumnFilters = {};
  if (!raw) return columns;
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<ColumnFilter>>;
    for (const [key, filter] of Object.entries(parsed ?? {})) {
      if (isOrderColumn(key) && Array.isArray(filter?.values)) {
        columns[key] = {
          values: filter.values.map(String),
          exclude: Boolean(filter.exclude),
        };
      }
    }
  } catch {
    // A malformed value filters nothing.
  }
  return columns;
}

/** Makes the text a column is ticked by; "Submitted" goes by day (YYYY-MM-DD). */
function columnReader(timeZone: string) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
  let day: Intl.DateTimeFormat;
  try {
    day = new Intl.DateTimeFormat("en-CA", { ...options, timeZone });
  } catch {
    day = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" });
  }

  return (row: AdminOrderRow, column: OrderColumn) =>
    column === "submittedAt"
      ? day.format(new Date(row.submittedAt))
      : String(row[column] ?? "");
}

/** The distinct values of one column, in natural order. */
export function columnValues(
  rows: AdminOrderRow[],
  column: OrderColumn,
  timeZone: string
): string[] {
  const read = columnReader(timeZone);
  return [...new Set(rows.map((row) => read(row, column)))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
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

  const read = columnReader(filters.timeZone);
  const columns = Object.entries(filters.columns).map(
    ([key, filter]) =>
      [key as OrderColumn, new Set(filter.values), filter.exclude] as const
  );

  const matches = rows.filter(
    (row) =>
      columns.every(
        ([key, values, exclude]) => values.has(read(row, key)) !== exclude
      ) &&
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
