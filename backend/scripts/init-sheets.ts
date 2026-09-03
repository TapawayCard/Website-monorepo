/*
  One-time setup for Google Sheets logging.

  Creates the four tabs (if missing) and writes a header row to each, using the
  same service-account credentials the app uses at runtime.

  Run once after configuring the GOOGLE_* env vars:

    npm run sheets:init
*/

import "dotenv/config";
import { sheetsApi } from "../src/lib/sheets";

// Column order MUST match the row builders in src/lib/sheets.ts.
const TABS: Record<string, string[]> = {
  Registrations: ["Timestamp", "Full Name", "Email", "Phone", "Username", "User ID"],
  Orders: [
    "Timestamp",
    "Order Ref",
    "Order ID",
    "Name",
    "Email",
    "Phone",
    "Items",
    "Qty",
    "Subtotal (₹)",
    "Coupon",
    "Discount (₹)",
    "Total (₹)",
    "Ship To",
    "Status",
  ],
  PaymentProofs: ["Timestamp", "Order Ref", "Order ID", "Email", "Amount (₹)"],
  Contact: ["Timestamp", "Name", "Email", "Phone", "Message"],
};

async function main() {
  const meta = await sheetsApi("").then((r) => r.json());
  if (meta.error) throw new Error(JSON.stringify(meta.error));

  const existing = new Set<string>(
    (meta.sheets || []).map((s: any) => s.properties.title)
  );

  const toAdd = Object.keys(TABS).filter((t) => !existing.has(t));
  if (toAdd.length) {
    const res = await sheetsApi(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: toAdd.map((title) => ({ addSheet: { properties: { title } } })),
      }),
    });
    if (!res.ok) throw new Error(`addSheet failed: ${res.status} ${await res.text()}`);
    console.log(`Created tabs: ${toAdd.join(", ")}`);
  } else {
    console.log("All tabs already exist.");
  }

  for (const [title, headers] of Object.entries(TABS)) {
    const range = encodeURIComponent(`${title}!A1`);
    const res = await sheetsApi(`/values/${range}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values: [headers] }),
    });
    if (!res.ok) throw new Error(`header write failed for ${title}: ${res.status} ${await res.text()}`);
  }

  console.log("Headers written. Google Sheets logging is ready.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
