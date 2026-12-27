"use client";

import { useMemo } from "react";
import { Package, Trash2 } from "lucide-react";

import { QuantityControl } from "@/components/order/quantity-control";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { buildOrderRowKey, selectTotalPairs } from "@/lib/order-selectors";
import { useOrderStore } from "@/store/order-store";
import type { SummaryMode } from "@/lib/summary-mode";
import type { OrderRow } from "@/types/order";

interface SummaryLine {
  key: string;
  row: OrderRow;
  size: string;
  /** Set when the line is a single size rather than a whole range. */
  single: boolean;
}

export function OrderSummary({ mode }: { mode: SummaryMode }) {
  const rows = useOrderStore((state) => state.rows);
  const catalog = useOrderStore((state) => state.catalog);
  const selectedArticleNumber = useOrderStore(
    (state) => state.selectedArticleNumber
  );
  const removeOrderRange = useOrderStore((state) => state.removeOrderRange);
  const changeRangeQty = useOrderStore((state) => state.changeRangeQty);
  const removeOrderRow = useOrderStore((state) => state.removeOrderRow);
  const changeRowQty = useOrderStore((state) => state.changeRowQty);

  // The store keeps one row per size. In range view they are shown as one line,
  // unless their quantities differ (set in individual view), so none is hidden.
  const lines = useMemo(() => {
    const byRange = new Map<string, OrderRow[]>();
    for (const row of rows) {
      const key = buildOrderRowKey(row.article, row.color, row.sizeRange);
      byRange.set(key, [...(byRange.get(key) ?? []), row]);
    }

    const result: SummaryLine[] = [];
    for (const [key, group] of byRange) {
      const uniform = group.every((row) => row.qty === group[0].qty);
      if (mode === "range" && uniform) {
        result.push({ key, row: group[0], size: group[0].sizeRange, single: false });
      } else {
        for (const row of group) {
          result.push({ key: row.id, row, size: row.size, single: true });
        }
      }
    }

    const numeric = { numeric: true };
    return result.sort((a, b) => {
      if (selectedArticleNumber) {
        const aSelected = Number(a.row.article === selectedArticleNumber);
        const bSelected = Number(b.row.article === selectedArticleNumber);
        if (aSelected !== bSelected) return bSelected - aSelected;
      }
      return (
        a.row.article.localeCompare(b.row.article, undefined, numeric) ||
        a.row.color.localeCompare(b.row.color) ||
        a.size.localeCompare(b.size, undefined, numeric)
      );
    });
  }, [rows, selectedArticleNumber, mode]);

  const totalPairs = useMemo(
    () => selectTotalPairs(rows, catalog),
    [rows, catalog]
  );

  return (
    <Card className="sticky top-4">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <Package className="size-4" />
            Order Summary
          </span>
          <Badge variant="secondary">{totalPairs} pairs</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No items added yet. Select sizes above to add lines here.
          </p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Article</TableHead>
                  <TableHead>Color</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map(({ key, row, size, single }) => {
                  const changeQty = (delta: number) =>
                    single
                      ? changeRowQty(row.id, delta)
                      : changeRangeQty(row.article, row.color, row.sizeRange, delta);

                  return (
                    <TableRow key={key}>
                      <TableCell className="font-medium">{row.article}</TableCell>
                      <TableCell>{row.color}</TableCell>
                      <TableCell>{size}</TableCell>
                      <TableCell className="text-right">
                        <QuantityControl
                          value={row.qty}
                          min={1}
                          onIncrement={() => changeQty(1)}
                          onDecrement={() => changeQty(-1)}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() =>
                            single
                              ? removeOrderRow(row.id)
                              : removeOrderRange(row.article, row.color, row.sizeRange)
                          }
                          aria-label="Remove line"
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="flex items-center justify-between border-t pt-4">
              <span className="text-sm font-medium">Total Pairs</span>
              <span className="text-lg font-semibold tabular-nums">
                {totalPairs}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
