/*
  Appends rows to a Google Sheet via the Sheets REST API, authenticated with a
  Google service account (signed JWT -> short-lived OAuth2 access token).

  No extra npm deps: the JWT is signed with `jose`, which the project already
  uses for auth tokens.

  If the service account env vars are not set, calls are logged and skipped, so
  signup / checkout / contact keep working end-to-end in development.

  Configure in the backend environment:
    GOOGLE_SHEETS_ID              the id from the sheet URL (the long string
                                 between /d/ and /edit)
    GOOGLE_SERVICE_ACCOUNT_EMAIL  ...@...iam.gserviceaccount.com
    GOOGLE_PRIVATE_KEY            the PEM key from the service-account JSON,
                                 e.g. "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
  ...and share the sheet with GOOGLE_SERVICE_ACCOUNT_EMAIL as an Editor.

  One-time tab + header setup:  npm run sheets:init
*/

import { SignJWT, importPKCS8 } from "jose";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";

export type SheetTab = "Registrations" | "Orders" | "PaymentProofs" | "Contact";

function config() {
  const sheetId = process.env.GOOGLE_SHEETS_ID;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  // Dashboards (Railway, etc.) usually store the key with literal "\n" - undo that.
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!sheetId || !email || !key) return null;
  return { sheetId, email, key };
}

// Access tokens are valid ~1h; reuse one until it's close to expiry.
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(email: string, key: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > now + 60) return cachedToken.value;

  const privateKey = await importPKCS8(key, "RS256");
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(email)
    .setAudience(TOKEN_URL)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

/* Low-level authorized call against this spreadsheet. `path` is appended after
   /spreadsheets/{id} (e.g. "" , ":batchUpdate", "/values/Orders!A1:append?..."). */
export async function sheetsApi(path: string, init: RequestInit = {}): Promise<Response> {
  const cfg = config();
  if (!cfg) throw new Error("Google Sheets env not configured (see backend/.env.example)");
  const token = await getAccessToken(cfg.email, cfg.key);
  return fetch(`${API_BASE}/${cfg.sheetId}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
}

/* Values are appended with USER_ENTERED so ₹ amounts and timestamps land as
   real numbers/dates. That also means a text cell starting with = + - @ would
   be parsed as a formula, so neutralise those (a leading apostrophe forces
   text and is not itself displayed by Sheets). */
function safeCell(v: string | number): string | number {
  if (typeof v === "string" && /^[=+\-@]/.test(v)) return `'${v}`;
  return v;
}

/*
  Append one row to the named tab. Fire-and-forget by design: this must never
  throw into the caller - a logging hiccup cannot be allowed to break signup,
  checkout or the contact form.
*/
export async function appendRow(tab: SheetTab, row: (string | number)[]): Promise<void> {
  if (!config()) {
    console.log(`[sheets:skipped] tab=${tab} (Google Sheets env not configured)`);
    return;
  }
  try {
    const range = encodeURIComponent(`${tab}!A1`);
    const res = await sheetsApi(
      `/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { method: "POST", body: JSON.stringify({ values: [row.map(safeCell)] }) }
    );
    if (!res.ok) console.error("[sheets:error]", res.status, await res.text());
  } catch (e) {
    console.error("[sheets:error]", e);
  }
}

const now = () => new Date().toISOString();
const rupees = (paise: number) => Math.round(paise) / 100;

// ── Typed row builders (one place that defines each tab's columns) ────────────
// Keep the column order in sync with scripts/init-sheets.ts.

export function logRegistration(u: {
  fullName: string;
  email: string;
  phone?: string | null;
  username: string;
  userId: string;
}): Promise<void> {
  return appendRow("Registrations", [
    now(),
    u.fullName,
    u.email,
    u.phone || "",
    u.username,
    u.userId,
  ]);
}

export function logOrder(o: {
  id: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  itemsSummary: string;
  totalQty: number;
  subtotalPaise: number;
  couponCode?: string | null;
  discountPaise: number;
  amountPaise: number;
  shipTo: string;
  status: string;
}): Promise<void> {
  return appendRow("Orders", [
    now(),
    o.id.slice(-8).toUpperCase(),
    o.id,
    o.buyerName,
    o.buyerEmail,
    o.buyerPhone,
    o.itemsSummary,
    o.totalQty,
    rupees(o.subtotalPaise),
    o.couponCode || "",
    rupees(o.discountPaise),
    rupees(o.amountPaise),
    o.shipTo,
    o.status,
  ]);
}

export function logPaymentProof(o: {
  id: string;
  buyerEmail: string;
  amountPaise: number;
}): Promise<void> {
  return appendRow("PaymentProofs", [
    now(),
    o.id.slice(-8).toUpperCase(),
    o.id,
    o.buyerEmail,
    rupees(o.amountPaise),
  ]);
}

export function logContact(c: {
  name: string;
  email: string;
  phone?: string | null;
  message: string;
}): Promise<void> {
  return appendRow("Contact", [now(), c.name, c.email, c.phone || "", c.message]);
}
