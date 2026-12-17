/* vibesite-runtime v1: the behaviours Duda's runtime gave VibeSite pages, rebuilt small and dependency-free.
   Served by the vibesite-runtime module; each site proxies /vibesite-runtime/ to it, so a fix here reaches every site.
   - Mobile menu drawer: .hamburgerButton opens and closes #hamburger-drawer (Duda's layout-drawer_open classes).
   - Missing images: handleImageLoadError (Duda's onerror hook) retries data-dm-image-path, then hides the image.
   - Click tracking: dm_gaq_push_event (Duda's onclick hook) becomes a 'vibesite:track' event and a dataLayer push.
   - Entrance animations: [data-anim-extended] elements fade and slide in as they scroll into view.
   - Photo galleries: "View more" / "View less" for rows Duda hid (.photogallery-hidden-row).
   - Gallery lightbox: [data-vs-gallery] figures (docs/gallery.md) and .dmPhotoGallery tiles without a link open full
     screen (arrows, swipe, Escape, captions from figcaption).
   - Sticky headers: [data-scrollable-target] gets scroll-responder_set once the page scrolls past its threshold.
   - Carousels: [data-lsw-carousel] (Dudaport's reviews and image sliders): arrows, dots, autoplay, swipe.
   - Radius maps: [data-lsw-map] (Dudaport's map widget): Google Map with a marker and a service-radius circle.
   - Site config: <script type="application/json" id="vibesite-config"> (written by the site build) becomes
     window.vibesite.config, and window.vibesite.track(name, data) emits a DOM event and a dataLayer push.
   - Plugins: cta.js/cta.css (calls to action, see docs/cta.md) and faq.js/faq.css (frequently asked questions, see
     docs/faq.md) load only on pages whose config has CTAs or FAQ items. */
(function () {
  'use strict';
  if (window.vibesiteRuntime) return;
  window.vibesiteRuntime = { version: 1 };
  var each = function (sel, fn, root) { Array.prototype.forEach.call((root || document).querySelectorAll(sel), fn); };
  // Plugins load from wherever this file was served (normally /vibesite-runtime/v1/).
  var BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^/]*([?#].*)?$/, '') : '/vibesite-runtime/v1/';
  })();

  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent('vibesite:' + name, { detail: detail })); } catch (e) { /* old browser */ }
  }

  // ------------------------------------------------------------ site config and tracking
  function readConfig() {
    var el = document.getElementById('vibesite-config');
    if (!el) return {};
    try { var c = JSON.parse(el.textContent || '{}'); return c && typeof c === 'object' ? c : {}; } catch (e) { return {}; }
  }
  var vibesite = window.vibesite = window.vibesite || {};
  vibesite.config = readConfig();
  vibesite.base = BASE;
  // One way for every plugin to report: a 'vibesite:<name>' DOM event and a dataLayer push GTM can trigger on.
  vibesite.track = function (name, data) {
    var d = {};
    for (var k in data || {}) if (Object.prototype.hasOwnProperty.call(data, k)) d[k] = data[k];
    emit(name, d);
    d.event = name;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(d);
  };
  function store(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }
  // Visitor markers other plugins read: a lead was sent (any form) or a phone link was tapped.
  document.addEventListener('vibesite:lead', function () { store('vs_lead_at', String(Date.now())); });
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a) { store('vs_call_at', String(Date.now())); emit('call', { href: a.getAttribute('href'), page: location.pathname }); }
  }, true);

  function loadPlugin(name) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = BASE + name + '.css';
    document.head.appendChild(link);
    var s = document.createElement('script');
    s.src = BASE + name + '.js';
    s.async = true;
    document.head.appendChild(s);
  }

  // ------------------------------------------------------------ missing images
  // Duda pages call handleImageLoadError(this) from <img onerror>. Defined at once (not on DOMContentLoaded) so images
  // that fail after this script runs are handled; images that failed before it loaded are swept up in images().
  function imageFailed(img) {
    if (!img || img.getAttribute('data-vs-missing')) return;
    var original = img.getAttribute('data-dm-image-path');
    if (original && img.getAttribute('src') !== original) {
      img.removeAttribute('data-dm-image-path');
      img.removeAttribute('srcset');
      img.setAttribute('src', original);
      return;
    }
    img.setAttribute('data-vs-missing', '');
    img.style.display = 'none';
    // A gallery tile or slide that is only this image would be an empty box: hide it too.
    var box = img.closest && img.closest('.photoGalleryThumbs, .lsw-slide');
    if (box && !box.querySelector('img:not([data-vs-missing])') && !(box.textContent || '').trim()) box.style.display = 'none';
    emit('image-missing', { src: img.currentSrc || img.getAttribute('src') || '', page: location.pathname });
  }
  window.handleImageLoadError = imageFailed;
  function images() {
    each('img', function (img) { if (img.complete && img.getAttribute('src') && img.naturalWidth === 0) imageFailed(img); });
    document.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'IMG') imageFailed(e.target); }, true);
  }

  // ------------------------------------------------------------ click tracking
  // Duda's buttons run `return dm_gaq_push_event(...)`; returning true keeps the link working.
  window.dm_gaq_push_event = function (category, action, label) {
    var detail = { category: category || '', action: action || '', label: label || '', page: location.pathname };
    emit('track', detail);
    if (Array.isArray(window.dataLayer)) window.dataLayer.push({ event: 'vibesite_click', vibesite: detail });
    return true;
  };

  // ------------------------------------------------------------ mobile menu drawer
  function drawer() {
    var panel = document.getElementById('hamburger-drawer');
    var buttons = document.querySelectorAll('.hamburgerButton');
    if (!panel || !buttons.length) return;
    var root = document.documentElement, body = document.body, lastButton = null;
    function isOpen() { return body.classList.contains('layout-drawer_open'); }
    function set(open) {
      body.classList.toggle('layout-drawer_open', open);
      panel.classList.toggle('layout-drawer_animate', open);
      // Duda ships the closed drawer inert and aria-hidden, so its links can't be reached until it opens.
      if (open) { panel.removeAttribute('inert'); panel.setAttribute('aria-hidden', 'false'); }
      else { panel.setAttribute('inert', ''); panel.setAttribute('aria-hidden', 'true'); }
      root.style.overflow = open ? 'hidden' : '';
      if (open) panel.style.height = 'calc(100% + 0px)'; else panel.style.removeProperty('height');
      each('.hamburgerButton', function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
      if (!open && lastButton && panel.contains(document.activeElement)) lastButton.focus();
    }
    each('.hamburgerButton', function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); lastButton = b; set(!isOpen()); });
    });
    // Close on a tap outside the drawer (the dimmed page), on Escape, and when a link in the drawer is followed.
    document.addEventListener('click', function (e) {
      if (!isOpen()) return;
      var t = e.target;
      if (t.closest && (t.closest('.hamburgerButton') || t.closest('#hamburger-drawer'))) {
        var a = t.closest('#hamburger-drawer a[href]');
        if (a && !a.closest('.unifiednav__item-wrap.has-sub-items > a[href="#"]') && a.getAttribute('href').charAt(0) !== '#') set(false);
        return;
      }
      set(false);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) set(false); });
    // Submenus in the drawer ("Our Services"): a tap on a parent link that goes nowhere (href="#"), or on its arrow, opens them.
    each('#hamburger-drawer .unifiednav__item-wrap', function (li) {
      var sub = li.querySelector(':scope > .unifiednav__container');
      var link = li.querySelector(':scope > a');
      if (!sub || !link) return;
      link.addEventListener('click', function (e) {
        var href = link.getAttribute('href') || '#';
        if (href !== '#' && !(e.target.classList && e.target.classList.contains('icon'))) return;
        e.preventDefault(); e.stopPropagation();
        var open = !sub.classList.contains('vs-sub-open');
        sub.classList.toggle('vs-sub-open', open);
        li.classList.toggle('unifiednav__item-wrap_open', open);
        li.setAttribute('aria-expanded', open ? 'true' : 'false');
        each('a', function (x) { x.setAttribute('tabindex', open ? '0' : '-1'); }, sub);
      });
    });
  }

  // ------------------------------------------------------------ entrance animations
  function decodeAnim(el) {
    try { return JSON.parse(atob(el.getAttribute('data-anim-extended') || '')); } catch (e) { return null; }
  }
  function animations() {
    var els = document.querySelectorAll('[data-anim-extended]');
    if (!els.length || !('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var mobile = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
    var shift = { up: '0, 40px', down: '0, -40px', left: '40px, 0', right: '-40px, 0' };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        var el = en.target;
        requestAnimationFrame(function () { el.classList.add('vs-anim-in'); });
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    Array.prototype.forEach.call(els, function (el) {
      var cfg = decodeAnim(el) || {};
      var a = (mobile && cfg.mobile) || cfg.desktop || cfg.tablet || cfg.mobile;
      if (!a || a.trigger !== 'entrance') return;
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.9 && r.bottom > 0) return;  // already on screen: show it as is, no flash
      var name = String(a.animation || '').toLowerCase();
      var move = name.indexOf('fade') === 0 && name !== 'fadein' ? (shift[a.dir] || shift.up) : '0, 0';
      var k = Math.max(0.2, Math.min(1, Number(a.intensity) || 0.5));
      el.style.setProperty('--vs-anim-from', 'translate(' + move.split(', ').map(function (v) { return 'calc(' + v + ' * ' + k * 2 + ')'; }).join(', ') + ')');
      el.style.setProperty('--vs-anim-duration', (Number(a.duration) || 1) + 's');
      el.style.setProperty('--vs-anim-delay', (Number(a.delay) || 0) + 's');
      el.classList.add('vs-anim');
      io.observe(el);
    });
  }

  // ------------------------------------------------------------ photo galleries
  function galleries() {
    each('.photoGalleryViewAll', function (btn) {
      var gallery = btn.closest('.dmPhotoGallery') || btn.parentNode;
      var rows = gallery.querySelectorAll('.photogallery-hidden-row');
      if (!rows.length) { btn.style.display = 'none'; return; }
      Array.prototype.forEach.call(rows, function (r) { r.setAttribute('data-vs-hidden-row', ''); });
      var more = btn.getAttribute('data-viewall') || 'View more', less = btn.getAttribute('data-viewless') || 'View less';
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
      btn.setAttribute('aria-expanded', 'false');
      function toggle() {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        each('[data-vs-hidden-row]', function (r) { r.classList.toggle('photogallery-hidden-row', !open); }, gallery);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? less : more;
      }
      btn.addEventListener('click', toggle);
      btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    });
  }

  // ------------------------------------------------------------ gallery lightbox
  // Two kinds of gallery open full screen, with arrows, swipe, keyboard and captions:
  // 1. The standard contract (docs/gallery.md), for any site: a [data-vs-gallery] element holding <figure>s, each
  //    with an <img> and an optional <figcaption> (the description shown in the viewer). Full-size image: the item's
  //    data-full, else an <a href> to an image file around the <img>, else the largest srcset entry, else src.
  // 2. Duda's markup, kept by Dudaport ports: a .dmPhotoGallery tile without a link (an <a> without href holding the
  //    full-size image in data-image-url). Tiles with an href (Duda's "has-link") keep navigating. The image shown is
  //    the tile's data-image-url when it is on this site, else the tile's own <img> (older ports kept Duda CDN URLs).
  var DUDA = '.dmPhotoGallery .photoGalleryThumbs a:not([href])';
  var STD = '[data-vs-gallery]';
  var IMAGE_URL = /\.(?:jpe?g|png|webp|avif|gif)(?:[?#].*)?$/i;
  var clean = function (s) { return (s || '').replace(/\s+/g, ' ').trim(); };
  function onSite(url) { return /^\/(?!\/)/.test(url) || url.indexOf(location.origin + '/') === 0; }
  function largestSrc(img) {
    var best = '', bw = 0;
    (img.getAttribute('srcset') || '').split(',').forEach(function (part) {
      var m = clean(part).match(/^(\S+)\s+(\d+)w$/);
      if (m && +m[2] > bw) { bw = +m[2]; best = m[1]; }
    });
    return best || img.currentSrc || img.getAttribute('src') || '';
  }
  // Standard items: each <figure> holding an image, plus images not in a figure; [data-vs-gallery-skip] opts out.
  function stdItems(g) {
    var out = [];
    each('figure, img', function (el) {
      if (el.closest('[data-vs-gallery-skip]')) return;
      if (el.tagName === 'FIGURE') { if (el.querySelector('img')) out.push(el); }
      else if (!el.closest('figure')) out.push(el);
    }, g);
    return out;
  }
  function stdLink(item) { // an <a href> to an image file around the image
    var img = item.tagName === 'IMG' ? item : item.querySelector('img');
    var a = img && img.closest('a[href]');
    return a && (item.contains(a) || a.contains(item)) && IMAGE_URL.test(a.getAttribute('href')) ? a : null;
  }
  function isStd(el) { return !!(el.closest && el.closest(STD)) && !el.matches(DUDA); }
  function fullImage(el) {
    if (isStd(el)) {
      var img = el.tagName === 'IMG' ? el : el.querySelector('img');
      var link = stdLink(el);
      return el.getAttribute('data-full') || (img && img.getAttribute('data-full')) ||
        (link && link.getAttribute('href')) || (img ? largestSrc(img) : '');
    }
    var url = el.getAttribute('data-image-url') || '';
    var dimg = el.querySelector('img');
    var src = dimg && (dimg.getAttribute('src') || '');
    if (url && onSite(url)) return url;
    return src || url;
  }
  function tileText(el) {
    var img = el.tagName === 'IMG' ? el : el.querySelector('img');
    var alt = img ? clean(img.getAttribute('alt')) : '';
    var tile = isStd(el) ? el : (el.closest('.photoGalleryThumbs') || el);
    var pick = function (sel) { var x = tile.querySelector(sel); return x ? clean(x.textContent) : ''; };
    if (isStd(el)) {
      var cap = el.tagName === 'FIGURE' ? el.querySelector('figcaption') : null;
      var title = clean(el.getAttribute('data-title')) || (cap ? pick('[data-caption-title]') : '');
      var text = el.getAttribute('data-caption') !== null ? clean(el.getAttribute('data-caption')) :
        cap ? (title && cap.querySelector('[data-caption-title]') ? pick('[data-caption-text]') : clean(cap.textContent)) : '';
      return { title: title, text: text === title ? '' : text, alt: alt };
    }
    return { title: pick('.caption-title'), text: pick('.caption-text'), alt: alt };
  }
  function lightbox() {
    if (!document.querySelector(DUDA + ', ' + STD)) return;
    var box, imgEl, capEl, countEl, prevBtn, nextBtn, list = [], cur = 0, opener = null, startX = null;
    // The images a visitor can see in this gallery: not rows still behind "View more", not tiles hidden as missing.
    function tiles(clicked) {
      var std = isStd(clicked);
      var all = std ? stdItems(clicked.closest(STD)) : clicked.closest('.dmPhotoGallery').querySelectorAll(DUDA);
      return Array.prototype.filter.call(all, function (a) {
        var img = a.tagName === 'IMG' ? a : a.querySelector('img');
        return a === clicked || (fullImage(a) && a.getClientRects().length > 0 && !(img && img.hasAttribute('data-vs-missing')));
      });
    }
    function build() {
      box = document.createElement('div');
      box.className = 'vs-lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Image viewer');
      box.hidden = true;
      box.innerHTML = '<figure class="vs-lightbox__figure"><img class="vs-lightbox__img" alt="">' +
        '<figcaption class="vs-lightbox__caption"></figcaption></figure>' +
        '<span class="vs-lightbox__count" aria-live="polite"></span>' +
        '<button type="button" class="vs-lightbox__close" aria-label="Close">×</button>' +
        '<button type="button" class="vs-lightbox__prev" aria-label="Previous image">‹</button>' +
        '<button type="button" class="vs-lightbox__next" aria-label="Next image">›</button>';
      document.body.appendChild(box);
      imgEl = box.querySelector('.vs-lightbox__img');
      capEl = box.querySelector('.vs-lightbox__caption');
      countEl = box.querySelector('.vs-lightbox__count');
      prevBtn = box.querySelector('.vs-lightbox__prev');
      nextBtn = box.querySelector('.vs-lightbox__next');
      box.querySelector('.vs-lightbox__close').addEventListener('click', close);
      prevBtn.addEventListener('click', function () { show(cur - 1); });
      nextBtn.addEventListener('click', function () { show(cur + 1); });
      box.addEventListener('click', function (e) { if (e.target === box || e.target.classList.contains('vs-lightbox__figure')) close(); });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        else if (e.key === 'ArrowLeft') show(cur - 1);
        else if (e.key === 'ArrowRight') show(cur + 1);
        else if (e.key === 'Tab') { // keep focus inside the viewer
          var f = Array.prototype.filter.call(box.querySelectorAll('button'), function (b) { return !b.hidden; });
          var i = f.indexOf(document.activeElement);
          e.preventDefault();
          f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
        }
      });
      box.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
      box.addEventListener('touchend', function (e) {
        if (startX === null) return;
        var dx = e.changedTouches[0].clientX - startX; startX = null;
        if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }
    function show(i) {
      if (!list.length) return;
      cur = (i + list.length) % list.length;
      var a = list[cur], t = tileText(a);
      imgEl.src = fullImage(a);
      imgEl.alt = t.alt || t.title || '';
      capEl.innerHTML = '';
      if (t.title) { var b = document.createElement('strong'); b.textContent = t.title; capEl.appendChild(b); }
      if (t.text) { var s = document.createElement('span'); s.textContent = t.text; capEl.appendChild(s); }
      capEl.hidden = !(t.title || t.text);
      var many = list.length > 1;
      prevBtn.hidden = nextBtn.hidden = countEl.hidden = !many;
      countEl.textContent = many ? (cur + 1) + ' / ' + list.length : '';
    }
    function open(a) {
      if (!box) build();
      list = tiles(a);
      opener = a;
      box.hidden = false;
      document.documentElement.classList.add('vs-lightbox-open');
      show(Math.max(0, list.indexOf(a)));
      box.querySelector('.vs-lightbox__close').focus();
      vibesite.track('gallery_open', { image: imgEl.getAttribute('src') });
    }
    function close() {
      box.hidden = true;
      imgEl.removeAttribute('src');
      document.documentElement.classList.remove('vs-lightbox-open');
      if (opener && opener.focus) opener.focus();
    }
    function mark(a) {
      if (!fullImage(a)) return;
      a.classList.add('vs-lightbox-trigger');
      a.setAttribute('role', 'button');
      a.setAttribute('tabindex', '0');
      if (!a.getAttribute('aria-label')) {
        var t = tileText(a), label = t.title || (isStd(a) ? t.alt || t.text : '');
        a.setAttribute('aria-label', 'View larger image' + (label ? ': ' + label : ''));
      }
    }
    each(DUDA, mark);
    each(STD, function (g) { stdItems(g).forEach(mark); });
    // The item a click or key press belongs to. Delegated, so tiles revealed later ("View more") work too. A click on a
    // caption counts as a click on its tile, unless it lands on a link or button of the caption's own.
    function itemFor(target) {
      if (!target.closest) return null;
      var a = target.closest(DUDA);
      if (a) return a;
      var g = target.closest(STD);
      if (g) {
        var item = stdItems(g).filter(function (x) { return x.contains(target); })[0];
        if (!item) return null;
        var ctl = target.closest('a[href], button, input, select, textarea');
        if (ctl && ctl !== item && item.contains(ctl) && ctl !== stdLink(item)) return null;
        return item;
      }
      var tile = target.closest('.dmPhotoGallery .photoGalleryThumbs');
      if (!tile || target.closest('a[href], button, input, select, textarea')) return null;
      return tile.querySelector(DUDA);
    }
    document.addEventListener('click', function (e) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      var a = itemFor(e.target);
      if (!a || !fullImage(a)) return;
      e.preventDefault();
      open(a);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var a = itemFor(e.target);
      if (!a || (e.target !== a && e.target !== stdLink(a)) || !fullImage(a)) return;
      e.preventDefault();
      open(a);
    });
  }

  function stickyHeaders() {
    var headers = Array.prototype.slice.call(document.querySelectorAll('[data-scrollable-target]'));
    if (!headers.length) return;
    function update() {
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      headers.forEach(function (h) {
        var threshold = parseInt(h.getAttribute('data-scrollable-target-threshold') || '1', 10) || 1;
        h.classList.toggle('scroll-responder_set', y >= threshold);
      });
    }
    window.addEventListener('scroll', update, { passive: true });
    update();
  }

  function carousel(viewport) {
    var track = viewport.querySelector('.lsw-track');
    if (!track) return;
    var slides = Array.prototype.slice.call(track.children);
    if (slides.length < 2) return;
    var autoplay = viewport.getAttribute('data-autoplay') === 'true';
    var speed = Math.max(1500, parseInt(viewport.getAttribute('data-speed') || '3000', 10) || 3000);
    // Like the Duda (slick) carousels these replace, autoplay and the slide transition run whatever the visitor's
    // reduced-motion setting is; hovering, touching or keyboard focus pauses autoplay.
    var dotsWrap = null, timer = null, paused = false, anim = null;

    function perView() {
      var w = slides[0].getBoundingClientRect().width || 1;
      return Math.max(1, Math.round(track.clientWidth / w));
    }
    function pages() { return Math.max(1, slides.length - perView() + 1); }
    function current() {
      var w = slides[0].getBoundingClientRect().width || 1;
      return Math.round(track.scrollLeft / w);
    }
    // The slide is animated here rather than with scrollTo({behavior: 'smooth'}), which browsers skip when smooth
    // scrolling is turned off. Scroll snapping is suspended during the animation so it does not fight each frame.
    function go(i) {
      var n = pages();
      i = ((i % n) + n) % n;
      var from = track.scrollLeft, to = slides[i].offsetLeft - track.offsetLeft, start = null, ms = 450;
      if (anim) cancelAnimationFrame(anim);
      if (Math.abs(to - from) < 1) return;
      track.style.scrollSnapType = 'none';
      function frame(t) {
        if (start === null) start = t;
        var k = Math.min(1, (t - start) / ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        track.scrollLeft = from + (to - from) * e;
        if (k < 1) { anim = requestAnimationFrame(frame); } else { anim = null; track.style.scrollSnapType = ''; renderDots(); }
      }
      anim = requestAnimationFrame(frame);
    }
    function button(cls, label, text, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.textContent = text;
      b.addEventListener('click', function () { fn(); restart(); });
      return b;
    }
    if (viewport.getAttribute('data-arrows') !== 'false') {
      viewport.appendChild(button('lsw-prev', 'Previous', '‹', function () { go(current() - 1); }));
      viewport.appendChild(button('lsw-next', 'Next', '›', function () { go(current() + 1); }));
    }
    function renderDots() {
      if (viewport.getAttribute('data-dots') === 'false') return;
      if (!dotsWrap) {
        dotsWrap = document.createElement('div');
        dotsWrap.className = 'lsw-dots';
        viewport.parentNode.insertBefore(dotsWrap, viewport.nextSibling);
      }
      var n = pages(), cur = Math.min(current(), n - 1);
      if (dotsWrap.children.length !== n) {
        dotsWrap.innerHTML = '';
        for (var i = 0; i < n; i++) {
          (function (k) {
            dotsWrap.appendChild(button('lsw-dot', 'Go to slide ' + (k + 1), '', function () { go(k); }));
          })(i);
        }
      }
      Array.prototype.forEach.call(dotsWrap.children, function (d, k) { d.setAttribute('aria-current', k === cur ? 'true' : 'false'); });
    }
    function restart() {
      if (timer) clearInterval(timer);
      timer = null;
      if (autoplay) timer = setInterval(function () { if (!paused && !document.hidden) go(current() + 1); }, speed);
    }
    // Autoplay pauses while the pointer is over the carousel or a keyboard user is in it. A mouse click on an arrow also
    // focuses it, so focus pauses only when it is keyboard focus; otherwise autoplay would stop for good after a click.
    function keyboardFocus(e) { try { return e.target.matches(':focus-visible'); } catch (err) { return false; } }
    viewport.addEventListener('mouseenter', function () { paused = true; });
    viewport.addEventListener('mouseleave', function () { paused = false; });
    viewport.addEventListener('focusin', function (e) { if (keyboardFocus(e)) paused = true; });
    viewport.addEventListener('focusout', function () { paused = false; });
    viewport.addEventListener('touchstart', function () { paused = true; }, { passive: true });
    viewport.addEventListener('touchend', function () { paused = false; }, { passive: true });
    var t = null;
    track.addEventListener('scroll', function () { clearTimeout(t); t = setTimeout(renderDots, 80); }, { passive: true });
    window.addEventListener('resize', renderDots);
    renderDots();
    restart();
  }

  function maps() {
    var els = Array.prototype.slice.call(document.querySelectorAll('[data-lsw-map]'));
    if (!els.length) return;
    window.lswInitMaps = function () {
      els.forEach(function (el) {
        var center = { lat: parseFloat(el.getAttribute('data-lat')), lng: parseFloat(el.getAttribute('data-lng')) };
        if (isNaN(center.lat) || isNaN(center.lng)) return;
        var map = new google.maps.Map(el, { center: center, zoom: parseInt(el.getAttribute('data-zoom') || '10', 10) });
        var marker = { position: center, map: map };
        if (el.getAttribute('data-marker')) marker.icon = el.getAttribute('data-marker');
        new google.maps.Marker(marker);
        var radius = parseFloat(el.getAttribute('data-radius-m') || '');
        if (radius > 0) {
          var color = el.getAttribute('data-color') || '#aa1010';
          new google.maps.Circle({ map: map, center: center, radius: radius, strokeColor: color, strokeOpacity: 0.8,
                                   strokeWeight: 2, fillColor: color, fillOpacity: 0.2 });
        }
      });
    };
    var s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(els[0].getAttribute('data-key')) +
            '&loading=async&callback=lswInitMaps';
    s.async = true;
    document.head.appendChild(s);
  }

  function init() {
    images();
    drawer();
    animations();
    galleries();
    lightbox();
    stickyHeaders();
    Array.prototype.forEach.call(document.querySelectorAll('[data-lsw-carousel]'), carousel);
    maps();
    if (Array.isArray(vibesite.config.ctas) && vibesite.config.ctas.length) loadPlugin('cta');
    if (Array.isArray(vibesite.config.faqs) && vibesite.config.faqs.length) loadPlugin('faq');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
