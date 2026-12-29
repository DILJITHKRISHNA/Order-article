"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ListFilter } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  filtersToParams,
  type OrderColumn,
  type OrderFilters,
} from "@/lib/admin-order-filters";

interface ColumnFilterProps {
  column: OrderColumn;
  label: string;
  filters: OrderFilters;
  onChange: (filters: OrderFilters) => void;
}

/** A column heading that opens an Excel-style list of values to tick. */
export function ColumnFilter(props: ColumnFilterProps) {
  const [open, setOpen] = useState(false);
  const active = Boolean(props.filters.columns[props.column]);
  const Icon = active ? ListFilter : ChevronDown;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Filter ${props.label}${active ? " (filtered)" : ""}`}
        className="inline-flex items-center gap-1 rounded-md py-1 font-medium hover:text-primary"
      >
        {props.label}
        <Icon
          className={`size-3.5 ${active ? "text-primary" : "text-muted-foreground"}`}
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        {/* Mounted on each opening, so the values are always current. */}
        <ValueList {...props} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

const CHECKBOX = "size-4 shrink-0 accent-primary";

function displayValue(column: OrderColumn, value: string) {
  if (value === "") return "(Blanks)";
  if (column !== "submittedAt") return value;
  return new Date(`${value}T00:00:00`).toLocaleDateString();
}

function ValueList({
  column,
  label,
  filters,
  onChange,
  onDone,
}: ColumnFilterProps & { onDone: () => void }) {
  const [values, setValues] = useState<string[] | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = filtersToParams(filters);
        params.set("values", column);
        const response = await fetch(`/api/admin/orders?${params}`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { values: string[] };
        if (cancelled) return;

        const current = filters.columns[column];
        const listed = new Set(current?.values);
        setValues(data.values);
        setTicked(
          new Set(
            current
              ? data.values.filter((value) => listed.has(value) !== current.exclude)
              : data.values
          )
        );
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [column, filters]);

  if (failed) return <p className="text-destructive">Could not load values.</p>;
  if (!values) return <p className="text-muted-foreground">Loading...</p>;

  const query = search.trim().toLowerCase();
  const shown = values.filter((value) =>
    displayValue(column, value).toLowerCase().includes(query)
  );
  const tickedShown = shown.filter((value) => ticked.has(value));
  const allTicked = shown.length > 0 && tickedShown.length === shown.length;

  const setMany = (list: string[], on: boolean) =>
    setTicked((current) => {
      const next = new Set(current);
      for (const value of list) {
        if (on) next.add(value);
        else next.delete(value);
      }
      return next;
    });

  const apply = (keep: string[] | null) => {
    const columns = { ...filters.columns };
    const hide = keep ? values.filter((value) => !keep.includes(value)) : [];
    if (!keep || hide.length === 0) delete columns[column];
    else {
      columns[column] =
        hide.length <= keep.length
          ? { values: hide, exclude: true }
          : { values: keep, exclude: false };
    }
    onChange({ ...filters, columns });
    onDone();
  };

  return (
    <form
      className="flex flex-col gap-2 font-normal"
      onSubmit={(event) => {
        event.preventDefault();
        // As in Excel, a search narrows the filter to the ticked matches.
        if (tickedShown.length > 0) apply(query ? tickedShown : [...ticked]);
      }}
    >
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search"
        aria-label={`Search ${label} values`}
      />
      <div className="max-h-60 overflow-y-auto rounded-md border p-1">
        <label className="flex items-center gap-2 px-1 py-1 font-medium">
          <input
            type="checkbox"
            className={CHECKBOX}
            checked={allTicked}
            onChange={() => setMany(shown, !allTicked)}
          />
          (Select all)
        </label>
        {shown.map((value) => (
          <label key={value} className="flex items-center gap-2 px-1 py-1">
            <input
              type="checkbox"
              className={CHECKBOX}
              checked={ticked.has(value)}
              onChange={() => setMany([value], !ticked.has(value))}
            />
            <span className="break-all">{displayValue(column, value)}</span>
          </label>
        ))}
        {shown.length === 0 ? (
          <p className="px-1 py-1 text-muted-foreground">No matches</p>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!filters.columns[column]}
          onClick={() => apply(null)}
        >
          Clear filter
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={tickedShown.length === 0}>
            OK
          </Button>
        </div>
      </div>
    </form>
  );
}
