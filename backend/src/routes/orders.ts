import { Router } from "express";
import { prisma } from "../lib/prisma";
import {
  createOrderSchema,
  paymentProofSchema,
  validateCouponSchema,
} from "../lib/validators";
import { priceCartPaise, CATALOG, UPI_ID, type OrderItem } from "../lib/catalog";
import { applyCoupon } from "../lib/coupons";
import { logOrder, logPaymentProof } from "../lib/sheets";
import { sendMail, notifyEmail, type MailAttachment } from "../lib/mail";
import { escapeHtml } from "../lib/html";
import { ah } from "../lib/asyncHandler";
import { limits } from "../lib/rateLimit";
import { resolveSession } from "../middleware/auth";

const countItems = (items: { qty?: number }[]) =>
  items.reduce((n, it) => n + (it.qty || 1), 0);

export const ordersRouter = Router();

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

// Only accept the image types we know how to name/attach - rejects arbitrary
// file types masquerading as a "logo" or "payment screenshot".
function parseImageDataUrl(dataUrl: string): { mime: string; base64: string } | null {
  const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  if (!(mime in MIME_EXT)) return null;
  return { mime, base64: m[2] };
}

/* Builds the <li> lines for the order items list, and pulls out any uploaded
   company logos as attachments so they actually show up in the email
   (data: URIs in the HTML body get stripped by most mail clients). */
function buildOrderItems(items: any[]): { linesHtml: string; attachments: MailAttachment[] } {
  const attachments: MailAttachment[] = [];
  const linesHtml = items
    .map((it, i) => {
      const card = CATALOG.cards[it.cardType]?.name ?? it.cardType;
      const bits = [
        it.printName ? `Name: ${escapeHtml(it.printName)}` : null,
        it.printDesignation ? `Designation: ${escapeHtml(it.printDesignation)}` : null,
        it.customNotes ? `Brief: ${escapeHtml(it.customNotes)}` : null,
      ].filter(Boolean);

      const parsed = it.companyLogoData ? parseImageDataUrl(it.companyLogoData) : null;
      if (parsed) {
        const filename = `company-logo-${i + 1}.${MIME_EXT[parsed.mime] || "png"}`;
        attachments.push({ filename, content: parsed.base64, encoding: "base64" });
        bits.push(`Company logo attached (${filename})`);
      } else if (it.companyLogoData) {
        bits.push("Company logo included");
      }

      const bitsText = bits.length ? " (" + bits.join(", ") + ")" : "";
      return `<li>${card} x${it.qty || 1}${bitsText}</li>`;
    })
    .join("");
  return { linesHtml, attachments };
}

/* Live coupon check for the checkout page. The client sends the cart it has;
   we reprice it here and resolve the discount so the UI can show the new
   total before the order is created. */
ordersRouter.post("/validate-coupon", limits.coupon, (req, res) => {
  const parsed = validateCouponSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { code, items } = parsed.data;

  let subtotalPaise: number;
  try {
    subtotalPaise = priceCartPaise(items as OrderItem[]);
  } catch {
    return res.status(400).json({ error: "Invalid item in cart" });
  }
  if (subtotalPaise <= 0) return res.status(400).json({ error: "Cart total is invalid" });

  const result = applyCoupon(code, subtotalPaise, countItems(items));
  if (!result.ok) return res.status(400).json({ error: result.error });

  return res.json(result);
});

/* Create an order (guest or logged-in). Payment is manual UPI: the buyer
   pays UPI_ID directly and then uploads a screenshot as proof. */
ordersRouter.post("/", limits.createOrder, ah(async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { items, buyer, address, couponCode } = parsed.data;

  let subtotalPaise: number;
  try {
    subtotalPaise = priceCartPaise(items as OrderItem[]);
  } catch {
    return res.status(400).json({ error: "Invalid item in cart" });
  }
  if (subtotalPaise <= 0) return res.status(400).json({ error: "Cart total is invalid" });

  // Re-validate the coupon server-side and recompute the discount - never
  // trust an amount or a "still valid" claim from the client.
  let discountPaise = 0;
  let appliedCoupon: string | null = null;
  if (couponCode && couponCode.trim()) {
    const result = applyCoupon(couponCode, subtotalPaise, countItems(items));
    if (!result.ok) return res.status(400).json({ error: result.error });
    discountPaise = result.discountPaise;
    appliedCoupon = result.code;
  }
  const amountPaise = subtotalPaise - discountPaise;

  // Guest checkout is allowed; if the buyer is logged in, attach the order to
  // their account. A missing/expired token just means a guest order.
  const session = await resolveSession(req).catch(() => null);

  const order = await prisma.cardOrder.create({
    data: {
      items: items as any,
      subtotalPaise,
      discountPaise,
      couponCode: appliedCoupon,
      amountPaise,
      currency: "INR",
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: buyer.phone,
      addressLine1: address.line1,
      addressLine2: address.line2 || null,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      country: address.country || "India",
      privacyConsent: true,
      status: "PENDING",
      userId: session?.userId ?? null,
    },
  });

  // Log the order to the Google Sheet (best-effort, never blocks the response).
  const itemsSummary = items
    .map((it) => `${CATALOG.cards[it.cardType]?.name ?? it.cardType} x${it.qty || 1}`)
    .join("; ");
  const shipTo = `${address.line1}${address.line2 ? ", " + address.line2 : ""}, ${address.city}, ${address.state} ${address.pincode}, ${address.country || "India"}`;
  void logOrder({
    id: order.id,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    buyerPhone: buyer.phone,
    itemsSummary,
    totalQty: countItems(items),
    subtotalPaise,
    couponCode: appliedCoupon,
    discountPaise,
    amountPaise,
    shipTo,
    status: "PENDING",
  }).catch((e) => console.error("[sheets order]", e));

  return res.json({
    orderId: order.id,
    subtotalPaise,
    discountPaise,
    couponCode: appliedCoupon,
    amountPaise,
    currency: "INR",
    upiId: UPI_ID,
  });
}));

/* Buyer uploads a screenshot of the UPI payment. We store it and email it to
   our team (with the order details) so they can cross-verify and confirm. */
ordersRouter.post("/payment-proof", limits.paymentProof, ah(async (req, res) => {
  const parsed = paymentProofSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { orderId, proofData } = parsed.data;
  if (!parseImageDataUrl(proofData)) {
    return res.status(400).json({ error: "Please upload a valid image file" });
  }

  const order = await prisma.cardOrder.findUnique({
    where: { id: orderId },
    select: { id: true, paymentProofSubmittedAt: true },
  });
  if (!order) return res.status(404).json({ error: "Order not found" });

  // Proof is accepted once per order. A repeat (double-click, retry, refresh)
  // gets the same success response but doesn't overwrite the screenshot or
  // re-send the order emails - otherwise this endpoint could be replayed to
  // spam the buyer address and our inbox.
  if (order.paymentProofSubmittedAt) {
    return res.json({ ok: true, orderId, alreadySubmitted: true });
  }

  // Conditional update so two simultaneous uploads can't both "win" and both
  // send emails.
  const claimed = await prisma.cardOrder.updateMany({
    where: { id: orderId, paymentProofSubmittedAt: null },
    data: { paymentProofData: proofData, paymentProofSubmittedAt: new Date() },
  });
  if (claimed.count === 0) {
    return res.json({ ok: true, orderId, alreadySubmitted: true });
  }
  const updated = await prisma.cardOrder.findUniqueOrThrow({ where: { id: orderId } });

  // Fire off emails (do not block the response on delivery).
  void sendOrderEmails(updated).catch((e) => console.error("[order emails]", e));

  void logPaymentProof({
    id: updated.id,
    buyerEmail: updated.buyerEmail,
    amountPaise: updated.amountPaise,
  }).catch((e) => console.error("[sheets payment proof]", e));

  return res.json({ ok: true, orderId });
}));

/* Minimal, non-personal order summary for the checkout success page, so it
   shows verified amounts instead of whatever is in its URL. The order id is
   an unguessable cuid and works like a receipt link; no name, email, phone
   or address is returned. */
ordersRouter.get("/:id/summary", limits.orderSummary, ah(async (req, res) => {
  const id = String(req.params.id || "");
  if (!/^[a-z0-9]{16,40}$/i.test(id)) {
    return res.status(404).json({ error: "Order not found", code: "ORDER_NOT_FOUND" });
  }
  const order = await prisma.cardOrder.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      amountPaise: true,
      subtotalPaise: true,
      discountPaise: true,
      couponCode: true,
      paymentProofSubmittedAt: true,
      createdAt: true,
    },
  });
  if (!order) return res.status(404).json({ error: "Order not found", code: "ORDER_NOT_FOUND" });
  return res.json({
    ref: order.id.slice(-8).toUpperCase(),
    status: order.status,
    amountPaise: order.amountPaise,
    subtotalPaise: order.subtotalPaise,
    discountPaise: order.discountPaise,
    couponCode: order.couponCode,
    proofReceived: Boolean(order.paymentProofSubmittedAt),
    createdAt: order.createdAt,
  });
}));

async function sendOrderEmails(order: any) {
  const items: any[] = Array.isArray(order.items) ? order.items : [];
  const { linesHtml, attachments } = buildOrderItems(items);
  const address = escapeHtml(
    `${order.addressLine1}${order.addressLine2 ? ", " + order.addressLine2 : ""}, ${order.city}, ${order.state} ${order.pincode}, ${order.country}`
  );
  const buyerName = escapeHtml(order.buyerName);
  const buyerEmail = escapeHtml(order.buyerEmail);
  const buyerPhone = escapeHtml(order.buyerPhone);
  const subtotalPaise = order.subtotalPaise ?? order.amountPaise;
  const discountPaise = order.discountPaise ?? 0;
  const total = rupees(order.amountPaise);
  const ref = order.id.slice(-8).toUpperCase();

  // Only break the total into subtotal / discount / total lines when a coupon
  // was actually applied; otherwise keep the single-line total as before.
  const totalsHtml =
    discountPaise > 0
      ? `<strong>Subtotal:</strong> ${rupees(subtotalPaise)}<br/>
         <strong>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ""}:</strong> -${rupees(discountPaise)}<br/>
         <strong>Total:</strong> ${total}`
      : `<strong>Total:</strong> ${total}`;

  await sendMail({
    to: order.buyerEmail,
    subject: `We've received your TapAwayCards order (#${ref})`,
    html: `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
        <h2 style="color:#1e7bb4">Thank you, ${buyerName}!</h2>
        <p>We've received your order and payment screenshot. Our team is verifying the
           payment now and will confirm by email shortly - production starts right after.</p>
        <p><strong>Order:</strong> #${ref}<br/>
           ${totalsHtml}</p>
        <p><strong>Items</strong></p>
        <ul>${linesHtml}</ul>
        <p><strong>Shipping to</strong><br/>${address}</p>
        <p style="color:#667">Estimated delivery: 5 to 10 business days after confirmation.</p>
        <p style="color:#99a">Tap once. Connect instantly. Stay updated forever.<br/>TapAwayCards</p>
      </div>`,
    attachments,
  });

  const proof = parseImageDataUrl(order.paymentProofData || "");
  const proofAttachments = [...attachments];
  if (proof) {
    proofAttachments.push({
      filename: `payment-proof.${MIME_EXT[proof.mime] || "jpg"}`,
      content: proof.base64,
      encoding: "base64",
    });
  }

  await sendMail({
    to: notifyEmail(),
    subject: `New order #${ref} from ${order.buyerName} - verify payment`,
    html: `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:560px">
        <h2>New TapAwayCards order - payment proof attached</h2>
        <p>Order <strong>#${ref}</strong> has been placed for <strong>${buyerName}</strong>.
           Please check the attached payment screenshot against the UPI app for <strong>${UPI_ID}</strong>
           before starting production.</p>
        <p><strong>Deliver to:</strong> ${address}</p>
        <p><strong>Contact:</strong> ${buyerEmail} · ${buyerPhone}</p>
        <p>${totalsHtml}</p>
        <p><strong>Items</strong></p>
        <ul>${linesHtml}</ul>
      </div>`,
    attachments: proofAttachments,
  });
}
