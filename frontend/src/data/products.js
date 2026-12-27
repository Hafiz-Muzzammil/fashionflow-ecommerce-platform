// Seed-like local catalogue — mirrors database/seed.sql so the storefront is
// viewable and fully testable without the backend. Phase 3 replaces this
// with API calls (GET /api/products). Images: Unsplash free URLs.
// Prices in PKR. Stock is per size x colour variant, like ProductVariants.

const SIZES = ['S', 'M', 'L', 'XL'];
const COLOURS = [
  { name: 'Black', hex: '#111111', code: 'BLK' },
  { name: 'White', hex: '#FFFFFF', code: 'WHT' },
];

const img = (url) => url; // full image URLs, modest Pakistani-brand style

// [id, name, slug, category, price, originalPrice, costPrice, rating, reviews, flags, img1, img2, description]
const RAW = [
  [1, 'Classic White Cotton Shirt', 'classic-white-cotton-shirt', 'men', 2999, 3999, 1500, 4.8, 42, { featured: true, bestseller: true }, 'https://www.climberbc.com/wp-content/uploads/2026/06/8201084C051Y000CW00112-1-scaled.jpg', 'https://www.yok.co.in/cdn/shop/files/0W2A3905.jpg?v=1720867363&width=1946', 'Premium breathable cotton shirt with a clean tailored fit. Perfect for office and casual wear.'],
  [2, 'Navy Blue Linen Shirt', 'navy-blue-linen-shirt', 'men', 3499, 4499, 1750, 4.6, 28, { featured: true, isNew: true }, 'https://i.ebayimg.com/images/g/JicAAOSwJINkfx5O/s-l1600.jpg', 'https://img.alicdn.com/i2/1826692385/O1CN01LrvOku1TUNKomTFqs_!!1826692385.png', 'Lightweight linen shirt in deep navy. Keeps you cool in Pakistani summers.'],
  [3, 'Black Slim-Fit Jeans', 'black-slim-fit-jeans', 'men', 3999, 4999, 2000, 4.9, 61, { bestseller: true }, 'https://cf.cjdropshipping.com/c7a8518e-6598-4914-8430-917e80039af0.jpg', 'https://diners.com.pk/cdn/shop/files/BJ3315-BLACK-03_800x.webp?v=1768912563', 'Stretch denim slim-fit jeans with a modern tapered leg.'],
  [4, "Men's Charcoal Kurta", 'mens-charcoal-kurta', 'eastern-wear', 4499, 5499, 2200, 4.7, 35, { featured: true, bestseller: true }, 'https://gwdhaka.com/cdn/shop/files/59_70d88960-5987-40f2-bb98-c519b7fba07a.png?v=1740763239&width=1646', 'https://zellbury.com/cdn/shop/files/MSKE250012_1.jpg?v=1747296553&width=1024', "Classic charcoal kurta in soft lawn-cotton blend. Ideal for Eid and family gatherings."],
  [5, 'Olive Green Polo T-Shirt', 'olive-green-polo-tshirt', 'men', 1999, 2799, 950, 4.5, 19, { isNew: true }, 'https://focusclothing.pk/cdn/shop/files/71.2.jpg?v=1778649110&width=800', 'https://ssl.ssl-images-jan.com/uploader/7b255e91598118d61995d63295d3f99a399d597c7be69d57f2994dd90894f60e.jpg', 'Pique cotton polo with embroidered logo. Smart-casual essential.'],
  [6, 'Grey Winter Hoodie', 'grey-winter-hoodie', 'winter-wear', 3299, 4299, 1600, 4.7, 47, { featured: true, isNew: true }, 'https://s13emagst.akamaized.net/products/73584/73583317/images/res_47783c9b422fbbde61b2c3c23a4905c4.jpg', 'https://cf.cjdropshipping.com/quick/product/9110dc77-7792-4b01-839d-6ad94449c66a.jpg', 'Fleece-lined hoodie with kangaroo pocket. Warm, soft and durable.'],
  [7, 'Brown Leather Jacket', 'brown-leather-jacket', 'winter-wear', 8999, 11999, 4500, 4.9, 23, { featured: true, bestseller: true }, 'https://distressedjackets.com/cdn/shop/files/BrownBrunoMen_sLeatherJacket_1.jpg?v=1696074250&width=720', 'https://i.pinimg.com/originals/46/24/18/4624184ffc3f9ded8a2822cd361a24db.jpg', 'Premium faux-leather biker jacket with quilted shoulders.'],
  [8, 'Sky Blue Casual T-Shirt', 'sky-blue-casual-tshirt', 'men', 1499, 1999, 700, 4.6, 54, { bestseller: true, isNew: true }, 'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/17025538/2022/7/8/9ae57424-48ed-43b0-a38c-96d6c9d910571657263333611-WROGN-Men-Tshirts-9661657263333133-3.jpg', 'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/25957958/2023/11/20/0ab08dc9-8be8-4201-bd96-9c08eea463541700494060707BewakoofMenBlueT-shirt1.jpg', 'Everyday crew-neck tee in soft combed cotton.'],
  [9, 'Floral Modest Maxi Dress', 'floral-summer-dress', 'women', 4999, 6499, 2400, 4.8, 38, { featured: true, bestseller: true, isNew: true }, 'https://ayseguzelfashion.com/cdn/shop/files/floral-2.png?v=1789808194&width=1000', 'https://www.darrazan.com/cdn/shop/files/Gemini_Generated_Image_3vi7q13vi7q13vi7.png?v=1784474520&width=1000', 'Light chiffon floral dress with a flattering A-line cut.'],
  [10, 'Maroon Embroidered Kurti', 'maroon-embroidered-kurti', 'eastern-wear', 3999, 5299, 1900, 4.7, 31, { featured: true, bestseller: true }, 'https://salwarmahal.com/cdn/shop/files/kurtidesignslongonline.jpg?v=1715576312&width=1946', 'https://salwarmahal.com/cdn/shop/files/maroonkurtawithstraightpantsindubai.webp?v=1694621683&width=713', 'Elegant maroon kurti with delicate thread embroidery on the neckline.'],
  [11, 'White Chikankari Kurti', 'white-chikankari-kurti', 'eastern-wear', 4299, 5499, 2100, 4.5, 17, { isNew: true }, 'https://sanaullastore.com/cdn/shop/files/lakhany-pret-classic-white-collection-2021-lsm-2099-_4.jpg?v=1756639993&width=720', 'https://khatepoesh.com/cdn/shop/files/19a_1800x1800.jpg?v=1784734938', 'Classic white chikankari kurti — cool, breathable and timeless.'],
  [12, 'Teal Modest Long Dress', 'teal-wrap-dress', 'women', 5499, 6999, 2700, 4.6, 22, { featured: true }, 'https://cdn.dsmcdn.com/ty1670/prod/QC/20250428/12/9fb86d84-a0f5-301d-ba49-a3e8c8a0c16f/1_org_zoom.jpg', 'https://media.6media.me/media/catalog/product/cache/e051e343fbed6099e8c148bd11733e32/c/d/cdmsty8113999354305-1.jpg', 'Flattering wrap dress in deep teal. Office to evening in one piece.'],
  [13, 'Pink Printed Lawn 2-Piece', 'pink-printed-lawn-2piece', 'eastern-wear', 3799, 4799, 1800, 4.8, 66, { bestseller: true, isNew: true }, 'https://saya.pk/cdn/shop/files/25222-01A-1thumbnail_c817961e-4f7b-4d67-b3b2-201611fde10a.jpg?v=1784008546', 'https://chasevalue.pk/cdn/shop/files/3_1_3c849bd8-9bdc-4e08-a92d-33f1251be7df_1000x.jpg?v=1721912181', "Printed lawn shirt with matching trouser. Summer's best seller."],
  [14, 'Black Abaya Style Dress', 'black-abaya-style-dress', 'women', 5999, 7499, 2900, 4.7, 15, { isNew: true }, 'https://mlameh.com/cdn/shop/files/B088_5.jpg?v=1739906982&width=1500', 'https://hijabi.pk/cdn/shop/files/universal_upscale_0_acd717f6-459d-4b55-b0bb-ad67a1a45bc3_0.jpg?v=1767177443&width=1000', 'Modest flowing dress in soft Nida fabric with subtle detailing.'],
  [15, 'Beige Knit Sweater', 'beige-knit-sweater', 'winter-wear', 4499, 5799, 2200, 4.6, 21, { isNew: true }, 'https://www.dfmoda.com/cdn/shop/files/3_7fb94cc3-127e-4087-8cf8-6e14a7451bf5.png?v=1771839635&width=600', 'https://hicabistan.com/wp-content/uploads/2026/09/genis-kol-ribanali-triko-tunik-bej-tunik-fixay-823774-20-B.jpg', 'Soft chunky-knit sweater for winter layering.'],
  [16, "Kids' Blue Denim Jacket", 'kids-blue-denim-jacket', 'kids', 2799, 3499, 1300, 4.7, 18, { featured: true, isNew: true }, 'https://www.acecart.pk/cdn/shop/files/26-4_edfa1624-a292-4a9c-b60a-33a59e219346.jpg?v=1730558016', 'https://chasevalue.pk/cdn/shop/files/DSC02168_d210774f-fcb5-416b-9776-756262de8485_1000x.jpg?v=1762426699', 'Fun denim jacket for boys, ages 4–10. Durable and easy to wash.'],
  [17, "Kids' Yellow Frock", 'kids-yellow-frock', 'kids', 2499, 3199, 1200, 4.9, 29, { featured: true, bestseller: true }, 'https://eminent.pk/cdn/shop/files/DSC01429_800x.jpg?v=1766217747', 'https://www.sanas.pk/cdn/shop/products/2021-6-28__0004__50A2451-CC.jpg?v=1737021350&width=600', 'Bright yellow frock with bow detail for girls, ages 3–8.'],
  [18, "Kids' Graphic Tee — Dino", 'kids-graphic-tee-dino', 'kids', 999, 1499, 450, 4.8, 73, { bestseller: true, isNew: true }, 'https://i.pinimg.com/originals/47/cf/85/47cf85d4f56b693ce8861cf1fb282a5f.png', 'https://urbankulcha.com/wp-content/uploads/2024/06/Dinosaur.jpg', 'Soft cotton dinosaur graphic tee. Kids love it, parents love the price.'],
  [19, "Men's Formal Blazer", 'mens-formal-blazer', 'men', 9999, 12999, 5000, 4.8, 12, { featured: true }, 'https://chasevalue.pk/cdn/shop/files/DSC6346_800x.jpg?v=1761218488', 'https://royaltag.com.pk/cdn/shop/files/H8A4964copy.jpg?v=1742623894', 'Sharp single-breasted blazer for weddings and office.'],
  [20, "Women's Dark Blue Jeans", 'womens-skinny-jeans', 'women', 3499, 4499, 1700, 4.5, 33, { bestseller: true }, 'https://nanahijab.com/cdn/shop/files/Hijabi_model_in_deep_indigo_jeans-3.png?v=1795430697&width=1024', 'https://fns.modanisa.com/r/pro2/2022/11/15/n--8546219-4.jpg', 'High-rise stretch skinny jeans in dark wash.'],
  [21, 'Mustard Winter Shawl', 'mustard-winter-shawl', 'winter-wear', 1999, 2999, 950, 4.6, 14, { isNew: true }, 'https://pk.khaadi.com/dw/image/v2/BJTG_PRD/on/demandware.static/-/Sites-khaadi-master-catalog/default/dwef184314/images/hi-res/2-26-413-c-f1_multi_6.jpg?sw=800&sh=1200', 'https://hijabi.pk/cdn/shop/files/04_7329d839-54b4-4912-a954-3fc7613d3acc.jpg?v=1764137332&width=1080', 'Warm wool-blend shawl with a woven border.'],
  [22, 'Red Modest Party Maxi', 'red-party-gown', 'women', 11999, 14999, 6000, 4.9, 9, { featured: true }, 'https://cdn.dsmcdn.com/ty1813/prod/QC_PREP/20260120/15/9739363e-edb0-3405-85ba-0289a9bd85a2/1_org_zoom.jpg', 'https://cdn.dsmcdn.com/ty1594/prod/QC/20241029/17/5eec90da-281a-3480-a954-57c8cc971d00/1_org_zoom.jpg', 'Elegant floor-length gown for weddings and parties.'],
  [23, 'Checked Casual Shirt', 'checked-casual-shirt', 'men', 2799, 3599, 1350, 4.5, 26, { isNew: true }, 'https://jdcstore.com/cdn/shop/files/0W2A5945.jpg?v=1762429554&width=800', 'https://cdn.shopify.com/s/files/1/0589/9268/9284/files/88A7300.jpg?v=1697705303&width=800', 'Red and white checked shirt in soft brushed cotton.'],
  [24, 'Navy Track Pants', 'navy-track-pants', 'men', 2299, 2999, 1100, 4.6, 30, { bestseller: true }, 'https://www.macroworld.in/cdn/shop/files/2_337_14.jpg?v=1771391568&width=3840', 'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/29954917/2024/6/13/72744146-8cf8-4beb-92c1-906be6616f141718252737147TrackPants1.jpg', 'Comfortable track pants with side pockets and drawstring waist.'],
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
  { slug: 'men', name: 'Men', image: img('https://chasevalue.pk/cdn/shop/files/DSC6346_800x.jpg?v=1761218488') },
  { slug: 'women', name: 'Women', image: img('https://salwarmahal.com/cdn/shop/files/kurtidesignslongonline.jpg?v=1715576312&width=1946') },
  { slug: 'kids', name: 'Kids', image: img('https://www.acecart.pk/cdn/shop/files/26-4_edfa1624-a292-4a9c-b60a-33a59e219346.jpg?v=1730558016') },
  { slug: 'winter-wear', name: 'Winter Wear', image: img('https://s13emagst.akamaized.net/products/73584/73583317/images/res_47783c9b422fbbde61b2c3c23a4905c4.jpg') },
  { slug: 'eastern-wear', name: 'Eastern Wear', image: img('https://gwdhaka.com/cdn/shop/files/59_70d88960-5987-40f2-bb98-c519b7fba07a.png?v=1740763239&width=1646') },
  { slug: 'sale', name: 'Sale', image: img('https://chasevalue.pk/cdn/shop/files/3_1_3c849bd8-9bdc-4e08-a92d-33f1251be7df_1000x.jpg?v=1721912181') },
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
  { id: 2, number: 'FF-20261205-0002', customer: 'Fatima Noor', city: 'Karachi', total: 4699, status: 'Shipped', payment: 'COD', paymentStatus: 'Pending', date: '2026-12-05', items: [{ productId: 9, name: 'Floral Modest Maxi Dress', size: 'S', colour: 'White', price: 4999, cost: 2400, qty: 1 }] },
  { id: 3, number: 'FF-20261210-0003', customer: 'Ahmed Raza', city: 'Islamabad', total: 4199, status: 'Pending', payment: 'COD', paymentStatus: 'Pending', date: '2026-12-10', items: [{ productId: 3, name: 'Black Slim-Fit Jeans', size: 'L', colour: 'Black', price: 3999, cost: 2000, qty: 1 }] },
  { id: 4, number: 'FF-20261203-0004', customer: 'Maryam Siddiqui', city: 'Lahore', total: 6298, status: 'Delivered', payment: 'COD', paymentStatus: 'Paid', date: '2026-12-03', items: [{ productId: 13, name: 'Pink Printed Lawn 2-Piece', size: 'M', colour: 'White', price: 3799, cost: 1800, qty: 1 }, { productId: 17, name: "Kids' Yellow Frock", size: 'S', colour: 'Black', price: 2499, cost: 1200, qty: 1 }] },
];

export const formatPKR = (n) => `Rs ${Number(n).toLocaleString('en-PK')}`;
