import type { AdminOrderRow } from "@/types/order";

const HEADINGS = [
  "Order #",
  "Executive",
  "Shop",
  "Location",
  "Phone",
  "Article",
  "Color",
  "Size",
  "Qty",
  "Submitted",
];

const STYLES = `
  @page { size: A4 landscape; margin: 10mm; }
  body { font: 11px sans-serif; color: #000; }
  h1 { font-size: 16px; margin: 0 0 4px; }
  p { margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #999; padding: 3px 5px; text-align: left; }
  tr { break-inside: avoid; }
`;

/** Prints the given rows from a hidden frame, so the admin page stays as it is. */
export function printOrders(rows: AdminOrderRow[], title: string, note: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);

  const doc = frame.contentDocument!;
  // Text is set with textContent, so order details can never become markup.
  const add = (parent: Element, tag: string, text?: string) => {
    const element = parent.appendChild(doc.createElement(tag));
    if (text !== undefined) element.textContent = text;
    return element;
  };

  doc.title = title;
  add(doc.head, "style", STYLES);
  add(doc.body, "h1", title);
  add(doc.body, "p", note);

  const table = add(doc.body, "table");
  const header = add(add(table, "thead"), "tr");
  for (const heading of HEADINGS) add(header, "th", heading);

  const body = add(table, "tbody");
  for (const row of rows) {
    const line = add(body, "tr");
    for (const value of [
      row.orderNumber,
      row.executiveName,
      row.shopName || row.customerName,
      row.location,
      row.phoneNumber,
      row.article,
      row.color,
      row.size,
      String(row.qty),
      new Date(row.submittedAt).toLocaleString(),
    ]) {
      add(line, "td", value || "-");
    }
  }

  const view = frame.contentWindow!;
  view.addEventListener("afterprint", () => frame.remove());
  view.focus();
  view.print();
}
