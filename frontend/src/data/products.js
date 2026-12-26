// Seed-like local catalogue — mirrors database/seed.sql so the storefront is
// viewable and fully testable without the backend. Phase 3 replaces this
// with API calls (GET /api/products). Images: Unsplash free URLs.
// Prices in PKR. Stock is per size x colour variant, like ProductVariants.

const SIZES = ['S', 'M', 'L', 'XL'];
const COLOURS = [
  { name: 'Black', hex: '#111111', code: 'BLK' },
  { name: 'White', hex: '#FFFFFF', code: 'WHT' },
];

const img = (id) => `https://images.unsplash.com/${id}?w=800&q=80`;

// [id, name, slug, category, price, originalPrice, costPrice, rating, reviews, flags, img1, img2, description]
const RAW = [
  [1, 'Classic White Cotton Shirt', 'classic-white-cotton-shirt', 'men', 2999, 3999, 1500, 4.8, 42, { featured: true, bestseller: true }, 'photo-1596755094514-f87e34085b2c', 'photo-1602810318383-e386cc2a3ccf', 'Premium breathable cotton shirt with a clean tailored fit. Perfect for office and casual wear.'],
  [2, 'Navy Blue Linen Shirt', 'navy-blue-linen-shirt', 'men', 3499, 4499, 1750, 4.6, 28, { featured: true, isNew: true }, 'photo-1611312449408-fcece27cdbb7', 'photo-1598033129183-c4f50c736f10', 'Lightweight linen shirt in deep navy. Keeps you cool in Pakistani summers.'],
  [3, 'Black Slim-Fit Jeans', 'black-slim-fit-jeans', 'men', 3999, 4999, 2000, 4.9, 61, { bestseller: true }, 'photo-1542272604-787c3835535d', 'photo-1541099649105-f69ad21f3246', 'Stretch denim slim-fit jeans with a modern tapered leg.'],
  [4, "Men's Charcoal Kurta", 'mens-charcoal-kurta', 'eastern', 4499, 5499, 2200, 4.7, 35, { featured: true, bestseller: true }, 'photo-1610030469983-98e550d6193c', 'photo-1592878904946-b3cd8ae243d0', "Classic charcoal kurta in soft lawn-cotton blend. Ideal for Eid and family gatherings."],
  [5, 'Olive Green Polo T-Shirt', 'olive-green-polo-tshirt', 'men', 1999, 2799, 950, 4.5, 19, { isNew: true }, 'photo-1620012253295-c15cc3e65df4', 'photo-1576566588028-4147f3842f27', 'Pique cotton polo with embroidered logo. Smart-casual essential.'],
  [6, 'Grey Winter Hoodie', 'grey-winter-hoodie', 'winter', 3299, 4299, 1600, 4.7, 47, { featured: true, isNew: true }, 'photo-1556821840-3a63f95609a7', 'photo-1522771930-78848d9293e8', 'Fleece-lined hoodie with kangaroo pocket. Warm, soft and durable.'],
  [7, 'Brown Leather Jacket', 'brown-leather-jacket', 'winter', 8999, 11999, 4500, 4.9, 23, { featured: true, bestseller: true }, 'photo-1551028719-00167b16eac5', 'photo-1591047139829-d91aecb6caea', 'Premium faux-leather biker jacket with quilted shoulders.'],
  [8, 'Sky Blue Casual T-Shirt', 'sky-blue-casual-tshirt', 'men', 1499, 1999, 700, 4.6, 54, { bestseller: true, isNew: true }, 'photo-1521572163474-6864f9cf17ab', 'photo-1618354691373-d851c5c3a990', 'Everyday crew-neck tee in soft combed cotton.'],
  [9, 'Floral Summer Dress', 'floral-summer-dress', 'women', 4999, 6499, 2400, 4.8, 38, { featured: true, bestseller: true, isNew: true }, 'photo-1572804013309-59a88b7e92f1', 'photo-1595777457583-95e059d581b8', 'Light chiffon floral dress with a flattering A-line cut.'],
  [10, 'Maroon Embroidered Kurti', 'maroon-embroidered-kurti', 'eastern', 3999, 5299, 1900, 4.7, 31, { featured: true, bestseller: true }, 'photo-1594633312681-425c7b97ccd1', 'photo-1515372039744-b8f02a3ae446', 'Elegant maroon kurti with delicate thread embroidery on the neckline.'],
  [11, 'White Chikankari Kurti', 'white-chikankari-kurti', 'eastern', 4299, 5499, 2100, 4.5, 17, { isNew: true }, 'photo-1591369822096-ffd140ec948f', 'photo-1503342217505-b0a15ec3261c', 'Classic white chikankari kurti — cool, breathable and timeless.'],
  [12, 'Teal Wrap Dress', 'teal-wrap-dress', 'women', 5499, 6999, 2700, 4.6, 22, { featured: true }, 'photo-1524504388940-b1c1722653e1', 'photo-1445205170230-053b83016050', 'Flattering wrap dress in deep teal. Office to evening in one piece.'],
  [13, 'Pink Printed Lawn 2-Piece', 'pink-printed-lawn-2piece', 'eastern', 3799, 4799, 1800, 4.8, 66, { bestseller: true, isNew: true }, 'photo-1483985988355-763728e1935b', 'photo-1441986300917-64674bd600d8', "Printed lawn shirt with matching trouser. Summer's best seller."],
  [14, 'Black Abaya Style Dress', 'black-abaya-style-dress', 'women', 5999, 7499, 2900, 4.7, 15, { isNew: true }, 'photo-1539533018447-63fcce2678e3', 'photo-1515372039744-b8f02a3ae446', 'Modest flowing dress in soft Nida fabric with subtle detailing.'],
  [15, 'Beige Knit Sweater', 'beige-knit-sweater', 'winter', 4499, 5799, 2200, 4.6, 21, { isNew: true }, 'photo-1576871337622-98d48d1cf531', 'photo-1434389677669-e08b4cac3105', 'Soft chunky-knit sweater for winter layering.'],
  [16, "Kids' Blue Denim Jacket", 'kids-blue-denim-jacket', 'kids', 2799, 3499, 1300, 4.7, 18, { featured: true, isNew: true }, 'photo-1503919545889-aef636e10ad4', 'photo-1519238263530-99bdd11df2ea', 'Fun denim jacket for boys, ages 4–10. Durable and easy to wash.'],
  [17, "Kids' Yellow Frock", 'kids-yellow-frock', 'kids', 2499, 3199, 1200, 4.9, 29, { featured: true, bestseller: true }, 'photo-1519238263530-99bdd11df2ea', 'photo-1503919545889-aef636e10ad4', 'Bright yellow frock with bow detail for girls, ages 3–8.'],
  [18, "Kids' Graphic Tee — Dino", 'kids-graphic-tee-dino', 'kids', 999, 1499, 450, 4.8, 73, { bestseller: true, isNew: true }, 'photo-1620799140408-edc6dcb6d633', 'photo-1521572163474-6864f9cf17ab', 'Soft cotton dinosaur graphic tee. Kids love it, parents love the price.'],
  [19, "Men's Formal Blazer", 'mens-formal-blazer', 'men', 9999, 12999, 5000, 4.8, 12, { featured: true }, 'photo-1594938298603-c8148c4dae35', 'photo-1507679799987-c73779587ccf', 'Sharp single-breasted blazer for weddings and office.'],
  [20, "Women's Skinny Jeans", 'womens-skinny-jeans', 'women', 3499, 4499, 1700, 4.5, 33, { bestseller: true }, 'photo-1541099649105-f69ad21f3246', 'photo-1542272604-787c3835535d', 'High-rise stretch skinny jeans in dark wash.'],
  [21, 'Mustard Winter Shawl', 'mustard-winter-shawl', 'winter', 1999, 2999, 950, 4.6, 14, { isNew: true }, 'photo-1601924994987-69e26d50dc26', 'photo-1434389677669-e08b4cac3105', 'Warm wool-blend shawl with a woven border.'],
  [22, 'Red Party Gown', 'red-party-gown', 'women', 11999, 14999, 6000, 4.9, 9, { featured: true }, 'photo-1595777457583-95e059d581b8', 'photo-1572804013309-59a88b7e92f1', 'Elegant floor-length gown for weddings and parties.'],
  [23, 'Checked Casual Shirt', 'checked-casual-shirt', 'men', 2799, 3599, 1350, 4.5, 26, { isNew: true }, 'photo-1598033129183-c4f50c736f10', 'photo-1602810318383-e386cc2a3ccf', 'Red and white checked shirt in soft brushed cotton.'],
  [24, 'Navy Track Pants', 'navy-track-pants', 'men', 2299, 2999, 1100, 4.6, 30, { bestseller: true }, 'photo-1552902865-b72c031ac5ea', 'photo-1591047139829-d91aecb6caea', 'Comfortable track pants with side pockets and drawstring waist.'],
];

function buildVariants(p) {
  const variants = [];
  COLOURS.forEach((c) => {
    SIZES.forEach((s, i) => {
      // Deterministic varied stock (mirrors seed.sql formula), a few low/out.
      let stock = ((p.id * 7 + (i + 1) * 3 + c.name.length) % 20) + 3;
      if (p.id === 7 && s === 'S' && c.name === 'White') stock = 0;
      if (p.id === 9 && s === 'XL' && c.name === 'Black') stock = 2;
      variants.push({
        id: `${p.id}-${c.code}-${s}`,
        size: s,
        colour: c.name,
        hex: c.hex,
        sku: `FF-${String(p.id).padStart(3, '0')}-${c.code}-${s}`,
        price: p.price,
        stock,
      });
    });
  });
  return variants;
}

export const products = RAW.map(([id, name, slug, category, price, originalPrice, costPrice, rating, reviews, flags, img1, img2, description]) => {
  const p = { id, name, slug, category, price, originalPrice, costPrice, rating, reviews, description, images: [img(img1), img(img2)], ...flags };
  p.variants = buildVariants(p);
  p.stock = p.variants.reduce((s, v) => s + v.stock, 0);
  return p;
});

export const categories = [
  { slug: 'men', name: 'Men', image: img('photo-1611312449408-fcece27cdbb7') },
  { slug: 'women', name: 'Women', image: img('photo-1524504388940-b1c1722653e1') },
  { slug: 'kids', name: 'Kids', image: img('photo-1503919545889-aef636e10ad4') },
  { slug: 'winter', name: 'Winter Wear', image: img('photo-1551028719-00167b16eac5') },
  { slug: 'eastern', name: 'Eastern Wear', image: img('photo-1610030469983-98e550d6193c') },
  { slug: 'sale', name: 'Sale', image: img('photo-1441986300917-64674bd600d8') },
];

// Coupons — mirrors database/seed.sql (validated server-side in Phase 5).
export const coupons = [
  { code: 'WELCOME10', type: 'Percentage', value: 10, minOrder: 2000, maxDiscount: 1500 },
  { code: 'FLAT500', type: 'FixedAmount', value: 500, minOrder: 5000, maxDiscount: null },
  { code: 'EID20', type: 'Percentage', value: 20, minOrder: 3000, maxDiscount: 3000 },
];

export const storeSettings = {
  deliveryCharge: 200,
  freeDeliveryThreshold: 5000,
  currency: 'PKR',
};

// Demo-mode fallback identities (API down only). NO passwords are shipped in
// the frontend bundle: in demo mode these emails log in with any password
// against sample data on this device only — they never touch the real store.
// Real passwords live only as bcrypt hashes in the database (Users table).
export const demoUsers = [
  { email: 'admin@fashionflow.pk', name: 'FashionFlow Admin', role: 'Super Admin' },
  { email: 'manager@fashionflow.pk', name: 'Ayesha Khan', role: 'Store Manager' },
  { email: 'inventory@fashionflow.pk', name: 'Bilal Ahmed', role: 'Inventory Manager' },
  { email: 'orders@fashionflow.pk', name: 'Sara Malik', role: 'Order Manager' },
  { email: 'support@fashionflow.pk', name: 'Usman Ali', role: 'Customer Support' },
  { email: 'customer@fashionflow.pk', name: 'Demo Customer', role: 'Customer' },
];

// Sample orders (mirrors seed.sql) — the admin dashboard computes its stats
// FROM this array in Phase 1; Phase 4 replaces it with GET /api/admin/dashboard.
export const seedOrders = [
  { id: 1, number: 'FF-20261201-0001', customer: 'Demo Customer', city: 'Lahore', total: 5998, status: 'Delivered', payment: 'COD', paymentStatus: 'Paid', date: '2026-12-01', items: [{ productId: 1, name: 'Classic White Cotton Shirt', size: 'M', colour: 'Black', price: 2999, cost: 1500, qty: 2 }] },
  { id: 2, number: 'FF-20261205-0002', customer: 'Fatima Noor', city: 'Karachi', total: 4699, status: 'Shipped', payment: 'COD', paymentStatus: 'Pending', date: '2026-12-05', items: [{ productId: 9, name: 'Floral Summer Dress', size: 'S', colour: 'White', price: 4999, cost: 2400, qty: 1 }] },
  { id: 3, number: 'FF-20261210-0003', customer: 'Ahmed Raza', city: 'Islamabad', total: 4199, status: 'Pending', payment: 'COD', paymentStatus: 'Pending', date: '2026-12-10', items: [{ productId: 3, name: 'Black Slim-Fit Jeans', size: 'L', colour: 'Black', price: 3999, cost: 2000, qty: 1 }] },
  { id: 4, number: 'FF-20261203-0004', customer: 'Maryam Siddiqui', city: 'Lahore', total: 6298, status: 'Delivered', payment: 'COD', paymentStatus: 'Paid', date: '2026-12-03', items: [{ productId: 13, name: 'Pink Printed Lawn 2-Piece', size: 'M', colour: 'White', price: 3799, cost: 1800, qty: 1 }, { productId: 17, name: "Kids' Yellow Frock", size: 'S', colour: 'Black', price: 2499, cost: 1200, qty: 1 }] },
];

export const formatPKR = (n) => `Rs ${Number(n).toLocaleString('en-PK')}`;
