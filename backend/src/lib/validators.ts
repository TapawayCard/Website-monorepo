import { z } from "zod";

const RESERVED = new Set([
  "api", "u", "login", "signup", "dashboard", "admin", "about",
  "cards", "pricing", "contact", "support", "www", "app", "help",
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(30, "Username must be 30 characters or fewer")
  .regex(/^[a-z0-9_.-]+$/, "Use only letters, numbers, dot, dash or underscore")
  .refine((v) => !RESERVED.has(v), "That username is reserved");

export const signupSchema = z.object({
  fullName: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  username: usernameSchema,
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  privacyConsent: z.literal(true, {
    errorMap: () => ({ message: "You must accept the Privacy Policy and Terms to continue" }),
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Missing reset token"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

/*
  Links are rendered as <a href> on public profiles, so a "javascript:" (or
  similar) URL would run script on our domain when a visitor taps it. Only
  allow known-safe schemes; scheme-less values like "linkedin.com/in/x" are
  still accepted (the profile page prefixes https://). Browsers ignore control
  characters and whitespace inside a scheme ("java\tscript:"), so strip those
  before checking.
*/
const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel", "sms", "upi"]);
const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i;

export function hasUnsafeScheme(value: string): boolean {
  const compact = value.replace(/[\u0000-\u0020\u007f]+/g, "");
  const m = SCHEME_RE.exec(compact);
  if (!m) return false;
  const scheme = m[1].toLowerCase();
  if (SAFE_SCHEMES.has(scheme)) return false;
  // "host:port/..." (e.g. "example.com:8080") isn't a scheme.
  if (/^[a-z0-9.-]+:\d+/i.test(compact) && scheme.includes(".")) return false;
  return true;
}

const safeUrl = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !hasUnsafeScheme(v), "That link type isn't allowed - use a normal https:// link");

export const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(80),
  headline: z.string().trim().max(120).optional().or(z.literal("")),
  company: z.string().trim().max(120).optional().or(z.literal("")),
  bio: z.string().trim().max(400).optional().or(z.literal("")),
  avatarUrl: z
    .string()
    .trim()
    .max(2_000_000)
    .refine(
      (v) => v === "" || v.startsWith("data:image/") || /^https?:\/\//i.test(v),
      "Invalid image"
    )
    .optional()
    .or(z.literal("")),
  accent: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z.string().trim().max(120).email("Enter a valid contact email").optional().or(z.literal("")),
  whatsapp: z.string().trim().max(20).optional().or(z.literal("")),
  website: safeUrl(200).optional().or(z.literal("")),
  // Free text (an address) or a maps link, so only reject script-capable schemes.
  location: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => !/^(javascript|vbscript|data|file|blob):/i.test(v.replace(/[\u0000-\u0020\u007f]+/g, "")),
      "Enter an address or a https:// maps link"
    )
    .optional()
    .or(z.literal("")),
});

export const linkSchema = z.object({
  type: z.enum(["SOCIAL", "CUSTOM"]),
  platform: z.string().trim().max(40).optional().or(z.literal("")),
  label: z.string().trim().min(1, "Label required").max(60),
  url: safeUrl(400).pipe(z.string().min(1, "URL required")),
  active: z.boolean().default(true),
});

export const linksPayloadSchema = z.object({
  links: z.array(linkSchema).max(50),
});

// Only accept actual image data URLs - rejects arbitrary file types
// masquerading as an uploaded "logo" or "payment screenshot".
const imageDataUrl = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i;

export const orderItemSchema = z.object({
  cardType: z.enum(["classic", "business", "custom"]),
  // business tier: printed on the card
  printName: z.string().trim().max(80).optional().or(z.literal("")),
  printDesignation: z.string().trim().max(120).optional().or(z.literal("")),
  // business tier: uploaded company logo (compressed data URL), size-capped
  companyLogoData: z
    .string()
    .max(2_000_000)
    .refine((v) => v === "" || imageDataUrl.test(v), "Logo must be an image file")
    .optional()
    .or(z.literal("")),
  // custom tier: brief for our design team
  customNotes: z.string().trim().max(1000).optional().or(z.literal("")),
  qty: z.number().int().min(1).max(50).default(1),
});

export const createOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1, "Your cart is empty").max(20),
  // Optional discount code. Validated + repriced on the server.
  couponCode: z.string().trim().max(40).optional().or(z.literal("")),
  buyer: z.object({
    name: z.string().trim().min(1, "Name is required").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email"),
    phone: z.string().trim().min(6, "Enter a valid phone number").max(20),
  }),
  address: z.object({
    line1: z.string().trim().min(1, "Address is required").max(160),
    line2: z.string().trim().max(160).optional().or(z.literal("")),
    city: z.string().trim().min(1, "City is required").max(80),
    state: z.string().trim().min(1, "State is required").max(80),
    pincode: z.string().trim().min(4, "Enter a valid PIN code").max(12),
    country: z.string().trim().max(60).default("India"),
  }),
  consent: z.literal(true, {
    errorMap: () => ({ message: "Please accept the Terms and Privacy Policy" }),
  }),
});

// Manual UPI flow: buyer uploads a screenshot of the payment as proof, and
// our team cross-verifies it against the UPI app before confirming.
export const paymentProofSchema = z.object({
  orderId: z.string().trim().min(1),
  proofData: z
    .string()
    .min(1, "Please upload your payment screenshot")
    .max(6_000_000)
    .refine((v) => imageDataUrl.test(v), "Please upload a valid image file"),
});

// Live coupon check from the checkout page: the client sends the cart it has,
// the server reprices it and resolves the discount.
export const validateCouponSchema = z.object({
  code: z.string().trim().min(1, "Enter a coupon code").max(40),
  items: z.array(orderItemSchema).min(1, "Your cart is empty").max(20),
});

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  message: z.string().trim().min(1).max(2000),
});
