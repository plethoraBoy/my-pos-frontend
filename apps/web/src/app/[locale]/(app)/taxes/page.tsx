"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/PageStates";
import { PageHeader } from "@/components/layout/PagePrimitives";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";

interface TaxConfig {
  id: string;
  name: string;
  cgst: string | number;
  sgst: string | number;
  igst: string | number;
  serviceCharge: string | number;
  active: boolean;
}

const emptyTaxForm = {
  name: "",
  cgst: 0,
  sgst: 0,
  igst: 0,
  serviceCharge: 0,
  active: true,
};

export default function TaxesPage() {
  const t = useTranslations("business");
  const settings = useTranslations("settings");
  const common = useTranslations("common");
  const apiError = useApiErrorMessage();
  const nav = useTranslations("nav");
  const queryClient = useQueryClient();
  const [taxForm, setTaxForm] = useState(emptyTaxForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  const { data: taxes, isLoading, isError } = useQuery({
    queryKey: queryKeys.payments.taxConfigs(),
    queryFn: async () => (await api.get<TaxConfig[]>("/payments/tax-configs")).data,
    ...queryOptionsFor("payments"),
  });

  const onSaved = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.payments.taxConfigs() });
    setTaxForm(emptyTaxForm);
    setEditingId(null);
    setFormError("");
  };

  const saveTax = useMutation({
    mutationFn: async () => (await api.post("/payments/tax-configs", taxForm)).data,
    onSuccess: onSaved,
    onError: (error) => setFormError(apiError(error)),
  });

  const updateTax = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: typeof emptyTaxForm }) =>
      (await api.put<TaxConfig>(`/payments/tax-configs/${id}`, values)).data,
    onSuccess: onSaved,
    onError: (error) => setFormError(apiError(error)),
  });

  const submit = () => {
    setFormError("");
    if (editingId) updateTax.mutate({ id: editingId, values: taxForm });
    else saveTax.mutate();
  };

  const startEdit = (tax: TaxConfig) => {
    setEditingId(tax.id);
    setTaxForm({
      name: tax.name,
      cgst: Number(tax.cgst || 0),
      sgst: Number(tax.sgst || 0),
      igst: Number(tax.igst || 0),
      serviceCharge: Number(tax.serviceCharge || 0),
      active: tax.active,
    });
    setFormError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setTaxForm(emptyTaxForm);
    setFormError("");
  };

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-5">
      <PageHeader title={nav("taxes")} subtitle={settings("sections.tax")} />

      <section className="panel">
        <div className="panel-header">
          <h2 className="section-title">{settings("tax.title")}</h2>
        </div>
        <div className="panel-body space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block min-w-0">
              <span className="field-label">{t("common.name")}</span>
              <input
                className="control-input w-full min-w-0"
                placeholder={t("common.name")}
                aria-label={t("common.name")}
                value={taxForm.name}
                onChange={(event) => setTaxForm({ ...taxForm, name: event.target.value })}
              />
            </label>
            <label className="block min-w-0">
              <span className="field-label">{settings("tax.cgst")}</span>
              <input
                className="control-input w-full min-w-0 tabular-nums"
                type="number"
                placeholder={settings("tax.cgst")}
                aria-label={settings("tax.cgst")}
                value={taxForm.cgst}
                onChange={(event) => setTaxForm({ ...taxForm, cgst: Number(event.target.value) })}
              />
            </label>
            <label className="block min-w-0">
              <span className="field-label">{settings("tax.sgst")}</span>
              <input
                className="control-input w-full min-w-0 tabular-nums"
                type="number"
                placeholder={settings("tax.sgst")}
                aria-label={settings("tax.sgst")}
                value={taxForm.sgst}
                onChange={(event) => setTaxForm({ ...taxForm, sgst: Number(event.target.value) })}
              />
            </label>
            <label className="block min-w-0">
              <span className="field-label">{settings("tax.igst")}</span>
              <input
                className="control-input w-full min-w-0 tabular-nums"
                type="number"
                placeholder={settings("tax.igst")}
                aria-label={settings("tax.igst")}
                value={taxForm.igst}
                onChange={(event) => setTaxForm({ ...taxForm, igst: Number(event.target.value) })}
              />
            </label>
            <label className="block min-w-0">
              <span className="field-label">{settings("tax.serviceCharge")}</span>
              <input
                className="control-input w-full min-w-0 tabular-nums"
                type="number"
                placeholder={settings("tax.serviceCharge")}
                aria-label={settings("tax.serviceCharge")}
                value={taxForm.serviceCharge}
                onChange={(event) =>
                  setTaxForm({ ...taxForm, serviceCharge: Number(event.target.value) })
                }
              />
            </label>
          </div>

          <div className="toolbar">
            <button
              type="button"
              onClick={submit}
              disabled={!taxForm.name || saveTax.isPending || updateTax.isPending}
              className="btn-primary"
            >
              {editingId ? common("actions.save") : settings("tax.add")}
            </button>
            {editingId ? (
              <button type="button" onClick={cancelEdit} className="btn-ghost">
                {common("actions.cancel")}
              </button>
            ) : null}
          </div>

          {formError ? <ErrorState label={formError} /> : null}
          {isLoading ? <LoadingState label={common("states.loading")} /> : null}
          {isError ? <ErrorState label={common("states.error")} /> : null}

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line">
            <ul className="divide-y divide-line text-sm">
              {((taxes ?? []) as TaxConfig[]).map((tax) => (
                <li key={tax.id} className="flex flex-wrap items-center justify-between gap-3 bg-card px-4 py-3">
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{tax.name}</div>
                    <div className="mt-0.5 text-xs text-muted tabular-nums">
                      {settings("tax.summary", {
                        cgst: tax.cgst,
                        sgst: tax.sgst,
                        igst: tax.igst,
                        serviceCharge: tax.serviceCharge,
                      })}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {tax.active ? (
                      <span className="status-badge status-success">{t("common.active")}</span>
                    ) : null}
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-xs"
                      aria-label={`${common("actions.edit")} ${tax.name}`}
                      onClick={() => startEdit(tax)}
                    >
                      <Pencil size={14} aria-hidden /> {common("actions.edit")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {!isLoading && !isError && !(taxes ?? []).length ? (
            <EmptyState label={common("states.empty")} />
          ) : null}
        </div>
      </section>
    </div>
  );
}
