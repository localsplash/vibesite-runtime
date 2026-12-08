# Calls to action (CTA) for VibeSites

A VibeSite's calls to action (popups, bars, tabs) are defined in its repository in **`config/cta.json`**. The site build
validates the file against [`cta.schema.json`](../src/cta.schema.json) and embeds it in every page. The shared
vibesite-runtime renders it on the visitor's browser. No code is written per site.

This page is written for people and for AI agents editing `config/cta.json`. The schema is the contract: every field
has a description, and the build fails on anything it does not allow.

## Workflow

1. Edit `config/cta.json` on a branch and open a pull request.
2. The site's Docker build validates it (`python build/render.py` runs the same check locally). Fix every error it prints.
3. After merge, Deploy redeploys the site, and the change is live within minutes.
4. To check a CTA without waiting for its trigger, open any page with `?vs_cta=<id>`. `?vs_cta=off` hides all of them.

## The file

```json
{
  "$schema": "../build/cta.schema.json",
  "version": 1,
  "timezone": "America/Chicago",
  "ctas": []
}
```

An empty `ctas` list shows nothing, and the runtime then loads no CTA code at all.

## Formats: which one to use

| format | What it looks like | Use it for |
|---|---|---|
| `bottom_bar` | A slim dark bar fixed to the bottom of the screen with a headline and one button | **Calls on phones.** The default for urgent services (towing, locksmith, plumbing). Doesn't block anything. |
| `top_bar` | A slim bar above the page that scrolls away | Announcements: holiday hours, a seasonal offer |
| `popup` | A centred card over a dimmed page (modal) | One clear offer on desktop: a free quote, a discount |
| `popup` + `position: bottom_right` | A small card in the corner; the page stays usable | A softer offer that shouldn't interrupt |
| `fullscreen` | Covers the whole screen | Rarely. Only for one very strong offer on desktop |
| `edge_tab` | A vertical tab on the side of the screen | A permanent, quiet entry point ("Free quote") |

Rules the runtime enforces, so you don't have to:

- **Phones get no modals by default.** On a viewport up to 767px wide, `popup` and `fullscreen` show as a `bottom_bar`
  (Google penalises intrusive interstitials on mobile). Set `mobile_format` to override, and even then a modal never
  appears in the first 3 seconds.
- At most one modal is open at a time. Others wait until it closes.
- A closed CTA stays hidden for `frequency.dismiss_days` (default 7). Modals show at most once per session by default.
- A visitor who sent any lead form on the site doesn't see CTAs with `suppress_when: ["lead_submitted"]` (the default)
  for `suppress_days` (default 30).
- Editing a CTA's headline, text, button or format shows it again to visitors who closed the old version.

## Goals and buttons

| goal | Button does | Default label |
|---|---|---|
| `call` | Calls `business.telephone` from `data/site.json` (or `button.tel`) | Call now |
| `lead_capture` | Opens a short form (name + phone by default) that posts to the site's `/v1/lead`, like the contact page | Get a free quote |
| `link` | Goes to `button.url` | Learn more |

`button.action: "scroll"` with `button.url: "#section-id"` scrolls to a section instead.

## Writing good CTAs

- **Headline:** what the visitor gets, in under 8 words. "Free estimate within the hour", not "Contact us".
- **Text:** optional, one sentence that removes a doubt ("No obligation. We call back in 15 minutes.").
- **One button.** Add `dismiss_label` ("No thanks") only to modals.
- **Lead forms:** keep `fields` to `["name", "phone"]` unless you need more. Every extra field loses leads.
- **Don't stack:** one modal per page at most, and don't combine a `bottom_bar` with a `popup` on the same device.
  For a desktop popup plus a phone bar, use two CTAs with `devices`.
- **Theme:** leave `theme` out. CTAs follow the site's brand (`brand` in `data/site.json`). Override only for a
  seasonal look.

## Triggers

`trigger` fields are alternatives: the first one met shows the CTA.

| field | Meaning |
|---|---|
| `delay_s` | Seconds after the page loads |
| `scroll_pct` | Percent of the page scrolled |
| `exit_intent` | The mouse leaves through the top of the window (desktop only) |
| `click` | Also opens when an element with `data-vs-cta-open="<id>"` is clicked. With only `click`, nothing opens by itself. |

Without `trigger`, bars and tabs show at once, and popup and fullscreen show after 6 seconds.

## Pages, dates and hours

- `pages.include` / `pages.exclude`: paths without `.html`. `"*"` is every page, `"/"` the home page only,
  `"/services/*"` everything under `/services/`. Exclude `/contact` from lead popups, because the page already has the form.
- `schedule.start` / `schedule.end`: `YYYY-MM-DD`, inclusive, in `timezone`.
- `hours`: `"open"` or `"closed"`, using `business.openingHoursSpecification`. For example, an after-hours
  "Leave your number" form.

## Examples

### 1. Call bar on phones (towing, emergency services)

```json
{ "id": "call-bar", "format": "bottom_bar", "devices": ["mobile"],
  "eyebrow": "Open 24/7", "headline": "Need a tow right now?", "goal": "call" }
```

### 2. Desktop lead popup with a reopen tab

```json
{ "id": "free-quote", "format": "popup", "devices": ["desktop"],
  "eyebrow": "Free estimate", "headline": "Get your quote within the hour",
  "text": "Tell us what you need and we'll call you back. No obligation.",
  "goal": "lead_capture", "button": { "label": "Get my quote" },
  "lead_form": { "fields": ["name", "phone", "message"], "submit_label": "Request my quote" },
  "trigger": { "delay_s": 10, "scroll_pct": 50, "exit_intent": true },
  "pages": { "exclude": ["/contact"] },
  "dismiss_label": "No thanks", "minimize_to": "edge_tab", "minimized_label": "Free quote" }
```

### 3. Seasonal announcement bar

```json
{ "id": "holiday-hours", "format": "top_bar", "headline": "Closed Dec 25. Back Dec 26 at 8am.",
  "goal": "link", "button": { "label": "See hours", "url": "/contact" },
  "schedule": { "start": "2026-12-15", "end": "2026-12-26" }, "frequency": { "dismiss_days": 30 } }
```

### 4. After-hours corner card

```json
{ "id": "after-hours", "format": "popup", "position": "bottom_right", "hours": "closed",
  "headline": "We're closed right now", "text": "Leave your number and we'll call you first thing.",
  "goal": "lead_capture", "trigger": { "delay_s": 5 } }
```

### 5. Custom markup

A page can supply its own markup in `<template id="vs-cta-<id>">`. Elements with `data-vs-slot="eyebrow|headline|text|button"`
are filled from the config. The runtime still handles triggers, frequency, closing and tracking.

```html
<template id="vs-cta-free-quote">
  <div class="my-offer"><h3 data-vs-slot="headline"></h3><p data-vs-slot="text"></p><span data-vs-slot="button"></span></div>
</template>
```

## Tracking

Every CTA pushes these events to `dataLayer` (and dispatches `vibesite:<event>` DOM events), each with `cta_id`,
`cta_format` and `cta_goal`:

- `cta_view`
- `cta_click`
- `cta_dismiss`
- `cta_submit`

GTM can trigger on them as custom events.

## Styling (for developers)

CTA markup uses BEM classes (`.vs-cta`, `.vs-cta--popup`, `.vs-cta__headline`, `.vs-cta__button`, ...). It is themed
with these custom properties:

- `--vs-cta-accent`
- `--vs-cta-accent-text`
- `--vs-cta-bg`
- `--vs-cta-text`
- `--vs-cta-radius`
- `--vs-cta-font`

Values come from the CTA's `theme`, else the site's `brand`, else neutral defaults. Popups use the native `<dialog>`
element: focus moves into the dialog, Escape closes it, and the page behind it is inert. Motion is turned off for
visitors who prefer reduced motion.
