# FashionFlow Design System

## 1. Design research — sources and what was borrowed

The client brief asked for a premium international fashion look and for real
research before designing — not one site copied, but the best section from
each top site, combined into one consistent system. Sources studied
(December 2026, public storefronts):

| Source | What we studied | What FashionFlow borrows | Why |
|---|---|---|---|
| **Zara** (zara.com) | Homepage hero | **Hero:** large editorial full-width image, minimal text, one headline + one button, magazine feel, lots of white space | Zara's hero sells a mood, not a clutter of banners. One clear action converts better than five. |
| **COS** (cos.com) | Category / collection tiles | **Category tiles:** clean, off-white backgrounds, square edges, thin 1px lines, restrained type | COS proves minimal tiles feel more premium than colourful boxes. |
| **Everlane** (everlane.com) | Product listing cards | **Product cards:** borderless, photo on a calm background, name + price below, hover reveals second image, quick-add button appears on hover / tap | Borderless cards keep the grid calm; hover second image is the modern e-commerce standard. |
| **ASOS** (asos.com) | Product detail page + mobile UX | **Product page:** size / colour as buttons (not dropdowns), size-guide popup, 4–6 photos, reviews near the buy button, related products; mobile-first layout | Buttons are faster to scan than dropdowns on mobile, where most Pakistani shoppers buy. |
| **Reformation** (thereformation.com) | Homepage storytelling | **Homepage flow + lookbook:** story-led sections, promise strip, editorial lookbook block between product grids | Breaks up "grid after grid" fatigue and builds brand trust. |
| **H&M** (hm.com) | Navigation, offers, footer | **Nav + offers:** simple top nav, one offer banner at a time, complete footer with policies | H&M's structure is proven for large catalogues; we keep it but with quieter styling. |
| **Chanel** (chanel.com) | Typography + luxury polish | **Typography discipline:** one font family, generous letter-spacing on labels, black/white with a single accent | Luxury comes from restraint, not decoration. |

**Rule applied throughout:** borrow a *pattern* (e.g. "size as buttons"), never
copy a site's branding, photos, copy or layout wholesale. Every section has
one named reference, so the result is a coherent mix, not a clone.

## 2. Homepage flow (order matters)

1. Announcement bar — one line only (e.g. "Free delivery over Rs 5,000 · COD available")
2. Header — logo, Men / Women / Kids / Sale, search, wishlist, cart
3. Hero — Zara style: one editorial image, one headline, one button
4. Promise strip — Reformation/ASOS: COD, easy 7-day exchange, fast delivery, secure payment (icons + 1 line each)
5. Shop by category — COS tiles: Men, Women, Kids, Winter, Sale
6. New Arrivals grid — Everlane cards, 8 products
7. Best Sellers — tabs by Men / Women / Kids (ASOS pattern)
8. Offer banner — one banner only (e.g. EID20), H&M pattern
9. Lookbook — Reformation editorial block, 3 images + story text
10. Testimonials — 3 short quotes, no fake star inflation
11. Newsletter — single email field + button, real validation
12. Footer — policies, contact, social links

## 3. Colour system — one accent only

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#FFFFFF` | Page background |
| `--color-surface` | `#FAF9F7` | Warm neutral sections, card backgrounds |
| `--color-surface-2` | `#F5F4F2` | Alt section background, image placeholders |
| `--color-text` | `#111111` | Headings, body, prices |
| `--color-muted` | `#6B7280` | Secondary text, labels |
| `--color-border` | `#E5E2DE` | Thin 1px lines, card dividers |
| `--color-accent` | `#0F766E` | **Deep teal — the single accent.** Primary buttons, links on hover, active nav, sale badges use accent only where action is needed |
| `--color-success` | `#15803D` | In-stock / delivered status only |
| `--color-warning` | `#B45309` | Low-stock / pending status only |
| `--color-error` | `#B91C1C` | Out-of-stock / cancelled / form errors only |

Rules: no gradients anywhere. No purple/blue decorative colours. Accent is
never used for large backgrounds — buttons and small highlights only.
Discount badges use accent text on white, not red blocks (keeps the premium feel).

Tailwind tokens are in `frontend/tailwind.config.js` (`brand`, `surface`,
`ink`, `muted`, `line`, `accent`).

## 4. Typography

- **Family:** Inter (system fallback: `-apple-system, "Segoe UI", Roboto, sans-serif`).
  One family only — no display/serif pairing, to stay consistent and fast.
- **Scale:** H1 40–56px / H2 28–32px / H3 20px / Body 15–16px / Small 13px / Label 12px uppercase, letter-spacing 0.08em.
- **Weights:** 400 body, 500 labels/buttons, 600 headings, 700 only for prices and totals.
- **Line height:** 1.5 body, 1.2 headings.
- **Chanel rule:** section labels are uppercase, small, letter-spaced — never
  bold coloured headings.

## 5. Spacing, shape, motion

- **Spacing scale:** 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96 px. Section padding: 64px desktop, 32px mobile.
- **Radius:** 2px for buttons/inputs, 4px for cards, 0 for hero/category images (square edges = editorial feel). No pill buttons, no heavily rounded cards.
- **Borders:** 1px `#E5E2DE`. Cards are borderless on white with a calm
  background image area (Everlane) — borders only in tables and forms.
- **Shadows:** none on product cards; one subtle shadow (`0 1px 3px rgba(0,0,0,0.08)`) on dropdowns/modals only.
- **Motion:** 150–200ms ease on hover (image scale 1.02, button colour). No
  parallax, no auto-playing carousels, no entrance animations on every block.

## 6. Components

- **Buttons:** Primary — teal fill, white text, 2px radius, 44px height.
  Secondary — white fill, 1px charcoal border. Ghost — text only with underline on hover. Disabled — grey, no action.
- **Product card:** image 4:5, calm `#F5F4F2` background, hover second image,
  name (15px), price (700) + original price struck through, "Quick add" bar
  appears on hover (desktop) / always visible as a small button (mobile).
  Badge: "NEW" or "-20%" in small uppercase text.
- **Size / colour selector (ASOS):** buttons, not dropdowns. Selected state =
  charcoal fill / teal border. Unavailable variant = struck-through, disabled.
  Colour = swatch circle with border.
- **Forms:** label above input, 1px border, focus = teal 1px outline, error
  text in `#B91C1C` under the field. Every form validates before submit.
- **Tables (admin):** header row uppercase 12px muted, row dividers 1px,
  status as a small pill (success/warning/error colours only).
- **Charts (admin):** Recharts, teal line/bars + grey grid, no gradients.
- **Toast:** small dark toast bottom-right for cart/order confirmations.

## 7. Admin vs storefront — different layouts, same system

- **Storefront:** editorial, image-led, white/warm neutral, centred content, max width 1280px.
- **Admin:** sidebar layout (240px, white, thin right border), top bar with
  search + user, content max width none, dense tables, same colours/fonts so
  it still reads as one product. Dashboard cards: white, 1px border, 4px
  radius, label uppercase muted + large number — numbers come from the API,
  never hardcoded (see `ARCHITECTURE.md`).

## 8. Mobile rules (ASOS mobile-first)

- Header collapses to hamburger + logo + cart; search becomes a full-width row.
- Product grid: 2 columns on mobile, 3 on tablet, 4 on desktop.
- Product page: gallery stacks above details; size buttons wrap; sticky
  "Add to cart" bar at the bottom on mobile.
- Cart/checkout: single column, totals card after items, large touch targets (min 44px).
- Admin: sidebar becomes a drawer; tables scroll horizontally; dashboard
  cards stack 1 column.
- Images: `srcset`-friendly, lazy-loaded, never wider than the viewport.

## 9. Photography / placeholder images

- Product photos: Unsplash free URLs (see `frontend/src/data/products.js`).
  Real deployment: replace with Cloudinary uploads via the admin product form.
- Every image has descriptive `alt` text. No stock-photo watermarks.
- Aspect ratios: product 4:5, hero 16:9 desktop / 4:5 mobile crop, lookbook 3:4.

## 10. What NOT to do

No gradients, no excessive rounded cards, no rainbow badges, no auto-playing
video hero, no cluttered dashboard, no fake buttons (every button in the UI
must perform its action — see `PHASE1-REPORT.md`), no lorem ipsum in the
final storefront, no invented reviews with fake names.
