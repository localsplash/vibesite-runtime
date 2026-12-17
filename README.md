# vibesite-runtime

The browser runtime shared by every VibeSite: the legacy set of behaviours Duda's runtime used to provide, rebuilt
without dependencies, plus the widgets Dudaport rebuilds (carousels, radius maps). One copy, served by a Deploy
module, so a fix here reaches every site at once.

| Behaviour | Hook in the page |
|---|---|
| Mobile menu drawer (open, close, Escape, tap outside, submenus) | `.hamburgerButton`, `#hamburger-drawer` |
| Missing images: retry the original, else hide the image and its empty tile | `onerror="handleImageLoadError(this)"`, `data-dm-image-path` |
| Click tracking: `vibesite:track` DOM event plus a `dataLayer` push | `onclick="return dm_gaq_push_event(...)"` |
| Scroll-in entrance animations (respects reduced motion) | `data-anim-extended` |
| Photo gallery View more / View less | `.photoGalleryViewAll`, `.photogallery-hidden-row` |
| Gallery lightbox: click to expand, with the description under the image, arrows, swipe, keyboard ([docs/gallery.md](docs/gallery.md)) | `[data-vs-gallery]` holding `<figure>`s with `<figcaption>`s (the standard); Duda's `.dmPhotoGallery .photoGalleryThumbs a:not([href])` with `data-image-url` (ports) |
| Sticky header | `data-scrollable-target` |
| Carousels (reviews, image sliders) | `[data-lsw-carousel]` |
| Radius maps | `[data-lsw-map]` |
| Calls to action: popups, bars, edge tabs ([docs/cta.md](docs/cta.md)), loaded only when the page has CTAs | `<script type="application/json" id="vibesite-config">` with `ctas` |
| Frequently asked questions ([docs/faq.md](docs/faq.md)), loaded only when the config has FAQ items | `<script type="application/json" id="vibesite-config">` with `faqs`; placed in `[data-vs-faq]` or a migrated Duda accordion |

Images that fail fire a `vibesite:image-missing` event with the src and page, for future reporting.

## How sites load it

The module runs in Deploy as **vibesite-runtime** (internal URL `http://vibesite-runtime:8080`, health path `/livez`).
Deploy's global env var `VIBESITE_RUNTIME_URL` points at it, and each site's Apache proxies `/vibesite-runtime/` there,
so pages link same-origin files:

```html
<link rel="stylesheet" href="/vibesite-runtime/v1/vibesite-runtime.css">
<script src="/vibesite-runtime/v1/vibesite-runtime.js" defer></script>
```

Files are cached for 5 minutes (then served stale for a day while revalidating), so a push reaches sites within minutes.
`v1` is the compatibility line: keep changes backward compatible; a breaking change goes in `src` as a new `v2` path.

If the module is down, every site loses these behaviours (pages still render). Keep it boring.

## Site config and plugins

The site build writes `<script type="application/json" id="vibesite-config">` into each page. It holds the non-secret
subset of `data/site.json` (`business.telephone`, `business.openingHoursSpecification`, `brand`) and `config/cta.json`.
The runtime exposes it as `window.vibesite.config`. `window.vibesite.track(name, data)` dispatches a `vibesite:<name>`
DOM event and pushes `{event: name, ...data}` to `dataLayer`. Every plugin reports through it.

The runtime also records two visitor markers that plugins read:
- `vs_lead_at`: a `vibesite:lead` event, sent by the site's form script and the CTA form.
- `vs_call_at`: any `tel:` link click.

Plugins live next to the runtime as `<name>.js` and `<name>.css`, and load only on pages whose config needs them.
The CTA plugin's contract is [`src/cta.schema.json`](src/cta.schema.json), served as `/vibesite-runtime/v1/cta.schema.json`.
Its guide for people and agents is [`docs/cta.md`](docs/cta.md), served as `/vibesite-runtime/v1/docs/cta.md`.

## Site repository contracts

The two JSON files every VibeSite repository carries are specified here, as JSON Schema plus a guide for people and agents:

| File in a site repository | Schema (served under `/vibesite-runtime/v1/`) | Guide |
|---|---|---|
| `data/site.json`, business facts owned by Deploy's Site registry | [`src/site.schema.json`](src/site.schema.json) | [`docs/site-json.md`](docs/site-json.md) |
| `config/cta.json`, calls to action | [`src/cta.schema.json`](src/cta.schema.json) | [`docs/cta.md`](docs/cta.md) |
| `config/faq.json`, frequently asked questions | [`src/faq.schema.json`](src/faq.schema.json) | [`docs/faq.md`](docs/faq.md) |

Deploy copies both schemas into every site repository as `build/*.schema.json`, and the site build validates against
them (`app/sitekit/` in localsplash/deploy keeps the copies). A schema change here needs the same change there, and a
Groomer migration to reach existing sites.

## Testing

`docker build .` fails if a script doesn't parse. `node tests/cta.test.mjs` runs the CTA plugin's browser tests
(Playwright) against a fixture page. Set `CTA_SHOTS=/tmp/shots` to save screenshots. For behaviour, run headless Chrome with
`--remote-debugging-port=9333` and inject the local files into a live site:

```sh
node tests/smoke.mjs https://stevespoke.site.localsplash.ai/ /tmp/menu.png \
  '["document.querySelector(\".hamburgerButton\").click(); document.body.classList.contains(\"layout-drawer_open\")"]'
```
