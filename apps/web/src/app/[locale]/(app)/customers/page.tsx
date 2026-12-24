"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus, Search } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  InputGroup,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  useToast,
} from "@restaurant-pos/ui";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import FeedbackDialog from "@/components/customers/FeedbackDialog";
import LoyaltyRedemptionDialog from "@/components/customers/LoyaltyRedemptionDialog";
import { DialogActions } from "@/components/common/DialogActions";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/PageStates";
import { SummaryCard } from "@/components/common/SummaryCard";
import { PageHeader } from "@/components/layout/PagePrimitives";
import type { CustomerSummary } from "@/lib/customers/types";

const EMPTY_CUSTOMERS: CustomerSummary[] = [];
const emptyForm = { name: "", phone: "", email: "", address: "" };
// Keep the three card actions on one alignment baseline at every width;
// narrow cards scroll the row instead of stacking buttons at different Ys.
const cardActionsClass = "toolbar flex-nowrap overflow-x-auto pt-3";
const fieldLabelClass = "field-label";

export default function CustomersPage() {
  const t = useTranslations();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [show, setShow] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [redeemFor, setRedeemFor] = useState<CustomerSummary | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<CustomerSummary | null>(null);
  const [detailsFor, setDetailsFor] = useState<CustomerSummary | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: queryKeys.customers.list(search),
    queryFn: async () => (await api.get<CustomerSummary[]>("/customers", { params: { search } })).data,
    select: (rows) => rows ?? EMPTY_CUSTOMERS,
    ...queryOptionsFor("customers"),
  });

  const customers = data ?? EMPTY_CUSTOMERS;

  const save = useMutation({
    mutationFn: async () => (await api.post<CustomerSummary>("/customers", form)).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all() });
      setShow(false);
      setForm(emptyForm);
      toast({ title: t("common.states.success"), tone: "success" });
    },
  });

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-5">
      <PageHeader
        title={t("customers.title")}
        actions={(
          <Button type="button" onClick={() => setShow(true)} className="text-xs sm:text-sm">
            <Plus size={16} aria-hidden="true" /> {t("customers.addCustomer")}
          </Button>
        )}
      />

      <div className="card p-3">
        <InputGroup start={<Search size={16} aria-hidden="true" />}>
          <Input
            placeholder={t("common.actions.search")}
            aria-label={t("common.actions.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {isPending ? (
          <LoadingState label={t("common.states.loading")} className="md:col-span-2 lg:col-span-3" />
        ) : null}
        {isError ? (
          <ErrorState label={t("common.states.error")} className="md:col-span-2 lg:col-span-3" />
        ) : null}
        {customers.map((customer) => (
          <SummaryCard key={customer.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h2 className="line-clamp-2 text-sm font-semibold text-foreground">{customer.name}</h2>
              <Badge tone="info" className="tabular-nums">
                {t("customers.loyalty", { points: customer.loyaltyPoints || 0 })}
              </Badge>
            </div>
            <div className="divider" />
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="eyebrow">{t("common.labels.phone")}</dt>
                <dd className="tabular-nums text-foreground">{customer.phone}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="eyebrow">{t("common.labels.email")}</dt>
                <dd className="truncate text-right text-foreground">{customer.email}</dd>
              </div>
              {customer.address && (
                <div className="flex justify-between gap-2">
                  <dt className="eyebrow">{t("common.labels.address")}</dt>
                  <dd className="truncate text-right text-foreground">{customer.address}</dd>
                </div>
              )}
            </dl>
            <div className={cardActionsClass}>
              <Button type="button" variant="outline" size="sm" onClick={() => setRedeemFor(customer)}>
                {t("customers.actions.redeem")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setFeedbackFor(customer)}>
                {t("customers.actions.giveFeedback")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setDetailsFor(customer)}>
                {t("customers.viewDetails")}
              </Button>
            </div>
          </SummaryCard>
        ))}
        {data && customers.length === 0 ? (
          <EmptyState label={t("common.states.empty")} className="md:col-span-2 lg:col-span-3" />
        ) : null}
      </div>

      <Dialog open={show} onOpenChange={setShow}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>{t("customers.addCustomer")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("common.labels.name")} htmlFor="customer-name" className="sm:col-span-2">
              <Input
                id="customer-name"
                placeholder={t("common.labels.name")}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field label={t("common.labels.phone")} htmlFor="customer-phone">
              <Input
                id="customer-phone"
                placeholder={t("common.labels.phone")}
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </Field>
            <Field label={t("common.labels.email")} htmlFor="customer-email">
              <Input
                id="customer-email"
                placeholder={t("common.labels.email")}
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </Field>
            <Field label={t("common.labels.address")} htmlFor="customer-address" className="sm:col-span-2">
              <Input
                id="customer-address"
                placeholder={t("common.labels.address")}
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
              />
            </Field>
          </div>
          <DialogActions
            cancelLabel={t("common.actions.cancel")}
            confirmLabel={t("common.actions.save")}
            onCancel={() => setShow(false)}
            onConfirm={() => save.mutate()}
            disabled={save.isPending}
          />
        </DialogContent>
      </Dialog>

      {redeemFor ? (
        <LoyaltyRedemptionDialog
          customers={customers}
          initialCustomerId={redeemFor.id}
          onClose={() => setRedeemFor(null)}
          onSuccess={() =>
            toast({ title: t("customers.redeem.success"), tone: "success" })
          }
        />
      ) : null}

      {feedbackFor ? (
        <FeedbackDialog
          customers={customers}
          initialCustomerId={feedbackFor.id}
          onClose={() => setFeedbackFor(null)}
          onSuccess={() =>
            toast({ title: t("customers.feedback.success"), tone: "success" })
          }
        />
      ) : null}

      <Sheet
        open={detailsFor !== null}
        onOpenChange={(open) => {
          if (!open) setDetailsFor(null);
        }}
      >
        <SheetContent closeLabel={t("common.actions.close")}>
          <SheetHeader>
            <SheetTitle>{t("customers.details")}</SheetTitle>
            <SheetDescription>{detailsFor?.name}</SheetDescription>
          </SheetHeader>
          <dl className="divide-y divide-line text-sm">
            <div className="space-y-1 py-3 first:pt-0">
              <dt className={fieldLabelClass}>{t("common.labels.phone")}</dt>
              <dd>{detailsFor?.phone || t("dashboard.none")}</dd>
            </div>
            <div className="space-y-1 py-3">
              <dt className={fieldLabelClass}>{t("common.labels.email")}</dt>
              <dd>{detailsFor?.email || t("dashboard.none")}</dd>
            </div>
            <div className="space-y-1 py-3">
              <dt className={fieldLabelClass}>{t("common.labels.address")}</dt>
              <dd>{detailsFor?.address || t("dashboard.none")}</dd>
            </div>
            <div className="space-y-1 py-3">
              <dt className={fieldLabelClass}>{t("customers.fields.loyaltyPoints")}</dt>
              <dd className="font-semibold tabular-nums">
                {detailsFor?.loyaltyPoints ?? 0}
              </dd>
            </div>
          </dl>
        </SheetContent>
      </Sheet>
    </div>
  );
}
