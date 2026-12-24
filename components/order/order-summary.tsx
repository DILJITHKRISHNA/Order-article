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
import type { OrderRow } from "@/types/order";

export function OrderSummary() {
  const rows = useOrderStore((state) => state.rows);
  const catalog = useOrderStore((state) => state.catalog);
  const selectedArticleNumber = useOrderStore(
    (state) => state.selectedArticleNumber
  );
  const removeOrderRange = useOrderStore((state) => state.removeOrderRange);
  const changeRangeQty = useOrderStore((state) => state.changeRangeQty);

  // The store keeps one row per size; show one line per selected range (e.g. 6X10).
  const lines = useMemo(() => {
    const byRange = new Map<string, OrderRow>();
    for (const row of rows) {
      const key = buildOrderRowKey(row.article, row.color, row.sizeRange);
      if (!byRange.has(key)) byRange.set(key, row);
    }

    return [...byRange.entries()].sort(([, a], [, b]) => {
      if (selectedArticleNumber) {
        const aSelected = Number(a.article === selectedArticleNumber);
        const bSelected = Number(b.article === selectedArticleNumber);
        if (aSelected !== bSelected) return bSelected - aSelected;
      }

      const numeric = { numeric: true };
      return (
        a.article.localeCompare(b.article, undefined, numeric) ||
        a.color.localeCompare(b.color) ||
        a.sizeRange.localeCompare(b.sizeRange, undefined, numeric)
      );
    });
  }, [rows, selectedArticleNumber]);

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
                {lines.map(([key, line]) => (
                  <TableRow key={key}>
                    <TableCell className="font-medium">{line.article}</TableCell>
                    <TableCell>{line.color}</TableCell>
                    <TableCell>{line.sizeRange}</TableCell>
                    <TableCell className="text-right">
                      <QuantityControl
                        value={line.qty}
                        min={1}
                        onIncrement={() =>
                          changeRangeQty(line.article, line.color, line.sizeRange, 1)
                        }
                        onDecrement={() =>
                          changeRangeQty(line.article, line.color, line.sizeRange, -1)
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() =>
                          removeOrderRange(line.article, line.color, line.sizeRange)
                        }
                        aria-label="Remove line"
                      >
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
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
