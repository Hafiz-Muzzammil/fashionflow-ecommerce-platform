// FashionFlow — pricing unit checks (no database needed).
// Run:  node test-pricing.js        (or: npm test)
// Verifies the server-side totals in utils/pricing.js — the same function
// checkout uses, so a failure here means checkout totals would be wrong.
const assert = require('assert');
const { calculateOrderTotals, calculateProfit, generateOrderNumber } = require('./utils/pricing');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

const settings = { delivery_charge: 200, free_delivery_threshold: 5000, tax_rate: 0 };
const welcome10 = { DiscountType: 'Percentage', DiscountValue: 10, MinimumOrderAmount: 2000, MaxDiscountAmount: 1500 };
const flat500 = { DiscountType: 'FixedAmount', DiscountValue: 500, MinimumOrderAmount: 5000, MaxDiscountAmount: null };
const eid20 = { DiscountType: 'Percentage', DiscountValue: 20, MinimumOrderAmount: 3000, MaxDiscountAmount: 3000 };

console.log('Pricing checks:');

check('Phase 1 verified case: 2999x2 + 1499, WELCOME10 -> 6747.30 free delivery', () => {
  const t = calculateOrderTotals({
    items: [{ unitPrice: 2999, quantity: 2 }, { unitPrice: 1499, quantity: 1 }],
    coupon: welcome10,
    settings,
  });
  assert.deepStrictEqual(t, { subtotal: 7497, discountAmount: 749.7, deliveryCharge: 0, taxAmount: 0, totalAmount: 6747.3 });
});

check('Fixed coupon FLAT500 on 6000 -> discount 500, total 5500 (free delivery)', () => {
  const t = calculateOrderTotals({ items: [{ unitPrice: 6000, quantity: 1 }], coupon: flat500, settings });
  assert.deepStrictEqual(t, { subtotal: 6000, discountAmount: 500, deliveryCharge: 0, taxAmount: 0, totalAmount: 5500 });
});

check('Below free-delivery threshold: 1999 -> +200 delivery = 2199', () => {
  const t = calculateOrderTotals({ items: [{ unitPrice: 1999, quantity: 1 }], coupon: null, settings });
  assert.deepStrictEqual(t, { subtotal: 1999, discountAmount: 0, deliveryCharge: 200, taxAmount: 0, totalAmount: 2199 });
});

check('Percentage cap: EID20 on 20000 -> discount capped at 3000', () => {
  const t = calculateOrderTotals({ items: [{ unitPrice: 20000, quantity: 1 }], coupon: eid20, settings });
  assert.strictEqual(t.discountAmount, 3000);
  assert.strictEqual(t.totalAmount, 17000);
});

check('Discount never exceeds subtotal: fixed 5000 on 1000 -> discount 1000', () => {
  const big = { DiscountType: 'FixedAmount', DiscountValue: 5000, MinimumOrderAmount: 0, MaxDiscountAmount: null };
  const t = calculateOrderTotals({ items: [{ unitPrice: 1000, quantity: 1 }], coupon: big, settings });
  assert.strictEqual(t.discountAmount, 1000);
  assert.strictEqual(t.deliveryCharge, 0); // nothing left to deliver after a 100% discount
  assert.strictEqual(t.totalAmount, 0);
});

check('Coupon below minimum order throws a 400 error', () => {
  assert.throws(
    () => calculateOrderTotals({ items: [{ unitPrice: 1000, quantity: 1 }], coupon: welcome10, settings }),
    (e) => e.status === 400 && /minimum order/i.test(e.message)
  );
});

check('Tax: 5% on 10000 -> tax 500, total 10500', () => {
  const t = calculateOrderTotals({
    items: [{ unitPrice: 10000, quantity: 1 }],
    coupon: null,
    settings: { delivery_charge: 200, free_delivery_threshold: 5000, tax_rate: 5 },
  });
  assert.deepStrictEqual(t, { subtotal: 10000, discountAmount: 0, deliveryCharge: 0, taxAmount: 500, totalAmount: 10500 });
});

check('Free delivery exactly at threshold: after-discount 5000 -> delivery 0', () => {
  const t = calculateOrderTotals({ items: [{ unitPrice: 5000, quantity: 1 }], coupon: null, settings });
  assert.strictEqual(t.deliveryCharge, 0);
});

check('Profit: known costs -> (2999-1500)*2 + (1499-700) = 3797', () => {
  const profit = calculateProfit([
    { unitPrice: 2999, costPrice: 1500, quantity: 2 },
    { unitPrice: 1499, costPrice: 700, quantity: 1 },
  ]);
  assert.strictEqual(profit, 3797);
});

check('Profit: any line without cost -> null (unknown, not zero)', () => {
  assert.strictEqual(
    calculateProfit([{ unitPrice: 2999, costPrice: 1500, quantity: 1 }, { unitPrice: 999, costPrice: null, quantity: 1 }]),
    null
  );
});

check('Order numbers match FF-YYYYMMDD-NNNN and are mostly unique over 1000 draws', () => {
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const n = generateOrderNumber();
    assert.match(n, /^FF-\d{8}-\d{4}$/, n);
    seen.add(n);
  }
  // 1000 draws from 9000 possible suffixes must collide sometimes (birthday
  // paradox: ~947 unique expected). Checkout guards the rest with a DB
  // uniqueness check + regenerate, so >900 is the correct bar here.
  assert.ok(seen.size > 900, `expected ~947 unique numbers, got ${seen.size}`);
});

console.log(`\nAll ${passed} pricing checks passed.`);
