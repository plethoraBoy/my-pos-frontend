"use client";

import { useState } from "react";
import { createUuid } from "@restaurant-pos/business-logic";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import { useTranslations } from "next-intl";
import { Eye, MoreVertical, Printer, Search } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownTrigger,
  Field,
  Input,
  Select,
  useToast,
} from "@restaurant-pos/ui";
import api from "@/lib/api";
import { useMoney } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { ConfirmationDialog } from "@/components/common/ConfirmationDialog";
import { BentoGrid, BentoCard, BentoMetricCard } from "@/components/ui/bento";
import { ErrorState, LoadingSkeleton } from "@/components/common/PageStates";
import { DialogActions } from "@/components/common/DialogActions";
import { setHash, useHash } from "@/hooks/useHash";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { PageHeader } from "@/components/layout/PagePrimitives";

const statuses = ["PENDING", "ACCEPTED", "PREPARING", "READY", "SERVED", "COMPLETED", "CANCELLED"] as const;
const methods = ["CASH", "UPI", "CARD", "QR", "ONLINE"] as const;
const types = ["DINE_IN", "TAKEAWAY", "DELIVERY"] as const;

type PaymentMethod = (typeof methods)[number];

interface OrderItemRecord {
  id: string;
  quantity: number;
  variantName?: string | null;
  total: string | number;
  menuItem?: { name?: string | null } | null;
}

interface OrderRecord {
  id: string;
  orderNumber: string;
  type: string;
  status: string;
  total: string | number;
  createdAt: string;
  table?: { id?: string; number?: string | number | null } | null;
  customer?: { id?: string; name?: string | null; phone?: string | null } | null;
  payment?: { method?: string | null; amount?: number | null; status?: string | null; createdAt?: string } | null;
  itemCount?: number;
  items?: OrderItemRecord[] | null;
}

interface InvoiceRecord {
  invoiceNumber: string;
  cgst: string | number;
  sgst: string | number;
}

interface StatsPayload {
  total: number;
  pending: number;
  completed: number;
  revenue: number;
  today: { total: number; pending: number; completed: number; revenue: number };
  yesterday: { total: number; revenue: number };
}

const statusBadgeClass: Record<string, string> = {
  PENDING: "status-warning",
  ACCEPTED: "status-info",
  PREPARING: "status-info",
  READY: "status-success",
  SERVED: "status-success",
  COMPLETED: "status-success",
  CANCELLED: "status-danger",
};

function deltaPercent(current: number, previous: number): string {
  if (previous <= 0) return current > 0 ? "New" : "â€”";
  const pct = ((current - previous) / previous) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

export default function OrdersPage() {
  const t = useTranslations();
  const { toast } = useToast();
  const apiError = useApiErrorMessage();
  const money = useMoney();
  const queryClient = useQueryClient();
  const branchId = useAuthStore((state) => state.user?.branchId);
  const hash = useHash();
  const status = (statuses as readonly string[]).includes(hash) ? hash : "";
  const setStatus = (value: string) => setHash(value);

  const [typeFilter, setTypeFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<"today" | "7d" | "30d" | "all">("today");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [payOrder, setPayOrder] = useState<OrderRecord | null>(null);
  const [paymentKey, setPaymentKey] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [amount, setAmount] = useState(0);
  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [cancelOrder, setCancelOrder] = useState<OrderRecord | null>(null);
  const [detailOrder, setDetailOrder] = useState<OrderRecord | null>(null);

  const dateParams = (() => {
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (dateRange === "all") return { from: "", to: "" };
    if (dateRange === "today") return { from: to, to };
    const days = dateRange === "7d" ? 7 : 30;
    const from = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    return { from, to };
  })();

  const listQuery = useQuery({
    queryKey: queryKeys.orders.list({ branchId, status, type: typeFilter, search, from: dateParams.from, to: dateParams.to, page, pageSize }),
    queryFn: async () =>
      (
        await api.get<{ items: OrderRecord[]; total: number; page: number; pageSize: number }>(
          "/orders",
          {
            params: {
              branchId,
              status: status || undefined,
              type: typeFilter || undefined,
              search: search.trim() || undefined,
              from: dateParams.from || undefined,
              to: dateParams.to || undefined,
              page,
              pageSize,
            },
          },
        )
      ).data,
    ...queryOptionsFor("orders"),
    placeholderData: keepPreviousData,
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.orders.list({ branchId, scope: "stats" }),
    queryFn: async () =>
      (await api.get<StatsPayload>("/orders/stats", { params: { branchId } })).data,
    ...queryOptionsFor("orders"),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status: nextStatus }: { id: string; status: string }) =>
      (await api.patch(`/orders/${id}/status`, { status: nextStatus })).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all() });
      toast({ title: t("common.states.success"), tone: "success" });
      setCancelOrder(null);
      setDetailOrder(null);
    },
    onError: (error) => toast({ title: apiError(error), tone: "error" }),
  });

  const closePaymentDialog = () => {
    setPayOrder(null);
    setPaymentKey(null);
  };

  const pay = useMutation({
    mutationFn: async () => {
      if (!payOrder || !paymentKey) throw new Error("Missing payment attempt");
      return (
        await api.post("/payments", { orderId: payOrder.id, method, amount }, {
          headers: { "Idempotency-Key": paymentKey },
        })
      ).data;
    },
    onSuccess: async () => {
      if (!payOrder) return;
      await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all() });
      const detail = await queryClient.fetchQuery({
        queryKey: queryKeys.orders.invoice(payOrder.id),
        queryFn: async () =>
          (await api.get<{ invoice?: InvoiceRecord | null }>(`/orders/${payOrder.id}`)).data,
      });
      setInvoice(detail.invoice ?? null);
      toast({ title: t("orders.paymentRecorded"), tone: "success" });
      closePaymentDialog();
    },
    onError: (error) => toast({ title: apiError(error), tone: "error" }),
  });

  const requestStatusChange = (order: OrderRecord, nextStatus: string) => {
    if (nextStatus === "CANCELLED") {
      setCancelOrder(order);
      return;
    }
    updateStatus.mutate({ id: order.id, status: nextStatus });
  };

  const orders = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const fromRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toRow = Math.min(page * pageSize, total);

  const stats = statsQuery.data;
  const today = stats?.today;
  const deltaOrders = stats ? deltaPercent(today?.total ?? 0, stats.yesterday.total) : "â€”";
  const deltaRevenue = stats ? deltaPercent(today?.revenue ?? 0, stats.yesterday.revenue) : "â€”";
  const completionPct =
    today && today.total > 0 ? `${Math.round((today.completed / today.total) * 100)}%` : "â€”";

  const exportCsv = () => {
    const rows = [
      ["Order ID", "Customer", "Type", "Items", "Time", "Payment", "Amount", "Status"],
      ...orders.map((order) => [
        order.orderNumber,
        order.customer?.name || (order.table?.number ? `Table ${order.table.number}` : "Walk-in"),
        t(`orders.types.${order.type}`),
        String(order.itemCount ?? order.items?.length ?? 0),
        new Date(order.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        order.payment?.method ? t(`orders.methods.${order.payment.method}`) : "â€”",
        String(order.total ?? 0),
        t(`orders.statuses.${order.status}`),
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `orders-${dateRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t("nav.orders", { defaultValue: "Orders" })}
        title={t("orders.title")}
        subtitle={t("orders.details")}
        actions={(
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-56 items-center gap-2 rounded-full border border-line bg-surface px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30">
            <Search size={14} aria-hidden className="shrink-0 text-muted" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder={t("common.actions.search")}
              aria-label={t("common.actions.search")}
              className="h-full min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted"
            />
          </div>
          <Select
            value={status}
            options={[
              { id: "", label: t("orders.all") },
              ...statuses.map((value) => ({ id: value, label: t(`orders.statuses.${value}`) })),
            ]}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            aria-label={t("common.labels.status")}
          />
          <Select
            value={dateRange}
            options={[
              { id: "today", label: t("common.labels.today") },
              { id: "7d", label: t("common.labels.last7Days") },
              { id: "30d", label: t("common.labels.last30Days") },
              { id: "all", label: t("common.labels.allTime") },
            ]}
            onChange={(value) => {
              setDateRange(value as "today" | "7d" | "30d" | "all");
              setPage(1);
            }}
            aria-label={t("common.labels.date")}
          />
          <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
            {t("common.actions.export")}
          </Button>
        </div>
        )}
      />

      <div className="flex flex-wrap gap-1.5 rounded-[var(--radius-lg)] border border-line bg-card px-3 py-2">
        {[
          { id: "", label: t("orders.all") },
          ...types.map((value) => ({ id: value, label: t(`orders.types.${value}`) })),
        ].map((tab) => (
          <button
            key={tab.id || "all"}
            type="button"
            onClick={() => {
              setTypeFilter(tab.id);
              setPage(1);
            }}
            className={
              typeFilter === tab.id
                ? "h-8 rounded-full bg-primary px-3 text-xs font-semibold text-primary-contrast"
                : "h-8 rounded-full border border-line bg-surface px-3 text-xs font-medium text-muted hover:border-primary/40 hover:text-foreground"
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <BentoGrid>
        <BentoMetricCard colSpan={3} label={t("orders.all")} value={today?.total ?? stats?.total ?? 0} hint={`${deltaOrders} vs yesterday`} />
        <BentoMetricCard colSpan={3} label={t("orders.statuses.PENDING")} value={today?.pending ?? stats?.pending ?? 0} hint={t("orders.needsAttention")} tone="warning" />
        <BentoMetricCard colSpan={3} label={t("orders.statuses.COMPLETED")} value={today?.completed ?? stats?.completed ?? 0} hint={`${completionPct} ${t("orders.completion")}`} tone="success" />
        <BentoMetricCard colSpan={3} label={t("common.labels.total")} value={money(today?.revenue ?? stats?.revenue ?? 0)} hint={`${deltaRevenue} vs yesterday`} />
      </BentoGrid>

      {listQuery.isLoading ? <LoadingSkeleton label={t("common.states.loading")} /> : null}
      {listQuery.isError ? <ErrorState label={t("common.states.error")} /> : null}

      <BentoCard colSpan={12} title={t("orders.title")} description={t("orders.details")} contentClassName="overflow-x-auto p-0" className="min-w-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t("orders.title")}</th>
                <th scope="col">{t("common.labels.customer")}</th>
                <th scope="col">{t("common.labels.table")}</th>
                <th scope="col">{t("common.labels.type")}</th>
                <th scope="col" className="num">{t("common.labels.items")}</th>
                <th scope="col">{t("common.labels.time")}</th>
                <th scope="col">{t("common.labels.payment")}</th>
                <th scope="col" className="num">{t("common.labels.total")}</th>
                <th scope="col">{t("common.labels.status")}</th>
                <th scope="col" className="text-right">{t("common.labels.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <button
                      type="button"
                      onClick={() => setDetailOrder(order)}
                      className="font-semibold tabular-nums text-primary hover:underline"
                    >
                      {order.orderNumber}
                    </button>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                        {(order.customer?.name || order.table?.number || "W").toString().charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 truncate">
                        {order.customer?.name ||
                          (order.table?.number ? `${t("common.labels.table")} ${order.table.number}` : t("orders.walkIn"))}
                      </span>
                    </div>
                  </td>
                  <td className="tabular-nums text-xs">
                    {order.table?.number ? `${t("common.labels.table")} ${order.table.number}` : "â€”"}
                  </td>
                  <td>
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium">
                      {t(`orders.types.${order.type}`)}
                    </span>
                  </td>
                  <td className="num tabular-nums">{order.itemCount ?? order.items?.length ?? 0}</td>
                  <td className="tabular-nums text-xs text-muted">
                    {new Date(order.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="text-xs">
                    {order.payment?.method ? t(`orders.methods.${order.payment.method}`) : "â€”"}
                  </td>
                  <td className="num tabular-nums font-semibold">{money(Number(order.total || 0))}</td>
                  <td>
                    <span className={`status-badge ${statusBadgeClass[order.status] ?? ""}`}>
                      {t(`orders.statuses.${order.status}`)}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        aria-label={t("orders.details")}
                        onClick={() => setDetailOrder(order)}
                        className="grid size-8 place-items-center rounded-full text-muted hover:bg-secondary hover:text-foreground"
                      >
                        <Eye size={15} aria-hidden />
                      </button>
                      <Dropdown>
                        <DropdownTrigger className="grid size-8 place-items-center rounded-full text-muted hover:bg-secondary hover:text-foreground">
                          <MoreVertical size={15} aria-hidden />
                        </DropdownTrigger>
                        <DropdownContent label={t("common.labels.actions")}>
                          {order.status !== "COMPLETED" && order.status !== "CANCELLED" ? (
                            <DropdownItem
                              id="pay"
                              onClick={() => {
                                setPayOrder(order);
                                setPaymentKey(createUuid());
                                setAmount(Number(order.total || 0));
                                setInvoice(null);
                              }}
                            >
                              {t("common.actions.pay")}
                            </DropdownItem>
                          ) : null}
                          {order.status !== "COMPLETED" && order.status !== "CANCELLED" ? (
                            <DropdownItem
                              id="cancel"
                              onClick={() => setCancelOrder(order)}
                            >
                              {t("orders.statuses.CANCELLED")}
                            </DropdownItem>
                          ) : null}
                          {statuses.map((value) => (
                            <DropdownItem
                              key={value}
                              id={value}
                              onClick={() => requestStatusChange(order, value)}
                            >
                              {t(`orders.statuses.${value}`)}
                            </DropdownItem>
                          ))}
                        </DropdownContent>
                      </Dropdown>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!listQuery.isLoading && !listQuery.isError && orders.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted">{t("orders.noOrders")}</div>
        ) : null}
        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5">
            <p className="text-xs text-muted tabular-nums">
              {t("orders.showing", { from: fromRow, to: toRow, total })}
            </p>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t("common.actions.previous")}
              </Button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const start = Math.max(1, Math.min(page - 2, totalPages - 4));
                const n = start + i;
                if (n > totalPages) return null;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={
                      n === page
                        ? "grid size-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-contrast"
                        : "grid size-8 place-items-center rounded-full border border-line text-xs text-muted hover:border-primary/40 hover:text-foreground"
                    }
                  >
                    {n}
                  </button>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t("common.actions.next")}
              </Button>
            </div>
          </div>
        ) : null}
      </BentoCard>

      {/* Detail dialog */}
      <Dialog open={detailOrder !== null} onOpenChange={(open) => !open && setDetailOrder(null)}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>{detailOrder?.orderNumber ?? t("orders.title")}</DialogTitle>
          </DialogHeader>
          {detailOrder ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`status-badge ${statusBadgeClass[detailOrder.status] ?? ""}`}>
                  {t(`orders.statuses.${detailOrder.status}`)}
                </span>
                <span className="text-xs text-muted">
                  {t(`orders.types.${detailOrder.type}`)}
                  {detailOrder.table?.number ? ` Â· ${t("common.labels.table")} ${detailOrder.table.number}` : ""}
                </span>
              </div>
              {detailOrder.items?.length ? (
                <ul className="divide-y divide-line text-sm">
                  {detailOrder.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3 py-1.5">
                      <span className="min-w-0">
                        {item.menuItem?.name} Ã— {item.quantity}{" "}
                        {item.variantName && `(${item.variantName})`}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {money(Number(item.total || 0))}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t("common.states.empty")}</p>
              )}
              <div className="flex justify-between border-t border-line pt-3 text-sm">
                <span className="text-muted">{t("common.labels.total")}</span>
                <strong className="tabular-nums">{money(Number(detailOrder.total || 0))}</strong>
              </div>
              <div className="flex flex-wrap gap-2">
                {detailOrder.status !== "COMPLETED" && detailOrder.status !== "CANCELLED" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setPayOrder(detailOrder);
                        setPaymentKey(createUuid());
                        setAmount(Number(detailOrder.total || 0));
                        setInvoice(null);
                        setDetailOrder(null);
                      }}
                    >
                      {t("common.actions.pay")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCancelOrder(detailOrder);
                        setDetailOrder(null);
                      }}
                    >
                      {t("orders.statuses.CANCELLED")}
                    </Button>
                  </>
                ) : null}
                <Select
                  value={detailOrder.status}
                  options={statuses.map((value) => ({ id: value, label: t(`orders.statuses.${value}`) }))}
                  onChange={(value) => requestStatusChange(detailOrder, value)}
                  aria-label={t("common.labels.status")}
                />
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={payOrder !== null}
        onOpenChange={(open) => {
          if (!open) closePaymentDialog();
        }}
      >
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>
              {t("orders.paymentTitle", { orderNumber: payOrder?.orderNumber ?? "" })}
            </DialogTitle>
          </DialogHeader>
          <div className="rounded-[var(--radius-md)] border border-line bg-surface p-4 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t("common.labels.total")}</span>
              <span className="font-semibold tabular-nums">
                {money(Number(payOrder?.total || 0))}
              </span>
            </div>
          </div>
          <Field label={t("common.labels.method")} htmlFor="payment-method">
            <Select
              id="payment-method"
              value={method}
              options={methods.map((value) => ({ id: value, label: t(`orders.methods.${value}`) }))}
              onChange={(value) => setMethod(value as PaymentMethod)}
              aria-label={t("common.labels.method")}
            />
          </Field>
          <Field label={t("common.labels.amount")} htmlFor="payment-amount">
            <Input
              id="payment-amount"
              className="tabular-nums"
              type="number"
              value={amount}
              aria-label={t("common.labels.amount")}
              onChange={(event) => setAmount(Number(event.target.value))}
            />
          </Field>
          <DialogActions
            cancelLabel={t("common.actions.cancel")}
            confirmLabel={t("orders.recordPayment")}
            onCancel={closePaymentDialog}
            onConfirm={() => pay.mutate()}
            disabled={pay.isPending}
          />
          {invoice ? (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-4 text-sm">
              <div className="eyebrow">{t("orders.invoice")}</div>
              <div className="flex justify-between gap-2">
                <span className="text-muted">{t("orders.invoice")}</span>
                <span className="font-semibold tabular-nums">{invoice.invoiceNumber}</span>
              </div>
              <div className="flex flex-wrap gap-x-3 text-muted tabular-nums">
                <span>{t("orders.cgst")}: {money(Number(invoice.cgst || 0))}</span>
                <span>{t("orders.sgst")}: {money(Number(invoice.sgst || 0))}</span>
              </div>
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <Printer size={14} aria-hidden="true" />
                {t("orders.printReceipt")}
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={cancelOrder !== null}
        onOpenChange={(open) => {
          if (!open) setCancelOrder(null);
        }}
        title={t("orders.cancelTitle")}
        description={t("orders.cancelDescription")}
        recordName={cancelOrder?.orderNumber ?? "â€”"}
        recordId={cancelOrder?.id ?? "â€”"}
        module={t("nav.orders")}
        level="critical"
        impactWarning={t("orders.cancelDescription")}
        confirmLabel={t("common.actions.confirm")}
        cancelLabel={t("common.actions.cancel")}
        closeLabel={t("common.actions.close")}
        loading={updateStatus.isPending}
        onConfirm={() =>
          cancelOrder
            ? updateStatus.mutateAsync({ id: cancelOrder.id, status: "CANCELLED" })
            : undefined
        }
      />
    </div>
  );
}
