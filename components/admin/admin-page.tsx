"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  LogOut,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { AddOrderDialog } from "@/components/admin/add-order-dialog";
import { DeleteAllOrdersDialog } from "@/components/admin/delete-all-orders-dialog";
import { ArticleSheetCard } from "@/components/admin/article-sheet-card";
import { ColumnFilter } from "@/components/admin/column-filter";
import { OrderFilterBar } from "@/components/admin/order-filter-bar";
import { DealerSheetCard } from "@/components/admin/dealer-sheet-card";
import { SummaryViewCard } from "@/components/admin/summary-view-card";
import {
  EMPTY_ORDER_FILTERS,
  filtersToParams,
  isFiltering,
  ORDER_COLUMNS,
  type OrderFilters,
} from "@/lib/admin-order-filters";
import { printOrders } from "@/lib/print-orders";
import { LOGIN_MODES } from "@/lib/auth/config";
import { LoginCard } from "@/components/auth/login-card";
import { AppHeader } from "@/components/layout/app-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getZoneLabel, isZone, type Zone } from "@/lib/zones";
import type { AdminOrderRow, SubmittedOrderRecord } from "@/types/order";

const DEFAULT_PAGE_SIZE = 50;

interface AdminOrdersResponse {
  orders: AdminOrderRow[];
  totalLineItems: number;
  totalOrders: number;
  page: number;
  pageSize: number;
  totalPages: number;
  unfilteredLineItems?: number;
  totalPairs?: number;
}

function applyOrdersResponse(
  data: AdminOrdersResponse,
  setOrders: (orders: AdminOrderRow[]) => void,
  setStats: (stats: { totalLineItems: number; totalOrders: number }) => void,
  setPagination: (pagination: {
    page: number;
    pageSize: number;
    totalPages: number;
  }) => void
) {
  setOrders(data.orders);
  setStats({
    totalLineItems: data.totalLineItems,
    totalOrders: data.totalOrders,
  });
  setPagination({
    page: data.page,
    pageSize: data.pageSize,
    totalPages: data.totalPages,
  });
}

export function AdminPage() {
  const router = useRouter();
  const [zone, setZone] = useState<Zone | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [stats, setStats] = useState({ totalLineItems: 0, totalOrders: 0 });
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    totalPages: 1,
  });
  const [storageProvider, setStorageProvider] = useState("local");
  const [supabaseStatus, setSupabaseStatus] = useState<{
    configured: boolean;
    connected: boolean;
    message: string;
  }>({ configured: false, connected: false, message: "" });
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [filters, setFilters] = useState<OrderFilters>(EMPTY_ORDER_FILTERS);
  const [allLineItems, setAllLineItems] = useState(0);
  const [isAddingOrder, setIsAddingOrder] = useState(false);
  const [totalPairs, setTotalPairs] = useState(0);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  // Ticked rows. Edit needs exactly one, and opens that row's whole order.
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [editingOrder, setEditingOrder] = useState<SubmittedOrderRecord | null>(
    null
  );
  // Read through a ref so typing in a filter doesn't re-run the session setup.
  const filtersRef = useRef(filters);
  const requestRef = useRef(0);
  const filterTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const applyOrders = useCallback((data: AdminOrdersResponse) => {
    applyOrdersResponse(data, setOrders, setStats, setPagination);
    setAllLineItems(data.unfilteredLineItems ?? data.totalLineItems);
    setTotalPairs(data.totalPairs ?? 0);
    setIsAuthenticated(true);
  }, []);

  const loadOrders = useCallback(
    async (page = pagination.page, pageSize = pagination.pageSize) => {
      const request = ++requestRef.current;
      const params = filtersToParams(filtersRef.current);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      const response = await fetch(
        `/api/admin/orders?${params}`,
        {
          credentials: "include",
          cache: "no-store",
        }
      );

      if (response.status === 401) {
        setIsAuthenticated(false);
        return false;
      }

      if (!response.ok) {
        throw new Error("Failed to load orders");
      }

      const data = (await response.json()) as AdminOrdersResponse;
      // A newer request has started; its result wins.
      if (request === requestRef.current) applyOrders(data);
      return true;
    },
    [applyOrders, pagination.page, pagination.pageSize]
  );

  const loadStorageStatus = useCallback(async () => {
    const storageResponse = await fetch("/api/admin/storage", {
      credentials: "include",
      cache: "no-store",
    });
    if (!storageResponse.ok) return;

    const storage = (await storageResponse.json()) as {
      provider: string;
      supabaseConfigured: boolean;
      supabaseConnected: boolean;
      supabaseMessage: string;
    };
    setStorageProvider(storage.provider);
    setSupabaseStatus({
      configured: storage.supabaseConfigured,
      connected: storage.supabaseConnected,
      message: storage.supabaseMessage,
    });
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const sessionResponse = await fetch("/api/admin/session", {
          credentials: "include",
          cache: "no-store",
        });
        const session = (await sessionResponse.json()) as {
          authenticated: boolean;
          zone: unknown;
        };

        if (session.authenticated && isZone(session.zone)) {
          setZone(session.zone);
          await loadOrders();
          await loadStorageStatus();
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        setIsAuthenticated(false);
      } finally {
        setIsLoading(false);
      }
    }

    void init();
  }, [loadOrders, loadStorageStatus]);

  const handleFiltersChange = (next: OrderFilters) => {
    setSelectedKeys([]);
    setFilters(next);
    filtersRef.current = next;
    clearTimeout(filterTimerRef.current);
    filterTimerRef.current = setTimeout(() => {
      loadOrders(1).catch(() => toast.error("Failed to filter orders"));
    }, 300);
  };

  const handleLoginSuccess = async (loggedInZone: Zone) => {
    router.refresh();

    const loggedIn = await loadOrders(1);
    if (!loggedIn) {
      toast.error("Login succeeded but session was not saved. Try again.");
      return;
    }

    setZone(loggedInZone);
    await loadStorageStatus();
    toast.success(`Admin access granted – ${getZoneLabel(loggedInZone)}`);
  };

  const handleFiltersReset = () => {
    setSelectedKeys([]);
    clearTimeout(filterTimerRef.current);
    filtersRef.current = EMPTY_ORDER_FILTERS;
    setFilters(EMPTY_ORDER_FILTERS);
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", {
      method: "POST",
      credentials: "include",
    });
    setIsAuthenticated(false);
    setZone(null);
    setOrders([]);
    handleFiltersReset();
    setStats({ totalLineItems: 0, totalOrders: 0 });
    router.refresh();
    toast.success("Logged out");
  };

  const handlePrint = async () => {
    try {
      const params = filtersToParams(filtersRef.current);
      params.set("all", "1");
      const response = await fetch(`/api/admin/orders?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error();

      const { orders: rows } = (await response.json()) as {
        orders: AdminOrderRow[];
      };
      if (rows.length === 0) {
        toast.error("No orders to print");
        return;
      }

      const orderCount = new Set(rows.map((row) => row.orderNumber)).size;
      const pairs = rows.reduce((total, row) => total + row.qty, 0);
      printOrders(
        rows,
        `Submitted Orders – ${zone ? getZoneLabel(zone) : ""}`,
        `${isFiltering(filtersRef.current) ? "Filtered" : "All orders"} · ${orderCount} orders · ${rows.length} lines · ${pairs} pairs · printed ${new Date().toLocaleString()}`
      );
    } catch {
      toast.error("Failed to prepare the print view");
    }
  };

  const handleDownload = () => {
    window.location.href = "/api/admin/orders/download";
  };

  const toggleSelected = (key: string) =>
    setSelectedKeys((keys) =>
      keys.includes(key) ? keys.filter((other) => other !== key) : [...keys, key]
    );

  const handleEdit = async () => {
    if (selectedKeys.length !== 1) return;
    // A row key is order number, sku and submission time.
    const [orderNumber, , submittedAt] = selectedKeys[0].split("|");

    try {
      const params = new URLSearchParams({ orderNumber, submittedAt });
      const response = await fetch(`/api/admin/orders/order?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = (await response.json()) as {
        order?: SubmittedOrderRecord;
        error?: string;
      };
      if (!response.ok || !data.order) {
        throw new Error(data.error ?? "Failed to open the order");
      }
      setEditingOrder(data.order);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to open the order"
      );
    }
  };

  const handleDeleteLine = async (order: AdminOrderRow) => {
    const lineKey = `${order.orderNumber}-${order.sku}-${order.submittedAt}`;
    setDeletingKey(lineKey);

    try {
      const response = await fetch("/api/admin/orders", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: order.id,
          orderNumber: order.orderNumber,
          sku: order.sku,
          submittedAt: order.submittedAt,
          page: pagination.page,
          pageSize: pagination.pageSize,
        }),
      });

      const data = (await response.json()) as AdminOrdersResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Failed to delete order line");
      }

      // The line's order may be gone, so it must not stay ticked.
      setSelectedKeys([]);
      // Reload so the current filters stay applied.
      await loadOrders(pagination.page);
      toast.success("Order line deleted");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete order line"
      );
    } finally {
      setDeletingKey(null);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-full bg-muted/30">
        <AppHeader />
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-96 w-full" />
        </main>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-full bg-muted/30">
        <AppHeader />
        <main className="mx-auto flex max-w-md px-4 py-16 sm:px-6">
          <LoginCard
            title="Admin Access"
            description="Enter the password to manage orders and articles."
            icon={ShieldCheck}
            endpoint="/api/admin/login"
            mode={LOGIN_MODES.admin}
            onSuccess={handleLoginSuccess}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-muted/30">
      <AppHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle>Admin Orders – {zone ? getZoneLabel(zone) : ""}</CardTitle>
              <CardDescription>
                All submitted customer orders for your zone.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={handleDownload}>
                <Download data-icon="inline-start" />
                Download Excel
              </Button>
              <Button type="button" variant="secondary" onClick={() => void handleLogout()}>
                <LogOut data-icon="inline-start" />
                Logout
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Badge variant="secondary">{stats.totalOrders} orders</Badge>
            <Badge variant="outline">{stats.totalLineItems} line items</Badge>
            <Badge variant="outline">
              Storage:{" "}
              {storageProvider === "postgres"
                ? "PostgreSQL"
                : storageProvider === "supabase"
                  ? "Supabase"
                  : "Local server"}
            </Badge>
            {supabaseStatus.configured ? (
              <Badge
                variant={supabaseStatus.connected ? "secondary" : "destructive"}
              >
                Database:{" "}
                {supabaseStatus.connected ? "Connected" : "Connection failed"}
              </Badge>
            ) : (
              <Badge variant="outline">
                Database: set DATABASE_URL in .env.local
              </Badge>
            )}
          </CardContent>
        </Card>

        {zone ? <ArticleSheetCard zone={zone} /> : null}
        {zone ? <DealerSheetCard zone={zone} /> : null}
        {zone ? <SummaryViewCard zone={zone} /> : null}

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle>All Submitted Orders</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex gap-3 rounded-lg border bg-muted/50 px-3 py-1.5 text-sm"
                aria-live="polite"
              >
                <span className="font-medium">
                  {isFiltering(filters) ? "Filtered total:" : "Total:"}
                </span>
                <span className="tabular-nums">
                  {stats.totalOrders} {stats.totalOrders === 1 ? "order" : "orders"}
                </span>
                <span className="font-semibold tabular-nums">{totalPairs} pairs</span>
              </div>
              <Button type="button" onClick={() => setIsAddingOrder(true)}>
                <Plus data-icon="inline-start" />
                Add Order
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={selectedKeys.length !== 1}
                onClick={() => void handleEdit()}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={stats.totalLineItems === 0}
                onClick={() => void handlePrint()}
              >
                <Printer data-icon="inline-start" />
                Print
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={allLineItems === 0}
                onClick={() => setIsDeletingAll(true)}
              >
                <Trash2 data-icon="inline-start" />
                Delete All
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {allLineItems === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                No orders submitted yet.
              </p>
            ) : (
              <div className="space-y-4">
                <OrderFilterBar filters={filters} onChange={handleFiltersChange} />
                {isFiltering(filters) && stats.totalLineItems === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No orders match these filters.
                  </p>
                ) : null}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8">
                        <span className="sr-only">Select</span>
                      </TableHead>
                      {ORDER_COLUMNS.map(({ key, label }) => (
                        <TableHead
                          key={key}
                          className={
                            key === "qty" || key === "orderPairs"
                              ? "text-right"
                              : undefined
                          }
                        >
                          <ColumnFilter
                            column={key}
                            label={label}
                            filters={filters}
                            onChange={handleFiltersChange}
                          />
                        </TableHead>
                      ))}
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders.map((order) => {
                      const lineKey = `${order.orderNumber}-${order.sku}-${order.submittedAt}`;

                      const rowKey = `${order.orderNumber}|${order.sku}|${order.submittedAt}`;
                      const isSelected = selectedKeys.includes(rowKey);

                      return (
                        <TableRow
                          key={lineKey}
                          data-state={isSelected ? "selected" : undefined}
                        >
                          <TableCell>
                            <input
                              type="checkbox"
                              className="size-4 align-middle accent-primary"
                              aria-label={`Select ${order.orderNumber} ${order.sku}`}
                              checked={isSelected}
                              onChange={() => toggleSelected(rowKey)}
                            />
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {order.orderNumber}
                          </TableCell>
                          <TableCell className="font-medium">
                            {order.executiveName || "-"}
                          </TableCell>
                          <TableCell>{order.customerName || "-"}</TableCell>
                          <TableCell>{order.shopName || "-"}</TableCell>
                          <TableCell>{order.location || "-"}</TableCell>
                          <TableCell>{order.phoneNumber}</TableCell>
                          <TableCell>{order.article}</TableCell>
                          <TableCell>{order.color}</TableCell>
                          <TableCell>{order.size}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {order.qty}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {order.orderPairs ?? "-"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(order.submittedAt).toLocaleString()}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={deletingKey === lineKey}
                              onClick={() => void handleDeleteLine(order)}
                              aria-label="Delete order line"
                            >
                              <Trash2 />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    Showing{" "}
                    {stats.totalLineItems === 0
                      ? 0
                      : (pagination.page - 1) * pagination.pageSize + 1}
                    –
                    {Math.min(
                      pagination.page * pagination.pageSize,
                      stats.totalLineItems
                    )}{" "}
                    of {stats.totalLineItems} line items
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pagination.page <= 1}
                      onClick={() => {
                        setSelectedKeys([]);
                        void loadOrders(pagination.page - 1);
                      }}
                    >
                      Previous
                    </Button>
                    <span className="text-sm tabular-nums text-muted-foreground">
                      Page {pagination.page} of {pagination.totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => {
                        setSelectedKeys([]);
                        void loadOrders(pagination.page + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
      {isDeletingAll ? (
        <DeleteAllOrdersDialog
          lineItems={allLineItems}
          onClose={() => setIsDeletingAll(false)}
          onDownload={handleDownload}
          onDeleted={() => {
            handleFiltersReset();
            loadOrders(1).catch(() => toast.error("Failed to refresh orders"));
          }}
        />
      ) : null}
      {isAddingOrder ? (
        <AddOrderDialog
          onClose={() => setIsAddingOrder(false)}
          onSaved={() => {
            loadOrders(1).catch(() => toast.error("Failed to refresh orders"));
          }}
        />
      ) : null}
      {editingOrder ? (
        <AddOrderDialog
          order={editingOrder}
          onClose={() => setEditingOrder(null)}
          onSaved={() => {
            setSelectedKeys([]);
            loadOrders(pagination.page).catch(() =>
              toast.error("Failed to refresh orders")
            );
          }}
        />
      ) : null}
    </div>
  );
}
