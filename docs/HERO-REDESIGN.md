# FashionFlow — Hero Redesign (13 December 2026)

Client feedback: the old homepage hero (split layout, right-side product
photo, hidden on mobile) was not amazing. Functionality was fine; the
hero design needed to be much better, ideally a video.

## What changed

- `frontend/src/pages/Home.jsx` — hero replaced with a full-bleed
  cinematic video hero:
  - Full-width section, video as background (`autoPlay`, `muted`, `loop`,
    `playsInline`, `preload="metadata"`), height `70vh` on mobile,
    `85vh` on desktop.
  - Dark left-to-right overlay (`from-black/75 via-black/45 to-black/15`)
    so the white headline stays readable. This gradient is a photo
    overlay only, not a brand surface.
  - Left-aligned headline kept in brand voice: "Dress well. Feel at
    home." with the same subtext, two CTAs (Shop new arrivals, teal
    primary; Sale up to 40% off, white outline) and a trust line:
    Cash on Delivery · Free delivery over Rs 5,000 · From Rs 999.
  - One subtle staggered fade-up entrance (`.hero-fade*` in
    `frontend/src/index.css`), disabled under
    `prefers-reduced-motion`. No other motion added.
  - Light homepage polish only: category tiles gained a hover lift +
    shadow; main sections use a roomier `py-14 md:py-20` rhythm.
    No routes, StoreContext, API calls, or other pages were changed.
- `frontend/src/index.css` — hero fade-up keyframes only.

## Video and poster sources

### Update 2 — 16 December 2026 (video replaced again: shopping scene)

Client feedback on the runway video (9512045): also not good — he wants
a video related to this e-commerce clothing website. Replaced with a
real shopping scene, chosen after frame-auditing 8 candidates
(ffmpeg frames at 15/50/85%): rejected a bright white-background
browsing clip with face-to-camera (8308011), a face-peeking-through-
hangers close-up (9594993), a rack clip where the shopper only appears
mid-video (853800), a phone-in-hand thrift close-up (8177621), a
discount-warehouse wide shot (4750039, lively but not premium), and
two bright talking-at-rack / hand-only close-ups (8030203, 8387364)
that felt less like customers shopping together.

- **Video:** "Women Shopping for Clothes" by Sam Lion on Pexels — two
  customers in a clothing boutique browse full racks, hold garments up
  against themselves and choose together, smiling; a dressed mannequin
  stands beside them. 13 seconds, landscape (3840×2160 master, 25 fps),
  no watermark, movement throughout, warm mid-tone colours (not washed
  out) so the white headline stays readable under the existing overlay.
  Page: https://www.pexels.com/video/women-shopping-for-clothes-5707909/
  - Desktop (min-width 1024px):
    `https://videos.pexels.com/video-files/5707909/5707909-hd_1280_720_25fps.mp4`
    (1280×720, 5,017,597 bytes, ~4.8 MB; the 1920px file is ~8.9 MB, so
    the lighter 720p file was chosen for fast loading)
  - Smaller screens:
    `https://videos.pexels.com/video-files/5707909/5707909-sd_640_360_25fps.mp4`
    (640×360, 1,104,812 bytes, ~1.1 MB)
  - **Licence:** Pexels free licence — free to use commercially, no
    attribution required.
  - Both URLs verified with `curl -I -L` on 2026-12-16:
    `200 video/mp4`.
- **Poster / fallback image:** matching Pexels still from the same video
  (customer holding a garment at the rack), visually checked:
  `https://images.pexels.com/videos/5707909/pexels-photo-5707909.jpeg?auto=compress&cs=tinysrgb&w=1920`
  (223,673 bytes, Pexels free licence), verified `200 image/jpeg` on
  2026-12-16.
- Only the three hero constants in `Home.jsx` changed; layout, headline,
  CTAs, trust line and overlay are untouched. No build/zip by the
  subagent — parent verifies and re-zips.

### Update — 16 December 2026 (video replaced, superseded by Update 2)

Client feedback on the first hero video ("Belts and Clothes at the
Boutique", Pexels 7668415): it was not good — mostly a wall was visible,
with little life or movement. It has been replaced with a lively runway
video, chosen after extracting and visually auditing frames from several
candidates (boutique browsing clips were either too bright/washed out or
too heavy at 10–19 MB; an empty-runway clip repeated the "just a wall"
problem).

- **Video:** "A Woman Walking down the Runway" by cottonbro studio on
  Pexels — a model in a black floral gown walks down an indoor runway
  toward the camera between illuminated pampas arrangements, ending in a
  close-up. 10 seconds, landscape (4096×2160 master, 25 fps), no
  watermark, real movement throughout, dark floor and decor keep the
  white headline readable under the existing overlay.
  Page: https://www.pexels.com/video/a-woman-walking-down-the-runway-9512045/
  - Desktop (min-width 1024px):
    `https://videos.pexels.com/video-files/9512045/9512045-hd_2048_1080_25fps.mp4`
    (2048×1080, ~7.1 MB)
  - Smaller screens:
    `https://videos.pexels.com/video-files/9512045/9512045-sd_960_506_25fps.mp4`
    (960×506, ~1.9 MB)
  - **Licence:** Pexels free licence — free to use commercially, no
    attribution required.
  - Both URLs verified with `curl -I -L` on 2026-12-16:
    `200 video/mp4`.
- **Poster / fallback image:** matching Pexels still from the same video
  (model mid-runway), so the hero paints instantly with the same scene:
  `https://images.pexels.com/videos/9512045/pexels-photo-9512045.jpeg?auto=compress&cs=tinysrgb&w=1920`
  (Pexels free licence), verified `200 image/jpeg` on 2026-12-16.
- Only the three hero constants in `Home.jsx` changed; layout, headline,
  CTAs, trust line and overlay are untouched.

### Original — 13 December 2026 (superseded)

- **Video:** "Belts and Clothes at the Boutique" by MART PRODUCTION on
  Pexels (7668415) — replaced 2026-12-16, see above.
- **Poster:** Unsplash clothing-store photo
  `photo-1441986300917-64674bd600d8` — still used in the homepage
  lookbook section, no longer the hero poster.

## Fallback behaviour

- The poster image renders underneath the video, so the hero paints
  instantly and is never blank while the video loads.
- If the video errors (`onError`), it is removed and the poster image
  stays as a static full-bleed hero. Headline, CTAs and trust line are
  unaffected.
- If a browser blocks autoplay, the poster shows instead — same layout.

## Verification (2026-12-13)

- `npm run build` in `frontend/` passes; both video URLs are present in
  the built JS chunk. Main chunk 342.83 kB, Admin chunk unchanged.
- `vite preview` serves `/` with 200.
- Final zip intentionally NOT updated yet — parent re-zips after review.
