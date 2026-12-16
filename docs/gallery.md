# Click-expand (photo galleries that open full screen)

**"Click-expand"** is the name people use for this feature. When a request says click-expand, click to expand,
lightbox, zoom, "make the photos open bigger" or similar for images on a page, it means: wrap the images in a
`data-vs-gallery` element as described here. That is the whole implementation.

Every VibeSite gets a full-screen image viewer from the shared runtime. **Don't write your own lightbox and don't add a
lightbox library**: mark the gallery up as below and the runtime does the rest, on every page that loads
`/vibesite-runtime/v1/vibesite-runtime.js` and `vibesite-runtime.css`.

What visitors get: click or tap an image to open it full screen, with its description under it. Arrows, swipe and the
← → keys move through the gallery; Escape, the × button or a click on the backdrop closes it. Focus stays inside the
viewer and returns to the image afterwards, and the page doesn't scroll behind it. Each open is tracked as
`gallery_open` (a `vibesite:gallery_open` event and a `dataLayer` push).

## The markup

Put `data-vs-gallery` on the element that holds the gallery. Each image is a `<figure>` with one `<img>` and, if it
has a description, a `<figcaption>`. The figcaption is what the viewer shows under the expanded image.

```html
<ul class="gallery" data-vs-gallery>
  <li>
    <figure>
      <img src="/assets/images/panel-800.webp"
           srcset="/assets/images/panel-800.webp 800w, /assets/images/panel-1600.webp 1600w"
           sizes="(max-width: 700px) 100vw, 320px" width="1600" height="1200" loading="lazy"
           alt="New 200 amp panel on a garage wall">
      <figcaption>New 200 amp panel with labelled breakers, La Quinta.</figcaption>
    </figure>
  </li>
  …
</ul>
```

That is all that is required. Any element works as the container (`<ul>`, `<div>`, `<section>`); one page can have
several galleries, and the arrows move only within the gallery that was clicked.

### Which image is shown full size

The first of these that the figure has:

1. `data-full="/assets/images/panel-2400.webp"` on the `<figure>` (or the `<img>`).
2. A link to an image file around the `<img>`: `<a href="/assets/images/panel-2400.webp"><img …></a>`. The viewer opens
   instead of the browser following the link, and without JavaScript the link still shows the image.
3. The widest entry in the `<img>`'s `srcset` (by its `w` value).
4. The `<img>`'s `src`.

So with a `srcset` you don't need anything else. Don't point any of these at another domain (Duda's CDN or a stock
site): serve images from the site's own `/assets/`.

### What the viewer shows as the description

- The `<figcaption>`'s text, in full. Write it for people: what the photo shows, where, and what work was done. Keep it
  to a sentence or two.
- For a heading plus text, mark the parts: `<figcaption><span data-caption-title>Kitchen remodel</span>
  <span data-caption-text>Island, pendants and under-cabinet lights.</span></figcaption>`. The viewer shows the title in
  bold above the text.
- To show something different in the viewer than under the thumbnail, set `data-caption="…"` (and optionally
  `data-title="…"`) on the `<figure>`. `data-caption=""` shows no description.
- No figcaption: no description; the image's `alt` is still read to screen readers.

Keep `alt` and the figcaption different jobs: `alt` describes the image for someone who can't see it; the figcaption
is the visible description. They may say the same thing, but don't leave `alt` empty to avoid repeating it.

### Links and exclusions

- A link inside a figcaption (`<a href="/electrical/">Electrical services</a>`) still navigates; clicking anywhere else
  on the figure opens the viewer.
- A figure that should link to a page instead of expanding: leave it out of the `data-vs-gallery` element, or put
  `data-vs-gallery-skip` on it (or on an ancestor inside the gallery).
- An `<img>` directly inside the gallery, without a `<figure>`, also opens, with no description.

## Rules

- Don't add `onclick` handlers, `role`, `tabindex` or a zoom cursor to gallery items: the runtime adds
  `role="button"`, `tabindex="0"`, an `aria-label` ("View larger image: …") and the class `vs-lightbox-trigger`.
- Style the thumbnails however the site needs. Don't restyle the viewer (`.vs-lightbox*`); ask for a runtime change.
- Thumbnails can be cropped (`object-fit: cover`); the viewer always shows the whole image.
- Images added after the page loads (a "show more" button that un-hides them) work too; hidden ones are left out of the
  arrows until they are visible.

## Check it

Open the gallery page, click an image, and confirm: the large image and its description appear, the arrows and
← → keys move, Escape closes, and on a phone-sized window a swipe moves. In the browser console,
`document.querySelectorAll('.vs-lightbox-trigger').length` should equal the number of images in the gallery. Zero
means the page doesn't load the runtime or the container lacks `data-vs-gallery`.

## If the site doesn't load the runtime yet

Some older or hand-built repositories don't. Check the deployed site: `/vibesite-runtime/v1/vibesite-runtime.js` must
return JavaScript, and every page's `<head>` must have

```html
<link rel="stylesheet" href="/vibesite-runtime/v1/vibesite-runtime.css">
<script src="/vibesite-runtime/v1/vibesite-runtime.js" defer></script>
```

Add the two tags wherever the repository builds its `<head>` (a template or a build script). If that URL returns 404,
the site's web server doesn't proxy the runtime: repositories in the standard layout get the proxy from Deploy, so
this only applies to a repository with its own server config. Deploy gives every site the environment variable
`VIBESITE_RUNTIME_URL`; for Apache (with `mod_rewrite`, `mod_proxy` and `mod_proxy_http` loaded) the rule is:

```apache
PassEnv VIBESITE_RUNTIME_URL
RewriteEngine On
RewriteCond %{ENV:VIBESITE_RUNTIME_URL} !^$
RewriteRule ^/vibesite-runtime/(v[0-9]+/(?:docs/)?[A-Za-z0-9_.-]+[.](?:js|css|json|md))$ %{ENV:VIBESITE_RUNTIME_URL}/$1 [P,L]
RewriteRule ^/vibesite-runtime/(v[0-9]+/(?:docs/)?[A-Za-z0-9_.-]+[.](?:js|css|json|md))$ http://vibesite-runtime:8080/$1 [P,L]
```

Put it in the server config (a `<VirtualHost>` or the main config), not in `.htaccess`, where the paths have no
leading slash. The runtime also brings the rest of the shared behaviour (click tracking, calls to action), so this is
worth doing once for the whole site rather than only for the gallery.

## Sites migrated from Duda

Pages Dudaport converted keep Duda's gallery markup (`.dmPhotoGallery`, tiles with `data-image-url`, captions in
`.caption-title` and `.caption-text`). The runtime expands those tiles too, so leave them as they are. When you rebuild
such a gallery by hand, use the markup above.
