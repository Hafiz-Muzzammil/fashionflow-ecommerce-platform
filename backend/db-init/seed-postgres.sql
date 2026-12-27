-- ============================================================================
-- FashionFlow — Seed Data, PostgreSQL (demo / development only)
-- Run AFTER schema-postgres.sql on a fresh database, e.g.:
--   psql "$DATABASE_URL" -f database/seed-postgres.sql
-- All prices in PKR. Demo login accounts are seeded below as bcrypt hashes
-- only (no plaintext passwords in this file). CHANGE the demo passwords
-- before any real use.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Roles & Permissions
-- ---------------------------------------------------------------------------
INSERT INTO "Roles" ("RoleId", "RoleName", "Description") VALUES
(1, 'Super Admin', 'Complete access to everything'),
(2, 'Store Manager', 'Manages store operations: products, orders, coupons, customers, reports'),
(3, 'Inventory Manager', 'Manages stock, variants and inventory reports'),
(4, 'Order Manager', 'Processes orders, shipping, delivery and returns'),
(5, 'Customer Support', 'Handles customers, order queries and reviews'),
(6, 'Customer', 'Storefront customer');

INSERT INTO "Permissions" ("PermissionId", "PermissionKey", "Description") VALUES
(1, 'products.view', 'View products'),
(2, 'products.create', 'Create products'),
(3, 'products.update', 'Edit products'),
(4, 'products.delete', 'Delete/archive products'),
(5, 'inventory.view', 'View inventory'),
(6, 'inventory.adjust', 'Adjust stock'),
(7, 'orders.view', 'View orders'),
(8, 'orders.update', 'Update order status'),
(9, 'orders.refund', 'Process returns and refunds'),
(10, 'customers.view', 'View customers'),
(11, 'customers.update', 'Update customer status'),
(12, 'coupons.manage', 'Create and manage coupons'),
(13, 'reports.view', 'View sales and finance reports'),
(14, 'settings.manage', 'Manage store settings'),
(15, 'staff.manage', 'Manage staff and roles');

-- Super Admin gets everything; others get their slice.
INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
SELECT 1, "PermissionId" FROM "Permissions";
INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
SELECT 2, "PermissionId" FROM "Permissions"
WHERE "PermissionKey" IN ('products.view','products.create','products.update','products.delete',
  'inventory.view','orders.view','orders.update','customers.view','coupons.manage','reports.view','settings.manage');
INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
SELECT 3, "PermissionId" FROM "Permissions"
WHERE "PermissionKey" IN ('products.view','products.create','products.update','inventory.view','inventory.adjust','reports.view');
INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
SELECT 4, "PermissionId" FROM "Permissions"
WHERE "PermissionKey" IN ('orders.view','orders.update','orders.refund','customers.view','inventory.view');
INSERT INTO "RolePermissions" ("RoleId", "PermissionId")
SELECT 5, "PermissionId" FROM "Permissions"
WHERE "PermissionKey" IN ('orders.view','customers.view','customers.update','products.view');

-- ---------------------------------------------------------------------------
-- Users (staff + demo customer login) + Staff rows
-- PasswordHash values are bcrypt hashes, copied byte-identical from seed.sql
-- so the existing demo logins keep working.
-- ---------------------------------------------------------------------------
INSERT INTO "Users" ("UserId", "FullName", "Email", "PasswordHash", "Phone", "RoleId") VALUES
(1, 'FashionFlow Admin', 'admin@fashionflow.pk', '$2b$10$E25e4pGELV0ZlOHLtMztDe0Kd3Fa5cNvspGj7Fz4kOkpH3q6.9pRm', '03001234567', 1),
(2, 'Ayesha Khan', 'manager@fashionflow.pk', '$2b$10$Ei61z3oWwyRNAAKlQJcEsuBaRo1UsQZU8.besK/pIty3EGsArD6Ay', '03011234567', 2),
(3, 'Bilal Ahmed', 'inventory@fashionflow.pk', '$2b$10$WKNUTPnfN7VLpjxUmhFEReultSzsdUtjD7iHwdaHdohN9P/Uk4wg.', '03021234567', 3),
(4, 'Sara Malik', 'orders@fashionflow.pk', '$2b$10$aiCYxg6FxRzJ1.VcOF2LlO9Mfmk9lQDa7fxgLE9RePG2232ppEKO6', '03031234567', 4),
(5, 'Usman Ali', 'support@fashionflow.pk', '$2b$10$u7HYCO18lYrxAU5PxG1HWuayillTg6x8Rgm5OOUDfC3jB6VHx9kpW', '03041234567', 5),
(6, 'Demo Customer', 'customer@fashionflow.pk', '$2b$10$V/DkhMyJtrh69f0U6Q5dV.L1aEFllI6Q/8J57Wo.KarlM//42YeWm', '03051234567', 6);

INSERT INTO "Staff" ("StaffId", "UserId", "EmployeeCode", "Department", "JoiningDate", "Salary") VALUES
(1, 1, 'FF-EMP-001', 'Management', '2025-01-15', 250000),
(2, 2, 'FF-EMP-002', 'Operations', '2025-02-01', 150000),
(3, 3, 'FF-EMP-003', 'Inventory', '2025-03-01', 90000),
(4, 4, 'FF-EMP-004', 'Orders', '2025-03-15', 85000),
(5, 5, 'FF-EMP-005', 'Support', '2025-04-01', 80000);

-- ---------------------------------------------------------------------------
-- Customers + addresses
-- ---------------------------------------------------------------------------
-- Cached totals below match exactly what the checkout / cancel / return
-- code maintains (backend/routes/orders.js): TotalOrders = count of
-- non-cancelled orders; TotalSpent = sum of TotalAmount of non-cancelled,
-- non-returned orders. (Phase 6 fix: the old values 2/7497, 3/12450,
-- 1/2999, 2/8998 did not match the four seeded orders.)
-- Recompute any time the seeded orders change:
--   SELECT c."CustomerId", COUNT(o."OrderId") AS "TotalOrders",
--          COALESCE(SUM(o."TotalAmount"), 0) AS "TotalSpent"
--   FROM "Customers" c LEFT JOIN "Orders" o ON o."CustomerId" = c."CustomerId"
--     AND o."OrderStatus" NOT IN ('Cancelled', 'Returned')
--   GROUP BY c."CustomerId";
-- NOTE: GET /api/customers instead computes TotalSpent from Delivered
-- orders only (live SQL aggregates) — a deliberately different definition
-- for the CRM list. See docs/PHASE6-REPORT.md.
INSERT INTO "Customers" ("CustomerId", "UserId", "FullName", "Email", "Phone", "Gender", "TotalOrders", "TotalSpent") VALUES
(1, 6, 'Demo Customer', 'customer@fashionflow.pk', '03051234567', 'Male', 1, 5998),
(2, NULL, 'Fatima Noor', 'fatima.noor@gmail.com', '03211234567', 'Female', 1, 4699),
(3, NULL, 'Ahmed Raza', 'ahmed.raza@gmail.com', '03321234567', 'Male', 1, 4199),
(4, NULL, 'Maryam Siddiqui', 'maryam.s@gmail.com', '03451234567', 'Female', 1, 6298),
(5, NULL, 'Hassan Javed', 'hassan.j@gmail.com', '03151234567', 'Male', 0, 0);

INSERT INTO "Addresses" ("AddressId", "CustomerId", "FullName", "Phone", "AddressLine1", "City", "PostalCode", "Province", "IsDefault") VALUES
(1, 1, 'Demo Customer', '03051234567', 'House 12, Street 5, Gulberg III', 'Lahore', '54660', 'Punjab', true),
(2, 2, 'Fatima Noor', '03211234567', 'Flat 4B, Clifton Block 2', 'Karachi', '75600', 'Sindh', true),
(3, 3, 'Ahmed Raza', '03321234567', 'House 88, F-7 Markaz', 'Islamabad', '44000', 'Islamabad', true),
(4, 4, 'Maryam Siddiqui', '03451234567', 'House 21, DHA Phase 5', 'Lahore', '54792', 'Punjab', true);

-- ---------------------------------------------------------------------------
-- Categories (6 main + sub-categories)
-- ---------------------------------------------------------------------------
INSERT INTO "Categories" ("CategoryId", "Name", "Slug", "Description", "ParentCategoryId", "DisplayOrder") VALUES
(1, 'Men', 'men', 'Men''s clothing — shirts, kurtas, jeans, jackets and more.', NULL, 1),
(2, 'Women', 'women', 'Women''s clothing — dresses, kurtis, tops and eastern wear.', NULL, 2),
(3, 'Kids', 'kids', 'Kids'' clothing for boys and girls, ages 3–12.', NULL, 3),
(4, 'Winter Wear', 'winter-wear', 'Jackets, hoodies, sweaters and shawls for winter.', NULL, 4),
(5, 'Eastern Wear', 'eastern-wear', 'Kurtas, shalwar kameez and festive eastern outfits.', NULL, 5),
(6, 'Sale', 'sale', 'Discounted styles — up to 40% off, while stocks last.', NULL, 6),
(7, 'Men''s Shirts', 'mens-shirts', 'Casual and formal shirts for men.', 1, 1),
(8, 'Women''s Dresses', 'womens-dresses', 'Casual and formal dresses for women.', 2, 1);

-- ---------------------------------------------------------------------------
-- Products (24) — PKR prices, original vs discounted
-- ---------------------------------------------------------------------------
INSERT INTO "Products" ("ProductId", "Name", "Slug", "Description", "CategoryId", "Brand", "BasePrice", "OriginalPrice", "CostPrice", "IsFeatured", "IsBestSeller", "IsNewArrival", "IsPublished") VALUES
(1, 'Classic White Cotton Shirt', 'classic-white-cotton-shirt', 'Premium breathable cotton shirt with a clean tailored fit. Perfect for office and casual wear.', 7, 'FashionFlow', 2999, 3999, 1500, true, true, false, true),
(2, 'Navy Blue Linen Shirt', 'navy-blue-linen-shirt', 'Lightweight linen shirt in deep navy. Keeps you cool in Pakistani summers.', 7, 'FashionFlow', 3499, 4499, 1750, true, false, true, true),
(3, 'Black Slim-Fit Jeans', 'black-slim-fit-jeans', 'Stretch denim slim-fit jeans with a modern tapered leg.', 1, 'FashionFlow', 3999, 4999, 2000, false, true, false, true),
(4, 'Men''s Charcoal Kurta', 'mens-charcoal-kurta', 'Classic charcoal kurta in soft lawn-cotton blend. Ideal for Eid and family gatherings.', 5, 'FashionFlow', 4499, 5499, 2200, true, true, false, true),
(5, 'Olive Green Polo T-Shirt', 'olive-green-polo-tshirt', 'Pique cotton polo with embroidered logo. Smart-casual essential.', 1, 'FashionFlow', 1999, 2799, 950, false, false, true, true),
(6, 'Grey Winter Hoodie', 'grey-winter-hoodie', 'Fleece-lined hoodie with kangaroo pocket. Warm, soft and durable.', 4, 'FashionFlow', 3299, 4299, 1600, true, false, true, true),
(7, 'Brown Leather Jacket', 'brown-leather-jacket', 'Premium faux-leather biker jacket with quilted shoulders.', 4, 'FashionFlow', 8999, 11999, 4500, true, true, false, true),
(8, 'Sky Blue Casual T-Shirt', 'sky-blue-casual-tshirt', 'Everyday crew-neck tee in soft combed cotton.', 1, 'FashionFlow', 1499, 1999, 700, false, true, true, true),
(9, 'Floral Modest Maxi Dress', 'floral-summer-dress', 'Light chiffon floral dress with a flattering A-line cut.', 8, 'FashionFlow', 4999, 6499, 2400, true, true, true, true),
(10, 'Maroon Embroidered Kurti', 'maroon-embroidered-kurti', 'Elegant maroon kurti with delicate thread embroidery on the neckline.', 5, 'FashionFlow', 3999, 5299, 1900, true, true, false, true),
(11, 'White Chikankari Kurti', 'white-chikankari-kurti', 'Classic white chikankari kurti — cool, breathable and timeless.', 5, 'FashionFlow', 4299, 5499, 2100, false, false, true, true),
(12, 'Teal Modest Long Dress', 'teal-wrap-dress', 'Flattering wrap dress in deep teal. Office to evening in one piece.', 8, 'FashionFlow', 5499, 6999, 2700, true, false, false, true),
(13, 'Pink Printed Lawn 2-Piece', 'pink-printed-lawn-2piece', 'Printed lawn shirt with matching trouser. Summer''s best seller.', 5, 'FashionFlow', 3799, 4799, 1800, false, true, true, true),
(14, 'Black Abaya Style Dress', 'black-abaya-style-dress', 'Modest flowing dress in soft Nida fabric with subtle detailing.', 2, 'FashionFlow', 5999, 7499, 2900, false, false, true, true),
(15, 'Beige Knit Sweater', 'beige-knit-sweater', 'Soft chunky-knit sweater for winter layering.', 4, 'FashionFlow', 4499, 5799, 2200, false, false, true, true),
(16, 'Kids'' Blue Denim Jacket', 'kids-blue-denim-jacket', 'Fun denim jacket for boys, ages 4–10. Durable and easy to wash.', 3, 'FashionFlow', 2799, 3499, 1300, true, false, true, true),
(17, 'Kids'' Yellow Frock', 'kids-yellow-frock', 'Bright yellow frock with bow detail for girls, ages 3–8.', 3, 'FashionFlow', 2499, 3199, 1200, true, true, false, true),
(18, 'Kids'' Graphic Tee — Dino', 'kids-graphic-tee-dino', 'Soft cotton dinosaur graphic tee. Kids love it, parents love the price.', 3, 'FashionFlow', 999, 1499, 450, false, true, true, true),
(19, 'Men''s Formal Blazer', 'mens-formal-blazer', 'Sharp single-breasted blazer for weddings and office.', 1, 'FashionFlow', 9999, 12999, 5000, true, false, false, true),
(20, 'Women''s Dark Blue Jeans', 'womens-skinny-jeans', 'High-rise stretch skinny jeans in dark wash.', 2, 'FashionFlow', 3499, 4499, 1700, false, true, false, true),
(21, 'Mustard Winter Shawl', 'mustard-winter-shawl', 'Warm wool-blend shawl with a woven border.', 4, 'FashionFlow', 1999, 2999, 950, false, false, true, true),
(22, 'Red Modest Party Maxi', 'red-party-gown', 'Elegant floor-length gown for weddings and parties.', 8, 'FashionFlow', 11999, 14999, 6000, true, false, false, true),
(23, 'Checked Casual Shirt', 'checked-casual-shirt', 'Red and white checked shirt in soft brushed cotton.', 7, 'FashionFlow', 2799, 3599, 1350, false, false, true, true),
(24, 'Navy Track Pants', 'navy-track-pants', 'Comfortable track pants with side pockets and drawstring waist.', 1, 'FashionFlow', 2299, 2999, 1100, false, true, false, true);

-- Product images: 2 per product, modest Pakistani-brand style. Primary + hover image (same product type/colour).
INSERT INTO "ProductImages" ("ProductId", "ImageUrl", "DisplayOrder", "IsPrimary")
SELECT t."ProductId", t."Url", t."Ord", (t."Ord" = 0)
FROM (VALUES
(1,0,'https://www.climberbc.com/wp-content/uploads/2026/06/8201084C051Y000CW00112-1-scaled.jpg'),
(1,1,'https://www.yok.co.in/cdn/shop/files/0W2A3905.jpg?v=1720867363&width=1946'),
(2,0,'https://i.ebayimg.com/images/g/JicAAOSwJINkfx5O/s-l1600.jpg'),
(2,1,'https://img.alicdn.com/i2/1826692385/O1CN01LrvOku1TUNKomTFqs_!!1826692385.png'),
(3,0,'https://cf.cjdropshipping.com/c7a8518e-6598-4914-8430-917e80039af0.jpg'),
(3,1,'https://cbu01.alicdn.com/img/ibank/9634316932_1440926427.jpg'),
(4,0,'https://gwdhaka.com/cdn/shop/files/59_70d88960-5987-40f2-bb98-c519b7fba07a.png?v=1740763239&width=1646'),
(4,1,'https://zellbury.com/cdn/shop/files/MSKE250012_1.jpg?v=1747296553&width=1024'),
(5,0,'https://cbu01.alicdn.com/img/ibank/O1CN01yOBunU1k7LCBs0r8n_!!2831734636-0-cib.jpg_q90.jpg_.webp'),
(5,1,'https://ssl.ssl-images-jan.com/uploader/7b255e91598118d61995d63295d3f99a399d597c7be69d57f2994dd90894f60e.jpg'),
(6,0,'https://s13emagst.akamaized.net/products/73584/73583317/images/res_47783c9b422fbbde61b2c3c23a4905c4.jpg'),
(6,1,'https://cf.cjdropshipping.com/quick/product/9110dc77-7792-4b01-839d-6ad94449c66a.jpg'),
(7,0,'https://distressedjackets.com/cdn/shop/files/BrownBrunoMen_sLeatherJacket_1.jpg?v=1696074250&width=720'),
(7,1,'https://i.pinimg.com/originals/46/24/18/4624184ffc3f9ded8a2822cd361a24db.jpg'),
(8,0,'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/17025538/2022/7/8/9ae57424-48ed-43b0-a38c-96d6c9d910571657263333611-WROGN-Men-Tshirts-9661657263333133-3.jpg'),
(8,1,'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/25957958/2023/11/20/0ab08dc9-8be8-4201-bd96-9c08eea463541700494060707BewakoofMenBlueT-shirt1.jpg'),
(9,0,'https://ayseguzelfashion.com/cdn/shop/files/floral-2.png?v=1789808194&width=1000'),
(9,1,'https://www.darrazan.com/cdn/shop/files/Gemini_Generated_Image_3vi7q13vi7q13vi7.png?v=1784474520&width=1000'),
(10,0,'https://salwarmahal.com/cdn/shop/files/kurtidesignslongonline.jpg?v=1715576312&width=1946'),
(10,1,'https://salwarmahal.com/cdn/shop/files/maroonkurtawithstraightpantsindubai.webp?v=1694621683&width=713'),
(11,0,'https://sanaullastore.com/cdn/shop/files/lakhany-pret-classic-white-collection-2021-lsm-2099-_4.jpg?v=1756639993&width=720'),
(11,1,'https://khatepoesh.com/cdn/shop/files/19a_1800x1800.jpg?v=1784734938'),
(12,0,'https://cdn.dsmcdn.com/ty1670/prod/QC/20250428/12/9fb86d84-a0f5-301d-ba49-a3e8c8a0c16f/1_org_zoom.jpg'),
(12,1,'https://media.6media.me/media/catalog/product/cache/e051e343fbed6099e8c148bd11733e32/c/d/cdmsty8113999354305-1.jpg'),
(13,0,'https://saya.pk/cdn/shop/files/25222-01A-1thumbnail_c817961e-4f7b-4d67-b3b2-201611fde10a.jpg?v=1784008546'),
(13,1,'https://chasevalue.pk/cdn/shop/files/3_1_3c849bd8-9bdc-4e08-a92d-33f1251be7df_1000x.jpg?v=1721912181'),
(14,0,'https://mlameh.com/cdn/shop/files/B088_5.jpg?v=1739906982&width=1500'),
(14,1,'https://hijabi.pk/cdn/shop/files/universal_upscale_0_acd717f6-459d-4b55-b0bb-ad67a1a45bc3_0.jpg?v=1767177443&width=1000'),
(15,0,'https://www.dfmoda.com/cdn/shop/files/3_7fb94cc3-127e-4087-8cf8-6e14a7451bf5.png?v=1771839635&width=600'),
(15,1,'https://hicabistan.com/wp-content/uploads/2026/09/genis-kol-ribanali-triko-tunik-bej-tunik-fixay-823774-20-B.jpg'),
(16,0,'https://www.acecart.pk/cdn/shop/files/26-4_edfa1624-a292-4a9c-b60a-33a59e219346.jpg?v=1730558016'),
(16,1,'https://owp.klarna.com/product/3208039833/NEXT-Blue-Denim-Jacket.jpg'),
(17,0,'https://eminent.pk/cdn/shop/files/DSC01429_800x.jpg?v=1766217747'),
(17,1,'https://www.sanas.pk/cdn/shop/products/2021-6-28__0004__50A2451-CC.jpg?v=1737021350&width=600'),
(18,0,'https://i.pinimg.com/originals/47/cf/85/47cf85d4f56b693ce8861cf1fb282a5f.png'),
(18,1,'https://urbankulcha.com/wp-content/uploads/2024/06/Dinosaur.jpg'),
(19,0,'https://chasevalue.pk/cdn/shop/files/DSC6346_800x.jpg?v=1761218488'),
(19,1,'https://royaltag.com.pk/cdn/shop/files/H8A4964copy.jpg?v=1742623894'),
(20,0,'https://nanahijab.com/cdn/shop/files/Hijabi_model_in_deep_indigo_jeans-3.png?v=1795430697&width=1024'),
(20,1,'https://fns.modanisa.com/r/pro2/2022/11/15/n--8546219-4.jpg'),
(21,0,'https://pk.khaadi.com/dw/image/v2/BJTG_PRD/on/demandware.static/-/Sites-khaadi-master-catalog/default/dwef184314/images/hi-res/2-26-413-c-f1_multi_6.jpg?sw=800&sh=1200'),
(21,1,'https://hijabi.pk/cdn/shop/files/04_7329d839-54b4-4912-a954-3fc7613d3acc.jpg?v=1764137332&width=1080'),
(22,0,'https://cdn.dsmcdn.com/ty1813/prod/QC_PREP/20260120/15/9739363e-edb0-3405-85ba-0289a9bd85a2/1_org_zoom.jpg'),
(22,1,'https://cdn.dsmcdn.com/ty1594/prod/QC/20241029/17/5eec90da-281a-3480-a954-57c8cc971d00/1_org_zoom.jpg'),
(23,0,'https://sgfm.elcorteingles.es/SGFM/dctm/MEDIA03/201908/08/00100413749540____1__516x640.jpg'),
(23,1,'https://images.stylishop.com/cdn-cgi/image/format=avif/media/catalog/product/7039008620/images/7039008620_3.jpg?v=2'),
(24,0,'https://www.macroworld.in/cdn/shop/files/2_337_14.jpg?v=1771391568&width=3840'),
(24,1,'https://assets.myntassets.com/h_1440,q_95,w_1080/assets/images/29954917/2024/6/13/72744146-8cf8-4beb-92c1-906be6616f141718252737147TrackPants1.jpg')
) AS t("ProductId", "Ord", "Url");

-- ---------------------------------------------------------------------------
-- Variants: 2 colours x 4 sizes per product = 192 variants, separate stock each.
-- Colours per product family are picked from a small set; stock is varied so
-- some variants are low-stock (for the low-stock alerts demo).
-- ---------------------------------------------------------------------------
INSERT INTO "ProductVariants" ("ProductId", "Size", "Colour", "ColourHex", "SKU", "Price", "CostPrice", "StockQty")
SELECT p."ProductId", s."Size", c."Colour", c."Hex",
       'FF-' || lpad(p."ProductId"::text, 3, '0') || '-' || c."Code" || '-' || s."Size",
       p."BasePrice", p."CostPrice",
       -- deterministic varied stock: 3..22, so a few variants fall below threshold 5
       ((p."ProductId" * 7 + s."Ord" * 3 + length(c."Colour")) % 20) + 3
FROM "Products" p
CROSS JOIN (VALUES ('S', 1), ('M', 2), ('L', 3), ('XL', 4)) AS s("Size", "Ord")
CROSS JOIN (VALUES ('Black', '#111111', 'BLK'), ('White', '#FFFFFF', 'WHT')) AS c("Colour", "Hex", "Code")
ORDER BY p."ProductId", s."Ord", c."Code";
-- A couple of deliberate out-of-stock variants (to demo "unavailable" state)
UPDATE "ProductVariants" SET "StockQty" = 0 WHERE "ProductId" = 7 AND "Size" = 'S' AND "Colour" = 'White';
UPDATE "ProductVariants" SET "StockQty" = 2 WHERE "ProductId" = 9 AND "Size" = 'XL' AND "Colour" = 'Black';

-- Inventory snapshot mirrors variant stock; ledger opens with StockIn entries.
INSERT INTO "Inventory" ("VariantId", "QuantityOnHand", "LowStockThreshold")
SELECT "VariantId", "StockQty", 5 FROM "ProductVariants" ORDER BY "VariantId";
INSERT INTO "InventoryTransactions" ("VariantId", "TransactionType", "QuantityChange", "QuantityAfter", "Reason", "ReferenceType")
SELECT "VariantId", 'StockIn', "StockQty", "StockQty", 'Opening stock (seed)', 'Seed'
FROM "ProductVariants" ORDER BY "VariantId";
-- Refresh cached product stock sums
UPDATE "Products" p SET "StockQty" = v."TotalStock"
FROM (SELECT "ProductId", SUM("StockQty") AS "TotalStock" FROM "ProductVariants" GROUP BY "ProductId") v
WHERE v."ProductId" = p."ProductId";

-- ---------------------------------------------------------------------------
-- Coupons, newsletter, store settings
-- ---------------------------------------------------------------------------
INSERT INTO "Coupons" ("CouponId", "Code", "DiscountType", "DiscountValue", "MinimumOrderAmount", "MaxDiscountAmount", "UsageLimit", "ValidFrom", "ValidTo") VALUES
(1, 'WELCOME10', 'Percentage', 10, 2000, 1500, 500, NOW(), NOW() + INTERVAL '3 months'),
(2, 'FLAT500', 'FixedAmount', 500, 5000, NULL, 200, NOW(), NOW() + INTERVAL '2 months'),
(3, 'EID20', 'Percentage', 20, 3000, 3000, 1000, NOW(), NOW() + INTERVAL '6 months');

INSERT INTO "NewsletterSubscribers" ("SubscriberId", "Email") VALUES
(1, 'fatima.noor@gmail.com'),
(2, 'ahmed.raza@gmail.com'),
(3, 'maryam.s@gmail.com');

INSERT INTO "StoreSettings" ("SettingId", "SettingKey", "SettingValue") VALUES
(1, 'store_name', 'FashionFlow'),
(2, 'store_email', 'hello@fashionflow.pk'),
(3, 'store_phone', '+92 300 1234567'),
(4, 'store_address', 'Gulberg III, Lahore, Pakistan'),
(5, 'currency', 'PKR'),
(6, 'currency_symbol', 'Rs'),
(7, 'delivery_charge', '200'),
(8, 'free_delivery_threshold', '5000'),
(9, 'tax_rate', '0'),
(10, 'cod_enabled', 'true'),
(11, 'online_payment_enabled', 'false'),
(12, 'return_days', '7'),
(13, 'facebook_url', 'https://facebook.com/fashionflow.pk'),
(14, 'instagram_url', 'https://instagram.com/fashionflow.pk');

-- ---------------------------------------------------------------------------
-- Sample orders (with snapshot items + payments + status history)
-- Order totals below are consistent with the variant prices in this seed.
-- Variant ids are looked up by product/size/colour, as in seed.sql.
-- ---------------------------------------------------------------------------
-- Order 1: Delivered, COD paid (customer 1)
INSERT INTO "Orders" ("OrderId", "OrderNumber", "CustomerId", "AddressId", "ShippingName", "ShippingPhone", "ShippingAddress", "ShippingCity", "ShippingPostalCode",
  "Subtotal", "DiscountAmount", "DeliveryCharge", "TaxAmount", "TotalAmount", "PaymentMethod", "PaymentStatus", "OrderStatus", "CreatedAt")
VALUES (1, 'FF-20261201-0001', 1, 1, 'Demo Customer', '03051234567', 'House 12, Street 5, Gulberg III', 'Lahore', '54660',
  5998, 0, 0, 0, 5998, 'COD', 'Paid', 'Delivered', NOW() - INTERVAL '9 days');
INSERT INTO "OrderItems" ("OrderItemId", "OrderId", "VariantId", "ProductId", "ProductName", "Size", "Colour", "SKU", "UnitPrice", "CostPrice", "Quantity", "LineTotal")
SELECT 1, 1, "VariantId", 1, 'Classic White Cotton Shirt', 'M', 'Black', 'FF-001-BLK-M', 2999, 1500, 2, 5998
FROM "ProductVariants" WHERE "ProductId" = 1 AND "Size" = 'M' AND "Colour" = 'Black';
INSERT INTO "Payments" ("PaymentId", "OrderId", "PaymentMethod", "Amount", "Status", "PaidAt")
VALUES (1, 1, 'COD', 5998, 'Paid', NOW() - INTERVAL '6 days');
INSERT INTO "OrderStatusHistory" ("HistoryId", "OrderId", "OldStatus", "NewStatus", "ChangedBy", "ChangedAt") VALUES
(1, 1, NULL, 'Pending', NULL, NOW() - INTERVAL '9 days'),
(2, 1, 'Pending', 'Confirmed', 4, NOW() - INTERVAL '9 days'),
(3, 1, 'Confirmed', 'Processing', 4, NOW() - INTERVAL '8 days'),
(4, 1, 'Processing', 'Shipped', 4, NOW() - INTERVAL '7 days'),
(5, 1, 'Shipped', 'Delivered', 4, NOW() - INTERVAL '6 days');

-- Order 2: Shipped (customer 2)
INSERT INTO "Orders" ("OrderId", "OrderNumber", "CustomerId", "AddressId", "ShippingName", "ShippingPhone", "ShippingAddress", "ShippingCity", "ShippingPostalCode",
  "Subtotal", "DiscountAmount", "DeliveryCharge", "TaxAmount", "TotalAmount", "CouponCode", "PaymentMethod", "PaymentStatus", "OrderStatus", "CreatedAt")
VALUES (2, 'FF-20261205-0002', 2, 2, 'Fatima Noor', '03211234567', 'Flat 4B, Clifton Block 2', 'Karachi', '75600',
  4999, 500, 200, 0, 4699, 'WELCOME10', 'COD', 'Pending', 'Shipped', NOW() - INTERVAL '5 days');
INSERT INTO "OrderItems" ("OrderItemId", "OrderId", "VariantId", "ProductId", "ProductName", "Size", "Colour", "SKU", "UnitPrice", "CostPrice", "Quantity", "LineTotal")
SELECT 2, 2, "VariantId", 9, 'Floral Modest Maxi Dress', 'S', 'White', 'FF-009-WHT-S', 4999, 2400, 1, 4999
FROM "ProductVariants" WHERE "ProductId" = 9 AND "Size" = 'S' AND "Colour" = 'White';
INSERT INTO "Payments" ("PaymentId", "OrderId", "PaymentMethod", "Amount", "Status")
VALUES (2, 2, 'COD', 4699, 'Pending');
INSERT INTO "OrderStatusHistory" ("HistoryId", "OrderId", "OldStatus", "NewStatus", "ChangedBy", "ChangedAt") VALUES
(6, 2, NULL, 'Pending', NULL, NOW() - INTERVAL '5 days'),
(7, 2, 'Pending', 'Confirmed', 4, NOW() - INTERVAL '5 days'),
(8, 2, 'Confirmed', 'Processing', 4, NOW() - INTERVAL '4 days'),
(9, 2, 'Processing', 'Shipped', 4, NOW() - INTERVAL '3 days');

-- Order 3: Pending (customer 3) — the "new order" an admin will process
INSERT INTO "Orders" ("OrderId", "OrderNumber", "CustomerId", "AddressId", "ShippingName", "ShippingPhone", "ShippingAddress", "ShippingCity", "ShippingPostalCode",
  "Subtotal", "DiscountAmount", "DeliveryCharge", "TaxAmount", "TotalAmount", "PaymentMethod", "PaymentStatus", "OrderStatus", "CreatedAt")
VALUES (3, 'FF-20261210-0003', 3, 3, 'Ahmed Raza', '03321234567', 'House 88, F-7 Markaz', 'Islamabad', '44000',
  3999, 0, 200, 0, 4199, 'COD', 'Pending', 'Pending', NOW() - INTERVAL '1 day');
INSERT INTO "OrderItems" ("OrderItemId", "OrderId", "VariantId", "ProductId", "ProductName", "Size", "Colour", "SKU", "UnitPrice", "CostPrice", "Quantity", "LineTotal")
SELECT 3, 3, "VariantId", 3, 'Black Slim-Fit Jeans', 'L', 'Black', 'FF-003-BLK-L', 3999, 2000, 1, 3999
FROM "ProductVariants" WHERE "ProductId" = 3 AND "Size" = 'L' AND "Colour" = 'Black';
INSERT INTO "Payments" ("PaymentId", "OrderId", "PaymentMethod", "Amount", "Status")
VALUES (3, 3, 'COD', 4199, 'Pending');
INSERT INTO "OrderStatusHistory" ("HistoryId", "OrderId", "OldStatus", "NewStatus", "ChangedAt") VALUES
(10, 3, NULL, 'Pending', NOW() - INTERVAL '1 day');

-- Order 4: Delivered (customer 4, 2 items incl. kids frock)
INSERT INTO "Orders" ("OrderId", "OrderNumber", "CustomerId", "AddressId", "ShippingName", "ShippingPhone", "ShippingAddress", "ShippingCity", "ShippingPostalCode",
  "Subtotal", "DiscountAmount", "DeliveryCharge", "TaxAmount", "TotalAmount", "PaymentMethod", "PaymentStatus", "OrderStatus", "CreatedAt")
VALUES (4, 'FF-20261203-0004', 4, 4, 'Maryam Siddiqui', '03451234567', 'House 21, DHA Phase 5', 'Lahore', '54792',
  6298, 0, 0, 0, 6298, 'COD', 'Paid', 'Delivered', NOW() - INTERVAL '7 days');
INSERT INTO "OrderItems" ("OrderItemId", "OrderId", "VariantId", "ProductId", "ProductName", "Size", "Colour", "SKU", "UnitPrice", "CostPrice", "Quantity", "LineTotal")
SELECT 4, 4, "VariantId", 13, 'Pink Printed Lawn 2-Piece', 'M', 'White', 'FF-013-WHT-M', 3799, 1800, 1, 3799
FROM "ProductVariants" WHERE "ProductId" = 13 AND "Size" = 'M' AND "Colour" = 'White'
UNION ALL
SELECT 5, 4, "VariantId", 17, 'Kids'' Yellow Frock', 'S', 'Black', 'FF-017-BLK-S', 2499, 1200, 1, 2499
FROM "ProductVariants" WHERE "ProductId" = 17 AND "Size" = 'S' AND "Colour" = 'Black';
INSERT INTO "Payments" ("PaymentId", "OrderId", "PaymentMethod", "Amount", "Status", "PaidAt")
VALUES (4, 4, 'COD', 6298, 'Paid', NOW() - INTERVAL '4 days');
INSERT INTO "OrderStatusHistory" ("HistoryId", "OrderId", "OldStatus", "NewStatus", "ChangedBy", "ChangedAt") VALUES
(11, 4, NULL, 'Pending', NULL, NOW() - INTERVAL '7 days'),
(12, 4, 'Pending', 'Confirmed', 4, NOW() - INTERVAL '7 days'),
(13, 4, 'Confirmed', 'Processing', 4, NOW() - INTERVAL '6 days'),
(14, 4, 'Processing', 'Shipped', 4, NOW() - INTERVAL '5 days'),
(15, 4, 'Shipped', 'Delivered', 4, NOW() - INTERVAL '4 days');

-- Reviews (approved, realistic)
INSERT INTO "Reviews" ("ReviewId", "ProductId", "CustomerId", "OrderId", "Rating", "Title", "Comment", "IsApproved") VALUES
(1, 1, 1, 1, 5, 'Great quality', 'Fabric is soft and stitching is neat. Fits true to size. Will order again.', true),
(2, 9, 2, 2, 4, 'Beautiful dress', 'Lovely print and comfortable fit. Delivery took a day longer than expected.', true),
(3, 13, 4, 4, 5, 'Perfect for summer', 'Lawn is breathable and colours stayed bright after washing.', true),
(4, 3, 3, 3, 5, 'Best jeans I own', 'Stretch is just right, length is perfect for 6 ft height.', true);

-- Demo wishlist + cart for the demo customer
INSERT INTO "Wishlists" ("WishlistId", "CustomerId", "ProductId") VALUES
(1, 1, 7),
(2, 1, 12),
(3, 1, 22);
INSERT INTO "Carts" ("CartId", "CustomerId") VALUES (1, 1);
INSERT INTO "CartItems" ("CartItemId", "CartId", "VariantId", "Quantity")
SELECT 1, 1, "VariantId", 1 FROM "ProductVariants"
WHERE "ProductId" = 6 AND "Size" = 'M' AND "Colour" = 'Black';

INSERT INTO "Notifications" ("NotificationId", "UserId", "Title", "Message", "Type", "ReferenceId") VALUES
(1, 1, 'New order received', 'Order FF-20261210-0003 (Rs 4,199) is waiting to be confirmed.', 'Order', 3),
(2, 1, 'Low stock alert', 'Floral Summer Dress (XL, Black) has only 2 units left.', 'LowStock', 9);

-- ---------------------------------------------------------------------------
-- Reset identity sequences after explicit-id inserts, so the next generated
-- id continues from MAX(id) + 1 on every identity table.
-- ---------------------------------------------------------------------------
SELECT setval(pg_get_serial_sequence('"Roles"', 'RoleId'), (SELECT MAX("RoleId") FROM "Roles"));
SELECT setval(pg_get_serial_sequence('"Permissions"', 'PermissionId'), (SELECT MAX("PermissionId") FROM "Permissions"));
SELECT setval(pg_get_serial_sequence('"Users"', 'UserId'), (SELECT MAX("UserId") FROM "Users"));
SELECT setval(pg_get_serial_sequence('"Staff"', 'StaffId'), (SELECT MAX("StaffId") FROM "Staff"));
SELECT setval(pg_get_serial_sequence('"Customers"', 'CustomerId'), (SELECT MAX("CustomerId") FROM "Customers"));
SELECT setval(pg_get_serial_sequence('"Addresses"', 'AddressId'), (SELECT MAX("AddressId") FROM "Addresses"));
SELECT setval(pg_get_serial_sequence('"Categories"', 'CategoryId'), (SELECT MAX("CategoryId") FROM "Categories"));
SELECT setval(pg_get_serial_sequence('"Products"', 'ProductId'), (SELECT MAX("ProductId") FROM "Products"));
SELECT setval(pg_get_serial_sequence('"ProductImages"', 'ImageId'), (SELECT MAX("ImageId") FROM "ProductImages"));
SELECT setval(pg_get_serial_sequence('"ProductVariants"', 'VariantId'), (SELECT MAX("VariantId") FROM "ProductVariants"));
SELECT setval(pg_get_serial_sequence('"Inventory"', 'InventoryId'), (SELECT MAX("InventoryId") FROM "Inventory"));
SELECT setval(pg_get_serial_sequence('"InventoryTransactions"', 'TransactionId'), (SELECT MAX("TransactionId") FROM "InventoryTransactions"));
SELECT setval(pg_get_serial_sequence('"Carts"', 'CartId'), (SELECT MAX("CartId") FROM "Carts"));
SELECT setval(pg_get_serial_sequence('"CartItems"', 'CartItemId'), (SELECT MAX("CartItemId") FROM "CartItems"));
SELECT setval(pg_get_serial_sequence('"Wishlists"', 'WishlistId'), (SELECT MAX("WishlistId") FROM "Wishlists"));
SELECT setval(pg_get_serial_sequence('"Coupons"', 'CouponId'), (SELECT MAX("CouponId") FROM "Coupons"));
SELECT setval(pg_get_serial_sequence('"NewsletterSubscribers"', 'SubscriberId'), (SELECT MAX("SubscriberId") FROM "NewsletterSubscribers"));
SELECT setval(pg_get_serial_sequence('"Orders"', 'OrderId'), (SELECT MAX("OrderId") FROM "Orders"));
SELECT setval(pg_get_serial_sequence('"OrderItems"', 'OrderItemId'), (SELECT MAX("OrderItemId") FROM "OrderItems"));
SELECT setval(pg_get_serial_sequence('"Payments"', 'PaymentId'), (SELECT MAX("PaymentId") FROM "Payments"));
SELECT setval(pg_get_serial_sequence('"OrderStatusHistory"', 'HistoryId'), (SELECT MAX("HistoryId") FROM "OrderStatusHistory"));
SELECT setval(pg_get_serial_sequence('"Reviews"', 'ReviewId'), (SELECT MAX("ReviewId") FROM "Reviews"));
SELECT setval(pg_get_serial_sequence('"Notifications"', 'NotificationId'), (SELECT MAX("NotificationId") FROM "Notifications"));
SELECT setval(pg_get_serial_sequence('"StoreSettings"', 'SettingId'), (SELECT MAX("SettingId") FROM "StoreSettings"));
