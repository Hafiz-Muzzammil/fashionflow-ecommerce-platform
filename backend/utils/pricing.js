// Server-side pricing — the single most important security rule.
// The frontend NEVER decides a price. Checkout sends only variantIds,
// quantities and a coupon code; this module recomputes everything from the
// database + StoreSettings. Any price/total sent by the client is ignored.
//
// Usage (in routes/orders.js checkout):
//   const totals = calculateOrderTotals({ items, coupon, settings });
//   items: [{ unitPrice, costPrice, quantity }] — unitPrice read from DB.
//   coupon: { DiscountType, DiscountValue, MinimumOrderAmount, MaxDiscountAmount } | null
//   settings: { delivery_charge, free_delivery_threshold, tax_rate }
function calculateOrderTotals({ items, coupon = null, settings = {} }) {
  const deliveryCharge = Number(settings.delivery_charge ?? 200);
  const freeThreshold = Number(settings.free_delivery_threshold ?? 5000);
  const taxRate = Number(settings.tax_rate ?? 0); // percent, e.g. 0 in Pakistan for most clothing

  const subtotal = items.reduce(
    (sum, it) => sum + Number(it.unitPrice) * Number(it.quantity),
    0
  );

  let discountAmount = 0;
  if (coupon) {
    if (subtotal < Number(coupon.MinimumOrderAmount || 0)) {
      const err = new Error(`Coupon requires a minimum order of Rs ${coupon.MinimumOrderAmount}.`);
      err.status = 400;
      throw err;
    }
    if (coupon.DiscountType === 'Percentage') {
      discountAmount = (subtotal * Number(coupon.DiscountValue)) / 100;
      if (coupon.MaxDiscountAmount) discountAmount = Math.min(discountAmount, Number(coupon.MaxDiscountAmount));
    } else {
      discountAmount = Number(coupon.DiscountValue);
    }
    discountAmount = Math.min(discountAmount, subtotal); // never more than the subtotal
  }

  const afterDiscount = subtotal - discountAmount;
  const delivery = afterDiscount >= freeThreshold || afterDiscount === 0 ? 0 : deliveryCharge;
  const taxAmount = (afterDiscount * taxRate) / 100;
  const totalAmount = afterDiscount + delivery + taxAmount;

  const round = (n) => Math.round(n * 100) / 100;
  return {
    subtotal: round(subtotal),
    discountAmount: round(discountAmount),
    deliveryCharge: round(delivery),
    taxAmount: round(taxAmount),
    totalAmount: round(totalAmount),
  };
}

// Estimated gross profit for reports — only when costPrice is known.
// Returns null when any line has no cost (profit is then "unknown", not 0).
function calculateProfit(orderItems) {
  let profit = 0;
  for (const it of orderItems) {
    if (it.costPrice === null || it.costPrice === undefined) return null;
    profit += (Number(it.unitPrice) - Number(it.costPrice)) * Number(it.quantity);
  }
  return Math.round(profit * 100) / 100;
}

function generateOrderNumber(date = new Date()) {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `FF-${ymd}-${rand}`;
}

module.exports = { calculateOrderTotals, calculateProfit, generateOrderNumber };
