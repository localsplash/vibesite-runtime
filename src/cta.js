/* vibesite-runtime v1 CTA plugin: popups, bars and tabs from the site's config/cta.json (embedded by the site build in
   <script type="application/json" id="vibesite-config">). Loaded by vibesite-runtime.js only when the config has CTAs.
   The contract is cta.schema.json; docs/cta.md explains it for people and agents.

   Openers: any element with data-vs-cta-open="<id>" shows that CTA when clicked (trigger.click).
   Testing: ?vs_cta=<id> shows that CTA at once, ignoring pages, triggers, schedule and frequency; ?vs_cta=off shows none.
   Events (window.vibesite.track): cta_view, cta_click, cta_dismiss, cta_submit, with cta_id, cta_format and cta_goal. */
(function () {
  'use strict';
  var V = window.vibesite;
  if (!V || V.cta) return;
  var cfg = V.config || {};
  var business = cfg.business || {};
  var brand = cfg.brand || {};
  var MOBILE = window.matchMedia ? window.matchMedia('(max-width: 767px)').matches : window.innerWidth < 768;
  var TOUCH = window.matchMedia ? window.matchMedia('(hover: none)').matches : false;
  var MODALS = { popup: 1, fullscreen: 1 };
  var DAY = 86400000;
  var params = new URLSearchParams(location.search);
  var forced = params.get('vs_cta');
  var api = V.cta = { shown: [], show: function (id) { var c = byId[id]; if (c) show(c, true); } };
  var byId = {};
  var openModal = null;
  var queue = [];

  // ------------------------------------------------------------ storage
  function get(store, key) { try { return window[store].getItem(key); } catch (e) { return null; } }
  function set(store, key, v) { try { window[store].setItem(key, v); } catch (e) { /* private mode */ } }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function dismissKey(c) {
    return 'vs_cta:' + c.id + ':' + hash(JSON.stringify([c.format, c.mobile_format, c.headline, c.text, c.button, c.goal]));
  }
  function seenKey(c) { return 'vs_cta_seen:' + c.id; }

  // ------------------------------------------------------------ helpers
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  var ICON = {
    close: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.6a1 1 0 01-.25 1z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
  };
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
  function tz() { return cfg.timezone || undefined; }
  function nowParts() {
    try {
      var f = new Intl.DateTimeFormat('en-US', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'long', hourCycle: 'h23' });
      var o = {};
      f.formatToParts(new Date()).forEach(function (p) { o[p.type] = p.value; });
      return { date: o.year + '-' + o.month + '-' + o.day, time: (o.hour === '24' ? '00' : o.hour) + ':' + o.minute, day: o.weekday };
    } catch (e) {
      var d = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return { date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), time: pad(d.getHours()) + ':' + pad(d.getMinutes()),
        day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] };
    }
  }
  function isOpenNow() {
    var spec = business.openingHoursSpecification;
    if (!Array.isArray(spec) || !spec.length) return null;
    var n = nowParts();
    return spec.some(function (s) {
      if (!s || (s.dayOfWeek || []).indexOf(n.day) < 0) return false;
      var closes = s.closes === '00:00' || s.closes === '24:00' ? '24:00' : s.closes;
      return n.time >= s.opens && n.time < closes;
    });
  }
  // White or near-black text, whichever contrasts better with the colour.
  function readableOn(color) {
    var probe = el('span');
    probe.style.color = color;
    document.body.appendChild(probe);
    var m = getComputedStyle(probe).color.match(/[\d.]+/g);
    probe.remove();
    if (!m) return '#fff';
    var lum = [m[0], m[1], m[2]].map(function (v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    var L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#fff' : '#111';
  }

  // ------------------------------------------------------------ resolving a CTA
  function formatOf(c) {
    if (!MOBILE) return c.format;
    if (c.mobile_format && c.mobile_format !== 'same') return c.mobile_format;
    if (c.mobile_format === 'same') return c.format;
    return MODALS[c.format] ? 'bottom_bar' : c.format;
  }
  function actionOf(c) {
    var b = c.button || {};
    return b.action || { call: 'tel', lead_capture: 'lead_form', link: 'url' }[c.goal] || 'url';
  }
  function labelOf(c) {
    var b = c.button || {};
    return b.label || { call: 'Call now', lead_capture: 'Get a free quote', link: 'Learn more' }[c.goal] || 'Learn more';
  }
  function telOf(c) {
    var t = (c.button && c.button.tel) || business.telephone || '';
    return t ? 'tel:' + String(t).replace(/[^\d+]/g, '') : '';
  }
  function info(c) { return { cta_id: c.id, cta_format: c._format, cta_goal: c.goal }; }

  function eligible(c) {
    if (c.enabled === false) return false;
    if (forced) return forced === c.id;
    var devices = c.devices || ['mobile', 'desktop'];
    if (devices.indexOf(MOBILE ? 'mobile' : 'desktop') < 0) return false;
    var pages = c.pages || {};
    var path = pagePath();
    if (!(pages.include || ['*']).some(function (g) { return globMatch(g, path); })) return false;
    if ((pages.exclude || []).some(function (g) { return globMatch(g, path); })) return false;
    var s = c.schedule;
    if (s && (s.start || s.end)) {
      var today = nowParts().date;
      if ((s.start && today < s.start) || (s.end && today > s.end)) return false;
    }
    if (c.hours && c.hours !== 'any') {
      var open = isOpenNow();
      if (open !== null && open !== (c.hours === 'open')) return false;
    }
    var until = (c.suppress_days == null ? 30 : c.suppress_days) * DAY;
    var marks = { lead_submitted: 'vs_lead_at', call_clicked: 'vs_call_at' };
    var supp = c.suppress_when || ['lead_submitted'];
    for (var i = 0; i < supp.length; i++) {
      var at = +get('localStorage', marks[supp[i]]) || 0;
      if (at && Date.now() - at < until) return false;
    }
    return true;
  }
  function dismissedRecently(c) {
    var days = c.frequency && c.frequency.dismiss_days != null ? c.frequency.dismiss_days : 7;
    var at = +get('localStorage', dismissKey(c)) || 0;
    return at && days > 0 && Date.now() - at < days * DAY;
  }
  function overSessionCap(c) {
    var f = c.frequency || {};
    var cap = f.max_per_session != null ? f.max_per_session : (MODALS[c._format] ? 1 : 0);
    return cap > 0 && (+get('sessionStorage', seenKey(c)) || 0) >= cap;
  }

  // ------------------------------------------------------------ markup
  function themeVars(node, c) {
    var t = c.theme || {};
    var accent = t.accent || brand.accent;
    var vars = {
      '--vs-cta-accent': accent,
      '--vs-cta-accent-text': t.accent_text || brand.accent_text || (accent ? readableOn(accent) : null),
      '--vs-cta-bg': t.bg,
      '--vs-cta-text': t.text || (t.bg ? readableOn(t.bg) : null),
      '--vs-cta-radius': (t.radius != null ? t.radius : brand.radius) != null ? (t.radius != null ? t.radius : brand.radius) + 'px' : null,
      '--vs-cta-font': t.font || brand.font
    };
    for (var k in vars) if (vars[k]) node.style.setProperty(k, vars[k]);
  }

  function primaryButton(c, onClick) {
    var action = actionOf(c);
    var label = labelOf(c);
    var b = c.button || {};
    var node;
    if (action === 'tel') {
      var href = telOf(c);
      node = el('a', { class: 'vs-cta__button', href: href || '#' });
      node.innerHTML = ICON.phone;
      node.appendChild(el('span', { text: label }));
    } else if (action === 'url') {
      var external = /^https?:/i.test(b.url || '') && (b.url || '').indexOf(location.origin) !== 0;
      node = el('a', { class: 'vs-cta__button', href: b.url || '/', target: external ? '_blank' : null, rel: external ? 'noopener' : null });
      node.appendChild(el('span', { text: label }));
      node.insertAdjacentHTML('beforeend', ICON.arrow);
    } else {
      node = el('button', { class: 'vs-cta__button', type: 'button' });
      node.appendChild(el('span', { text: label }));
      node.insertAdjacentHTML('beforeend', ICON.arrow);
    }
    node.setAttribute('data-vs-slot', 'button');
    node.addEventListener('click', function (e) {
      V.track('cta_click', info(c));
      if (action === 'lead_form') { e.preventDefault(); onClick('form'); }
      else if (action === 'scroll') {
        e.preventDefault();
        var target = document.getElementById(String(b.url || '').replace(/^#/, ''));
        onClick('close');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'tel' && node.getAttribute('href') === '#') {
        e.preventDefault();
      }
    });
    return node;
  }

  function closeButton(label, fn) {
    var b = el('button', { class: 'vs-cta__close', type: 'button', 'aria-label': label || 'Close' });
    b.innerHTML = ICON.close;
    b.setAttribute('data-vs-slot', 'close');
    b.addEventListener('click', fn);
    return b;
  }

  // Fills a <template id="vs-cta-<id>"> with the CTA's content. Returns null when the page has no such template.
  function fromTemplate(c, parts) {
    var tpl = document.getElementById('vs-cta-' + c.id);
    if (!tpl || !tpl.content) return null;
    var frag = tpl.content.cloneNode(true);
    var wrap = el('div', { class: 'vs-cta__custom' });
    wrap.appendChild(frag);
    Object.keys(parts).forEach(function (slot) {
      var target = wrap.querySelector('[data-vs-slot="' + slot + '"]');
      if (!target || !parts[slot]) return;
      if (typeof parts[slot] === 'string') target.textContent = parts[slot];
      else target.replaceWith(parts[slot]);
    });
    return wrap;
  }

  function formView(c, done) {
    var lf = c.lead_form || {};
    var fields = lf.fields || ['name', 'phone'];
    var uid = 'vs-cta-' + c.id + '-';
    var defs = {
      name: { label: 'Name', type: 'text', autocomplete: 'name', required: true },
      phone: { label: 'Phone', type: 'tel', autocomplete: 'tel', inputmode: 'tel', required: fields.indexOf('email') < 0 },
      email: { label: 'Email', type: 'email', autocomplete: 'email', required: fields.indexOf('phone') < 0 },
      message: { label: 'How can we help?', type: 'textarea' }
    };
    var form = el('form', { class: 'vs-cta__form', method: 'post', action: '/v1/lead', novalidate: true, 'data-vs-cta-form': c.id });
    fields.forEach(function (f) {
      var d = defs[f];
      if (!d) return;
      var input = d.type === 'textarea'
        ? el('textarea', { id: uid + f, name: f, rows: '3' })
        : el('input', { id: uid + f, name: f, type: d.type, autocomplete: d.autocomplete, inputmode: d.inputmode, required: d.required });
      form.appendChild(el('div', { class: 'vs-cta__field' }, [el('label', { for: uid + f, text: d.label + (d.required ? '' : ' (optional)') }), input]));
    });
    // Honeypot: people never see or fill it; the lead service drops posts that have it.
    var hp = el('div', { class: 'vs-cta__hp', 'aria-hidden': 'true' }, [el('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })]);
    form.appendChild(hp);
    form.appendChild(el('input', { type: 'hidden', name: 'source', value: 'Website CTA: ' + c.headline }));
    form.appendChild(el('input', { type: 'hidden', name: 'pagepath', value: location.pathname }));
    var error = el('p', { class: 'vs-cta__error', role: 'alert', hidden: true });
    var submit = el('button', { class: 'vs-cta__button vs-cta__submit', type: 'submit' }, [el('span', { text: lf.submit_label || 'Send' })]);
    form.appendChild(error);
    form.appendChild(submit);
    form.addEventListener('input', function () { error.hidden = true; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      error.hidden = true;
      var bad = Array.prototype.filter.call(form.querySelectorAll('input[required]'), function (i) { return !i.value.trim(); })[0];
      var phone = form.querySelector('input[name="phone"]');
      if (!bad && phone && phone.value && phone.value.replace(/\D/g, '').length < 7) bad = phone;
      var email = form.querySelector('input[name="email"]');
      if (!bad && email && email.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value)) bad = email;
      if (bad) {
        error.textContent = 'Please check ' + (bad.labels && bad.labels[0] ? bad.labels[0].textContent.replace(' (optional)', '').toLowerCase() : 'the form') + '.';
        error.hidden = false;
        bad.focus();
        return;
      }
      submit.disabled = true;
      form.setAttribute('aria-busy', 'true');
      fetch(form.getAttribute('action'), {
        method: 'POST', headers: { Accept: 'application/json' }, credentials: 'same-origin', body: new URLSearchParams(new FormData(form))
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok && d && d.ok === true, message: d && d.message }; });
      }).catch(function () { return { ok: false }; }).then(function (res) {
        submit.disabled = false;
        form.removeAttribute('aria-busy');
        if (!res.ok) {
          error.textContent = res.message || 'That didn’t work. Please try again' + (business.telephone ? ' or call us.' : '.');
          error.hidden = false;
          return;
        }
        V.track('cta_submit', info(c));
        try { document.dispatchEvent(new CustomEvent('vibesite:lead', { detail: { source: 'cta', cta_id: c.id } })); } catch (x) { /* old browser */ }
        done(lf.success_message || res.message || 'Thanks! We’ll be in touch shortly.');
      });
    });
    return form;
  }

  // The card body shared by popup, fullscreen and the form dialog bars and tabs open.
  function body(c, view, onAction) {
    var titleId = 'vs-cta-' + c.id + '-title';
    var wrap = el('div', { class: 'vs-cta__body' });
    if (view === 'form') {
      var lf = c.lead_form || {};
      wrap.appendChild(el('h2', { class: 'vs-cta__headline', id: titleId, text: lf.title || c.headline }));
      if (!lf.title && c.text) wrap.appendChild(el('p', { class: 'vs-cta__text', text: c.text }));
      wrap.appendChild(formView(c, function (msg) {
        wrap.innerHTML = '';
        wrap.appendChild(el('h2', { class: 'vs-cta__headline', id: titleId, text: 'Thank you' }));
        wrap.appendChild(el('p', { class: 'vs-cta__text vs-cta__success', role: 'status', text: msg }));
        var ok = el('button', { class: 'vs-cta__button', type: 'button' }, [el('span', { text: 'Close' })]);
        ok.addEventListener('click', function () { onAction('close'); });
        wrap.appendChild(ok);
        ok.focus();
      }));
      return wrap;
    }
    var button = primaryButton(c, onAction);
    var dismiss = c.dismiss_label ? el('button', { class: 'vs-cta__dismiss', type: 'button', text: c.dismiss_label }) : null;
    if (dismiss) dismiss.addEventListener('click', function () { onAction('dismiss'); });
    var custom = fromTemplate(c, { eyebrow: c.eyebrow, headline: c.headline, text: c.text, button: button });
    if (custom) { wrap.appendChild(custom); if (dismiss) wrap.appendChild(dismiss); return wrap; }
    if (c.image && c.image.src && MODALS[c._format]) wrap.appendChild(el('img', { class: 'vs-cta__image', src: c.image.src, alt: c.image.alt || '', loading: 'lazy' }));
    if (c.eyebrow) wrap.appendChild(el('p', { class: 'vs-cta__eyebrow', text: c.eyebrow }));
    wrap.appendChild(el('h2', { class: 'vs-cta__headline', id: titleId, text: c.headline }));
    if (c.text) wrap.appendChild(el('p', { class: 'vs-cta__text', text: c.text }));
    wrap.appendChild(el('div', { class: 'vs-cta__actions' }, [button, dismiss]));
    return wrap;
  }

  // ------------------------------------------------------------ modal and corner cards
  function dismissed(c) {
    set('localStorage', dismissKey(c), String(Date.now()));
    V.track('cta_dismiss', info(c));
    if (c.minimize_to === 'edge_tab' && MODALS[c._format] && !document.querySelector('.vs-cta--tab-for-' + c.id)) tab(c, true);
  }

  function card(c, startView) {
    var corner = c._format === 'popup' && /^bottom_/.test(c.position || '');
    var titleId = 'vs-cta-' + c.id + '-title';
    var cls = 'vs-cta vs-cta--' + (c._format === 'fullscreen' ? 'fullscreen' : 'popup') + (corner ? ' vs-cta--corner vs-cta--' + c.position.replace('_', '-') : '');
    var root = corner
      ? el('aside', { class: cls, role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId, 'data-vs-cta': c.id })
      : el('dialog', { class: cls, 'aria-labelledby': titleId, 'data-vs-cta': c.id });
    themeVars(root, c);
    var panel = el('div', { class: 'vs-cta__panel' });
    root.appendChild(panel);
    var lastFocus = document.activeElement;
    var closed = false;
    function close(kind) {
      if (closed) return;
      closed = true;
      if (kind !== 'done' && !c._noDismissMark) dismissed(c);
      root.classList.add('vs-cta--leaving');
      setTimeout(function () {
        if (root.open && root.close) root.close();
        root.remove();
        if (!corner) {
          openModal = null;
          document.documentElement.classList.remove('vs-cta-modal-open');
          if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ }
          var next = queue.shift();
          if (next) setTimeout(function () { show(next); }, 400);
        }
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
    }
    function render(view) {
      panel.innerHTML = '';
      panel.appendChild(closeButton('Close', function () { close('dismiss'); }));
      panel.appendChild(body(c, view, function (what) {
        if (what === 'form') { render('form'); var f = panel.querySelector('input,textarea'); if (f) f.focus(); }
        else if (what === 'close') close('done');
        else close('dismiss');
      }));
    }
    render(startView || 'main');
    // A tap on the backdrop (outside the panel) closes a modal, like the close button.
    root.addEventListener('click', function (e) { if (e.target === root) close('dismiss'); });
    root.addEventListener('cancel', function (e) { e.preventDefault(); close('dismiss'); });
    if (corner) root.addEventListener('keydown', function (e) { if (e.key === 'Escape') close('dismiss'); });
    document.body.appendChild(root);
    if (!corner) {
      openModal = root;
      document.documentElement.classList.add('vs-cta-modal-open');
      if (root.showModal) root.showModal(); else root.setAttribute('open', '');
      // Focus the first action rather than the close button, so Enter does the useful thing.
      var first = panel.querySelector('.vs-cta__button, input');
      if (first) first.focus({ preventScroll: true });
    }
    return root;
  }

  // ------------------------------------------------------------ bars
  var lifted = [];
  function liftFloating(height) {
    // Fixed buttons near the bottom of the screen (call, chat, SMS bubbles) move up so the bar does not cover them.
    lifted.forEach(function (x) { x.el.style.bottom = x.bottom; });
    lifted = [];
    if (!height) return;
    var all = document.body.querySelectorAll('*');
    for (var i = 0; i < all.length && i < 6000; i++) {
      var n = all[i];
      if (n.closest('.vs-cta')) continue;
      var cs = getComputedStyle(n);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.bottom === 'auto') continue;
      var r = n.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < window.innerHeight - height - 4 || r.top < window.innerHeight / 2) continue;
      lifted.push({ el: n, bottom: n.style.bottom });
      n.style.bottom = (parseFloat(cs.bottom) || 0) + height + 'px';
    }
  }

  function bar(c) {
    var top = c._format === 'top_bar';
    var root = el('div', { class: 'vs-cta vs-cta--bar vs-cta--' + c._format, role: 'region', 'aria-label': c.headline, 'data-vs-cta': c.id });
    themeVars(root, c);
    var copy = el('div', { class: 'vs-cta__copy' });
    if (c.eyebrow) copy.appendChild(el('span', { class: 'vs-cta__eyebrow', text: c.eyebrow }));
    copy.appendChild(el('span', { class: 'vs-cta__headline', text: c.headline }));
    if (c.text && !MOBILE) copy.appendChild(el('span', { class: 'vs-cta__text', text: c.text }));
    var inner = el('div', { class: 'vs-cta__inner' });
    function close(kind) {
      if (kind !== 'done') { set('localStorage', dismissKey(c), String(Date.now())); V.track('cta_dismiss', info(c)); }
      root.remove();
      if (!top) { document.documentElement.style.removeProperty('--vs-cta-bottom-space'); document.documentElement.classList.remove('vs-cta-has-bottom-bar'); liftFloating(0); }
    }
    inner.appendChild(copy);
    inner.appendChild(primaryButton(c, function (what) {
      if (what === 'form') formDialog(c);
      else if (what === 'close') { /* scroll: keep the bar */ }
    }));
    inner.appendChild(closeButton('Close', function () { close('dismiss'); }));
    root.appendChild(inner);
    if (top) document.body.insertBefore(root, document.body.firstChild);
    else {
      document.body.appendChild(root);
      var h = root.getBoundingClientRect().height;
      document.documentElement.style.setProperty('--vs-cta-bottom-space', h + 'px');
      document.documentElement.classList.add('vs-cta-has-bottom-bar');
      liftFloating(h);
    }
    return root;
  }

  // Bars and tabs with goal lead_capture open the form in a popup dialog.
  function formDialog(c) {
    if (openModal) return;
    var copy = {};
    for (var k in c) copy[k] = c[k];
    copy._format = 'popup';
    copy.position = 'center';
    copy._noDismissMark = true;
    var root = card(copy, 'form');
    root.classList.add('vs-cta--form-only');
  }

  // ------------------------------------------------------------ edge tab
  function tab(c, reopen) {
    var side = c.position === 'left' ? 'left' : 'right';
    var label = c.minimized_label || labelOf(c);
    var action = reopen ? 'reopen' : actionOf(c);
    var cls = 'vs-cta vs-cta--edge_tab vs-cta--' + side + (reopen ? ' vs-cta--tab-for-' + c.id : '');
    var root;
    if (action === 'tel' || action === 'url') {
      root = el('a', { class: cls, href: action === 'tel' ? telOf(c) : ((c.button || {}).url || '/'), 'data-vs-cta': c.id });
    } else {
      root = el('button', { class: cls, type: 'button', 'aria-haspopup': 'dialog', 'data-vs-cta': c.id });
    }
    if (action === 'tel') root.insertAdjacentHTML('beforeend', ICON.phone);
    root.appendChild(el('span', { text: label }));
    themeVars(root, c);
    root.addEventListener('click', function (e) {
      V.track('cta_click', info(c));
      if (action === 'reopen') { e.preventDefault(); if (!openModal) { root.remove(); card(c); } }
      else if (action === 'lead_form') { e.preventDefault(); formDialog(c); }
      else if (action === 'scroll') {
        e.preventDefault();
        var t = document.getElementById(String((c.button || {}).url || '').replace(/^#/, ''));
        if (t) t.scrollIntoView({ behavior: 'smooth' });
      }
    });
    document.body.appendChild(root);
    return root;
  }

  // ------------------------------------------------------------ showing
  function show(c, force) {
    if (!force && (dismissedRecently(c) || overSessionCap(c))) return;
    if (document.querySelector('[data-vs-cta="' + c.id + '"]:not(.vs-cta--edge_tab)')) return;
    if (MODALS[c._format] && !(c._format === 'popup' && /^bottom_/.test(c.position || ''))) {
      if (openModal) { if (queue.indexOf(c) < 0) queue.push(c); return; }
      var tabFor = document.querySelector('.vs-cta--tab-for-' + c.id);
      if (tabFor) tabFor.remove();
    }
    var node = c._format === 'edge_tab' ? tab(c) : (c._format === 'top_bar' || c._format === 'bottom_bar') ? bar(c) : card(c);
    if (!node) return;
    set('sessionStorage', seenKey(c), String((+get('sessionStorage', seenKey(c)) || 0) + 1));
    api.shown.push(c.id);
    V.track('cta_view', info(c));
  }

  function arm(c) {
    var t = c.trigger || {};
    var modal = MODALS[c._format];
    var auto = t.delay_s != null || t.scroll_pct != null || t.exit_intent;
    var fired = false;
    function fire() {
      if (fired) return;
      fired = true;
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('mouseout', onOut);
      show(c);
    }
    var minDelay = modal && MOBILE ? 3 : 0;
    function onScroll() {
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      if ((window.pageYOffset || doc.scrollTop) / max * 100 >= t.scroll_pct && performance.now() / 1000 >= minDelay) fire();
    }
    function onOut(e) { if (!e.relatedTarget && e.clientY <= 0) fire(); }
    if (t.click) {
      document.addEventListener('click', function (e) {
        var opener = e.target.closest && e.target.closest('[data-vs-cta-open="' + c.id + '"]');
        if (opener) { e.preventDefault(); V.track('cta_click', info(c)); show(c, true); }
      });
    }
    if (!auto) {
      if (t.click) return;
      if (!modal) return fire();
      t = { delay_s: 6 };
    }
    if (t.delay_s != null) setTimeout(fire, Math.max(t.delay_s, minDelay) * 1000);
    if (t.scroll_pct != null) { window.addEventListener('scroll', onScroll, { passive: true }); onScroll(); }
    if (t.exit_intent && !TOUCH && !MOBILE) document.addEventListener('mouseout', onOut);
  }

  function init() {
    if (forced === 'off') return;
    (cfg.ctas || []).forEach(function (c) {
      if (!c || !c.id || !c.format || !c.headline) return;
      c._format = formatOf(c);
      byId[c.id] = c;
      if (!eligible(c)) return;
      if (forced === c.id) { show(c, true); return; }
      // A modal that was closed but minimized keeps its tab across pages while it stays dismissed.
      if (c.minimize_to === 'edge_tab' && MODALS[c._format] && dismissedRecently(c)) { tab(c, true); return; }
      arm(c);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
