/* vibesite-runtime v1 FAQ plugin: frequently asked questions from the site's config/faq.json (embedded by the site build
   in <script type="application/json" id="vibesite-config"> as "faqs"). Loaded by vibesite-runtime.js only when the
   config has FAQ items. The contract is faq.schema.json; docs/faq.md explains it for people and agents.

   Where items go, per page:
   - every element with data-vs-faq (a placeholder; its value, if any, names a group), else
   - every migrated Duda accordion, [data-element-type="ssraccordion"], which is replaced in place.
   A page with neither is left alone. If no enabled item matches the page, the existing content stays as it is.
   Items: enabled !== false, pages match, sorted by rank (stable). Answers are HTML, sanitized to a safe subset.
   Each rendered list gets a FAQPage JSON-LD block, unless the page already has one.
   Each question carries a chevron (a real element, so legacy page CSS aimed at ::after cannot hide it) that turns when
   the item opens, and the answer slides open and closed in about 180ms (instant with prefers-reduced-motion).
   Events (window.vibesite.track): faq_open, with faq_id and faq_title. */
(function () {
  'use strict';
  var V = window.vibesite;
  if (!V || V.faq) return;
  var cfg = V.config || {};

  function pagePath() {
    var p = location.pathname.replace(/\/index\.html?$/, '/').replace(/\.html?$/, '');
    return p.length > 1 ? p.replace(/\/+$/, '') : '/';
  }
  function globMatch(glob, path) {
    if (glob === '*') return true;
    var g = glob.length > 1 ? glob.replace(/\/+$/, '') : glob;
    var re = new RegExp('^' + g.split('*').map(function (x) { return x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }).join('.*') + '$');
    return re.test(path);
  }
  function anyMatch(list, path) {
    return Array.isArray(list) && list.some(function (g) { return typeof g === 'string' && globMatch(g, path); });
  }
  function onPage(item, path) {
    var p = item.pages;
    if (p == null) return true;
    if (Array.isArray(p)) return p.length === 0 || anyMatch(p, path);
    if (typeof p === 'object') {
      if (anyMatch(p.exclude, path)) return false;
      return p.include == null || p.include.length === 0 || anyMatch(p.include, path);
    }
    return true;
  }

  // ------------------------------------------------------------ answers: a safe HTML subset
  var ALLOWED = { P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, UL: 1, OL: 1, LI: 1, A: 1, H4: 1, H5: 1, BLOCKQUOTE: 1 };
  var DROP = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, MATH: 1, FORM: 1, INPUT: 1, BUTTON: 1 };
  function safeHref(href) {
    var h = String(href || '').trim();
    if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
    if (/^[\/#?]/.test(h) && !/^\/\//.test(h)) return h;
    if (/^[a-z0-9_.-]+(\/|$)/i.test(h) && !/^[a-z][a-z0-9+.-]*:/i.test(h)) return h;
    return null;
  }
  function clean(node, out) {
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (child.nodeType === 3) { out.appendChild(document.createTextNode(child.nodeValue)); return; }
      if (child.nodeType !== 1) return;
      var tag = child.tagName.toUpperCase();
      if (DROP[tag]) return;
      if (!ALLOWED[tag]) { clean(child, out); return; }
      var e = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        var href = safeHref(child.getAttribute('href'));
        if (href) {
          e.setAttribute('href', href);
          if (/^https?:/i.test(href) && child.getAttribute('target') === '_blank') {
            e.setAttribute('target', '_blank');
            e.setAttribute('rel', 'noopener');
          }
        }
      }
      clean(child, e);
      out.appendChild(e);
    });
  }
  function isHtml(s) { return /<[a-z][\s\S]*>/i.test(s); }
  function answer(text) {
    var box = document.createElement('div');
    var s = String(text == null ? '' : text);
    if (!isHtml(s)) {
      s.split(/\n\s*\n/).forEach(function (para) {
        if (!para.trim()) return;
        var p = document.createElement('p');
        p.textContent = para.trim();
        box.appendChild(p);
      });
      return box;
    }
    var doc = new DOMParser().parseFromString(s, 'text/html');
    clean(doc.body, box);
    wrapLoose(box);
    return box;
  }
  var BLOCK = /^(P|UL|OL|H4|H5|BLOCKQUOTE)$/;
  function wrapLoose(box) {
    var kids = Array.prototype.slice.call(box.childNodes);
    var run = [];
    function flush(before) {
      if (run.some(function (n) { return n.nodeType !== 3 || n.nodeValue.trim(); })) {
        var p = document.createElement('p');
        run.forEach(function (n) { p.appendChild(n); });
        box.insertBefore(p, before);
      } else run.forEach(function (n) { box.removeChild(n); });
      run = [];
    }
    kids.forEach(function (n) {
      if (n.nodeType === 1 && BLOCK.test(n.tagName)) { if (run.length) flush(n); }
      else run.push(n);
    });
    if (run.length) flush(null);
  }
  function plainText(html) {
    var d = new DOMParser().parseFromString(String(html || ''), 'text/html');
    Array.prototype.forEach.call(d.querySelectorAll('script,style'), function (n) { n.remove(); });
    return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // ------------------------------------------------------------ render
  function slug(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63) || 'item';
  }
  function render(items) {
    var root = document.createElement('div');
    root.className = 'vs-faq';
    var brand = cfg.brand || {};
    if (brand.accent) root.style.setProperty('--vs-faq-accent', brand.accent);
    if (brand.font) root.style.setProperty('--vs-faq-font', brand.font);
    var used = {};
    items.forEach(function (item) {
      var id = item.id || slug(item.title);
      while (used[id]) id = id + '-2';
      used[id] = 1;
      var d = document.createElement('details');
      d.className = 'vs-faq__item';
      d.id = 'faq-' + id;
      var sum = document.createElement('summary');
      sum.className = 'vs-faq__question';
      var h = document.createElement('h3');
      h.className = 'vs-faq__title';
      h.textContent = item.title;
      sum.appendChild(h);
      sum.appendChild(chevron());
      var body = document.createElement('div');
      body.className = 'vs-faq__answer';
      body.appendChild(answer(item.description));
      d.appendChild(sum);
      d.appendChild(body);
      sum.addEventListener('click', function (e) { slide(e, d, body); });
      d.addEventListener('toggle', function () {
        if (d.open) V.track('faq_open', { faq_id: id, faq_title: item.title });
      });
      root.appendChild(d);
    });
    return root;
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function chevron() {
    var span = document.createElement('span');
    span.className = 'vs-faq__icon';
    span.setAttribute('aria-hidden', 'true');
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', 'M6 9l6 6 6-6');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.5');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    span.appendChild(svg);
    return span;
  }

  // ------------------------------------------------------------ open/close: a quick height slide
  var DURATION = 180;
  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function slide(e, d, body) {
    if (typeof body.animate !== 'function' || reducedMotion()) return;   // native, instant toggle
    e.preventDefault();
    var running = d._vsAnim;
    var from = body.getBoundingClientRect().height;
    if (running) running.cancel();
    var opening = !d.open || d.classList.contains('vs-faq__item--closing');
    if (opening) {
      d.classList.remove('vs-faq__item--closing');
      d.open = true;
      if (!running) from = 0;
    } else {
      d.classList.add('vs-faq__item--closing');   // turns the chevron back now, while the answer slides up
    }
    var to = opening ? body.scrollHeight : 0;
    body.style.overflow = 'hidden';
    var anim = body.animate([{ height: from + 'px' }, { height: to + 'px' }],
                            { duration: DURATION, easing: 'cubic-bezier(.2, 0, 0, 1)' });
    d._vsAnim = anim;
    anim.onfinish = function () {
      if (d._vsAnim !== anim) return;
      d._vsAnim = null;
      body.style.overflow = '';
      if (!opening) { d.open = false; d.classList.remove('vs-faq__item--closing'); }
    };
  }

  function jsonLd(items) {
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.setAttribute('data-vs-faq-schema', '');
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: items.map(function (item) {
        return { '@type': 'Question', name: plainText(item.title),
                 acceptedAnswer: { '@type': 'Answer', text: plainText(item.description) } };
      })
    }).replace(/</g, '\\u003c');
    return s;
  }
  function hasFaqSchema() {
    return Array.prototype.some.call(document.querySelectorAll('script[type="application/ld+json"]'), function (s) {
      return /"@type"\s*:\s*"FAQPage"/.test(s.textContent || '');
    });
  }

  function targets() {
    var list = Array.prototype.slice.call(document.querySelectorAll('[data-vs-faq]'));
    if (list.length) return list.map(function (el) { return { el: el, group: el.getAttribute('data-vs-faq') || '', replace: false }; });
    return Array.prototype.slice.call(document.querySelectorAll('[data-element-type="ssraccordion"]')).map(function (el) {
      return { el: el, group: '', replace: true };
    });
  }

  function init() {
    var all = Array.isArray(cfg.faqs) ? cfg.faqs : [];
    var path = pagePath();
    var spots = targets();
    var rendered = [];
    spots.forEach(function (spot) {
      var items = all.map(function (item, i) { return { item: item, i: i }; }).filter(function (x) {
        var it = x.item;
        if (!it || typeof it.title !== 'string' || !it.title.trim() || it.description == null || it.enabled === false) return false;
        if (!onPage(it, path)) return false;
        if (spot.group && it.group) return it.group === spot.group;
        return true;
      });
      items.sort(function (a, b) {
        var ra = typeof a.item.rank === 'number' ? a.item.rank : 0;
        var rb = typeof b.item.rank === 'number' ? b.item.rank : 0;
        return ra - rb || a.i - b.i;
      });
      items = items.map(function (x) { return x.item; });
      if (!items.length) return;
      var node = render(items);
      if (spot.replace) spot.el.parentNode.replaceChild(node, spot.el);
      else { spot.el.textContent = ''; spot.el.appendChild(node); }
      rendered = rendered.concat(items);
    });
    if (rendered.length && !hasFaqSchema()) document.head.appendChild(jsonLd(rendered));
    V.faq = { rendered: rendered.length };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
