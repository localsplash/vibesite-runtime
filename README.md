# vibesite-runtime

The browser runtime shared by every VibeSite: the small set of behaviours Duda's runtime used to provide, rebuilt
without dependencies, plus the widgets Dudaport rebuilds (carousels, radius maps). One copy, served by a Deploy
module, so a fix here reaches every site at once.

| Behaviour | Hook in the page |
|---|---|
| Mobile menu drawer (open, close, Escape, tap outside, submenus) | `.hamburgerButton`, `#hamburger-drawer` |
| Missing images: retry the original, else hide the image and its empty tile | `onerror="handleImageLoadError(this)"`, `data-dm-image-path` |
| Click tracking: `vibesite:track` DOM event plus a `dataLayer` push | `onclick="return dm_gaq_push_event(...)"` |
| Scroll-in entrance animations (respects reduced motion) | `data-anim-extended` |
| Photo gallery View more / View less | `.photoGalleryViewAll`, `.photogallery-hidden-row` |
| Sticky header | `data-scrollable-target` |
| Carousels (reviews, image sliders) | `[data-lsw-carousel]` |
| Radius maps | `[data-lsw-map]` |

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

## Testing

`docker build .` fails if the script doesn't parse. For behaviour, run headless Chrome with
`--remote-debugging-port=9333` and inject the local files into a live site:

```sh
node tests/smoke.mjs https://stevespoke.site.localsplash.ai/ /tmp/menu.png \
  '["document.querySelector(\".hamburgerButton\").click(); document.body.classList.contains(\"layout-drawer_open\")"]'
```
