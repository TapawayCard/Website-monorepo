/*
  Coupon codes + discount logic. The BACKEND is the source of truth: the
  discount is always recomputed here from the server-priced cart, never trusted
  from the client. The checkout page asks POST /orders/validate-coupon for the
  label and amounts, so codes are never shipped to the browser.

  All money is in paise (1 rupee = 100 paise).
*/

export type Coupon = {
  code: string;
  kind: "percent" | "fixed";
  /** percent: whole percent (10 = 10% off). fixed: paise to take off. */
  value: number;
  /** Short human description shown in the UI and emails. */
  label: string;
  /** Optional gates. */
  minSubtotalPaise?: number;
  minItems?: number;
  /** Cap on the rupee value of a percentage discount. */
  maxDiscountPaise?: number;
};

// The five live coupon codes. Codes are matched case-insensitively.
export const COUPONS: Record<string, Coupon> = {
  TAPAWAY10: {
    code: "TAPAWAY10",
    kind: "percent",
    value: 10,
    label: "10% off your order",
  },
  WELCOME15: {
    code: "WELCOME15",
    kind: "percent",
    value: 15,
    label: "15% off for new customers (up to ₹150)",
    maxDiscountPaise: 15000,
  },
  FLAT100: {
    code: "FLAT100",
    kind: "fixed",
    value: 10000,
    label: "₹100 off orders over ₹400",
    minSubtotalPaise: 40000,
  },
  BULK25: {
    code: "BULK25",
    kind: "percent",
    value: 25,
    label: "25% off when you order 3 or more cards",
    minItems: 3,
  },
  FOUNDER50: {
    code: "FOUNDER50",
    kind: "percent",
    value: 50,
    label: "50% off the founder offer (up to ₹500)",
    minSubtotalPaise: 100000,
    maxDiscountPaise: 50000,
  },
};

export function normalizeCode(raw: string): string {
  return (raw || "").trim().toUpperCase().replace(/\s+/g, "");
}

export type CouponSuccess = {
  ok: true;
  code: string;
  label: string;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
};
export type CouponFailure = { ok: false; error: string };
export type CouponResult = CouponSuccess | CouponFailure;

const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

/*
  Validate a code against a server-priced cart and return the resolved amounts.
  `itemCount` is the total quantity of cards in the cart.
*/
export function applyCoupon(
  rawCode: string,
  subtotalPaise: number,
  itemCount: number
): CouponResult {
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, error: "Enter a coupon code" };

  const coupon = COUPONS[code];
  if (!coupon) return { ok: false, error: "That coupon code isn't valid" };

  if (coupon.minItems && itemCount < coupon.minItems) {
    return {
      ok: false,
      error: `${code} needs at least ${coupon.minItems} cards in your cart`,
    };
  }
  if (coupon.minSubtotalPaise && subtotalPaise < coupon.minSubtotalPaise) {
    return {
      ok: false,
      error: `${code} needs a minimum order of ${rupees(coupon.minSubtotalPaise)}`,
    };
  }

  let discountPaise =
    coupon.kind === "percent"
      ? Math.round((subtotalPaise * coupon.value) / 100)
      : coupon.value;

  if (coupon.maxDiscountPaise) {
    discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
  }
  // Never discount below zero.
  discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise));

  return {
    ok: true,
    code: coupon.code,
    label: coupon.label,
    subtotalPaise,
    discountPaise,
    totalPaise: subtotalPaise - discountPaise,
  };
}
