import { brandConfig } from "@restaurant-pos/brand";
import { localizedItemName, type PosCartLine } from "@restaurant-pos/pos-core";

export interface KitchenTicketInput {
  lines: PosCartLine[];
  locale: string;
  orderNumber?: string;
  tableName?: string;
  orderType?: string;
  issuedAt?: Date;
}

export interface PrintableTicket {
  lines: PosCartLine[];
  orderNumber?: string;
  tableName?: string;
  orderType?: string;
}

/**
 * Plain-text kitchen order ticket (KOT). Kitchen tickets intentionally carry
 * preparation information only — prices and payment state are never printed
 * on a kitchen ticket.
 */
export function buildKitchenTicketText({
  lines,
  locale,
  orderNumber,
  tableName,
  orderType,
  issuedAt = new Date(),
}: KitchenTicketInput): string {
  const rows = [
    brandConfig.restaurantName,
    "KITCHEN ORDER TICKET (KOT)",
    "=========================",
    `Order: ${orderNumber ?? "NOT PLACED"}`,
    `Type: ${orderType ?? "Counter"}`,
  ];
  if (tableName) rows.push(`Table: ${tableName}`);
  rows.push(`Time: ${issuedAt.toLocaleString(locale)}`, "-------------------------");
  for (const line of lines) {
    rows.push(`${line.quantity} x ${localizedItemName(line, locale)}`);
    if (line.variantName) rows.push(`  Variant: ${line.variantName}`);
    if (line.addonNames.length > 0) rows.push(`  Add-ons: ${line.addonNames.join(", ")}`);
    if (line.notes) rows.push(`  Note: ${line.notes}`);
  }
  rows.push("-------------------------", `Items: ${lines.reduce((sum, line) => sum + line.quantity, 0)}`);
  return rows.join("\n");
}

/** Opens a print-only document. Text is assigned via textContent, never HTML. */
export function printTextDocument(
  title: string,
  body: string,
  paper: "58mm" | "80mm" = "80mm",
): boolean {
  if (typeof window === "undefined") return false;
  // `noopener` makes window.open return null, which would leave an empty tab.
  // Open with a handle, detach the opener, then write a static shell and set
  // the ticket text via textContent (never as HTML).
  const win = window.open("", "_blank", "width=420,height=680");
  if (!win) return false;
  try {
    win.opener = null;
  } catch {
    // Best effort; the document content remains fully controlled below.
  }
  const width = paper === "58mm" ? "48mm" : "72mm";
  win.document.open();
  win.document.write(
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title></title>' +
      `<style>@page{size:${paper} auto;margin:4mm}` +
      "html,body{margin:0;padding:0;background:#fff;color:#000}" +
      `body{padding:4mm 0;font:12px/1.45 "Courier New",Courier,monospace}` +
      `pre{margin:0 auto;width:${width};max-width:calc(100% - 8mm);white-space:pre-wrap;word-break:break-word;text-align:left}` +
      "</style></head><body><pre></pre></body></html>",
  );
  win.document.close();
  win.document.title = title;
  const target = win.document.querySelector("pre");
  if (target) target.textContent = body;
  win.focus();
  win.print();
  return true;
}
