# Frequently asked questions (FAQ) for VibeSites

A VibeSite's frequently asked questions are defined in its repository in **`config/faq.json`**. The site build validates
the file against [`faq.schema.json`](../src/faq.schema.json) and embeds it in every page. The shared vibesite-runtime
then puts, on each page, the items meant for that page into the page's FAQ section. No code is written per site.

This page is written for people and for AI agents editing `config/faq.json`. The schema is the contract: every field
has a description, and the build fails on anything it does not allow.


> **Status:** the runtime plugin, schema and this guide are in place. The site build and Dudaport, both in localsplash/deploy, do not yet validate or embed `config/faq.json`, and Dudaport does not yet extract FAQs into it. Until that lands, a site's pages carry no `faqs` in their config and the plugin does not load.

## The file

```json
{
  "$schema": "../build/faq.schema.json",
  "version": 1,
  "faqs": [
    { "id": "cost", "title": "How much does junk removal cost in Sacramento, CA?",
      "description": "<p>Prices vary based on the amount and type of junk, but most jobs fall between $100 and $600.</p>",
      "pages": ["/"], "rank": 10 },
    { "id": "licensed-insured", "title": "Are you licensed and insured?",
      "description": "Yes, we are fully licensed and insured.", "rank": 40 },
    { "id": "quote", "title": "How do I get a quote?",
      "description": "<p>Call <a href=\"tel:+19165550100\">(916) 555-0100</a> or use our <a href=\"/contact\">contact form</a>.</p>",
      "pages": { "exclude": ["/contact"] }, "rank": 90 }
  ]
}
```

An empty `faqs` list changes nothing, and the runtime then loads no FAQ code at all.

## FAQ items

| field | required | Meaning |
|---|---|---|
| `title` | yes | The question, plain text. |
| `description` | yes | The answer. Plain text, or HTML for bold, lists and links. |
| `pages` | no | Where it appears: a list of page paths (`["/", "/services/*"]`), or `{ "include": [...], "exclude": [...] }` as in `config/cta.json`. Left out: every page that has an FAQ section. |
| `enabled` | no | `false` keeps the item in the file but never shows it. Default `true`. |
| `rank` | no | Order on the page, lowest first. Ranks can repeat; ties keep the order in the file. Use 10, 20, 30 so you can slot an item in between later. Default `0`. |
| `id` | no | Stable id. It becomes the anchor `#faq-<id>`, and is sent with the `faq_open` event. |
| `group` | no | Only for pages with more than one FAQ section: the item goes into the section marked `data-vs-faq="<group>"`. |

Paths are without `.html`: `"*"` is every page, `"/"` the home page only, `"/services/*"` everything under `/services/`.

## Where the items appear

On each page, the runtime looks for:

1. every element with `data-vs-faq`, a placeholder you put where the questions should go, for example under the
   "Frequently Asked Questions (FAQs)" heading: `<div data-vs-faq></div>`;
2. otherwise, a migrated Duda accordion (`[data-element-type="ssraccordion"]`), which it replaces in place. The heading
   above it stays.

A page with neither shows no FAQ items, even if items name that page. If no enabled item matches the page, whatever is
already there stays as it is.

To add an FAQ section to a page that has none, add the heading and `<div data-vs-faq></div>` to the page.

## Answers and formatting

- Plain text is shown as paragraphs; a blank line starts a new paragraph.
- HTML may use `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `ul`, `ol`, `li`, `a` (with `href`), `h4`, `h5`, `blockquote`.
  Other tags, scripts, styles and event attributes are removed. Links may be `https:`, `mailto:`, `tel:` or site paths.
- Business facts that change (phone, address) are better linked by page than repeated: answers are not Jinja templates,
  so `{{ business.telephone }}` would show literally.

## Writing good FAQs (SEO and readers)

- **Show the same questions and answers on the page.** The runtime renders every answer into the page HTML, inside a
  native `<details>` element, so it is in the DOM even while collapsed. Don't put FAQ content only in images.
- **Answer first.** Start each answer with the direct answer in one sentence, then add detail.
- **One question per item**, phrased as customers ask it, and specific to the page's service or city when the page is.
- **Don't stuff keywords**, and don't repeat the same question with small wording changes on one page.
- **Links** in answers should point to the relevant service or contact page.
- The runtime adds `FAQPage` structured data (JSON-LD) for the items it shows, unless the page already has a `FAQPage`
  block. Since 2023 Google shows FAQ rich results only for well-known government and health sites, so treat this as
  machine-readable structure, not as a way to get rich results.
- Questions are `<h3>` inside `<summary>`: keyboard and screen-reader friendly, and they work without extra script.
- Every question has a chevron on the right that turns when it opens, and answers slide open and closed in about 180ms,
  so the content below is visibly pushed down. Both are built in for every site: there is no setting for them, and
  visitors who ask for reduced motion get an instant toggle.

## Tracking

Opening a question pushes `faq_open` to `dataLayer` (and dispatches a `vibesite:faq_open` DOM event) with `faq_id` and
`faq_title`.

## Styling (for developers)

Markup uses BEM classes (`.vs-faq`, `.vs-faq__item`, `.vs-faq__question`, `.vs-faq__title`, `.vs-faq__icon` (the
chevron), `.vs-faq__answer`).
`--vs-faq-accent` (the arrow and links) and `--vs-faq-font` come from `brand` in `data/site.json`. Sites may restyle the
classes in their own CSS.
