# Business facts (`data/site.json`) for VibeSites

Every VibeSite repository has **`data/site.json`**: the business's name, phone, address, hours, links and brand colours.
The site build renders the pages in `src/` with it, validates it against [`site.schema.json`](../src/site.schema.json),
and passes the public part of it to the shared runtime (the phone and hours that calls to action use).

This page is written for people and for AI agents working on a site repository. The schema is the contract.

## Who owns it

- **Deploy's Site registry owns the file.** It fills it from the client's RelevantYellow profile when the repository is
  created (or when Dudaport migrates a site) and commits it here. Staff change values in Deploy (Site registry → the
  site), which commits a new version and redeploys the site.
- A hand edit in git shows up in Deploy as *drift*, and Deploy refuses to overwrite it until someone adopts or
  discards it. So **don't edit values in this file** to change what a page says. Change the page, or ask for the value
  to be changed in Deploy.
- `site` (username, profileId) is written by Deploy only.

## Versions

| `schemaVersion` | What the file is | Written by |
|---|---|---|
| `2` | The client's RelevantYellow content library export (the `@ExportJSON` of `dud_usp_ContentLibraryExport_OUT`), stored as it comes. It has the version 1 blocks (`site`, `business`, `custom`, ...) plus the export's own: `profile`, `contact`, `hours`, `serviceAreas`, `serviceAreaText`, `media`, `featuredServices`, `collections`. | Deploy, whenever the site has a RelevantYellow profile id |
| `1` | Only `site`, `business`, `brand` and `custom`. | Deploy, for a site with no profile id (the Static starter), and older sites |

Pages read the same keys in both versions (`business.*`, `custom.*`), so a page works with either. In version 2 the
extra blocks may hold empty values or repeats, and a key the export adds later is accepted, so a change to the export
never breaks a site build. Version 1 rejects any top-level key it doesn't know.

`business` keeps the same names in version 2, but takes values in the formats the export writes them: links
(`url`, `sameAs`, `logo`) may be `http://` or `https://` (nothing else), a phone outside the US and Canada stays as
stored, `address` values are any non-empty text, and the export may add fields. Version 1 keeps its strict formats.

The version 2 blocks, for pages that want them:

| Key | What it holds |
|---|---|
| `profile` | Texts from the profile: `title`, `description`, `services`, `tagline`, `establishedDate`, `paymentMethods`, `logoUrl`. |
| `contact` | Every phone (`phones[].label`, `phones[].telephone`) and email. `business.telephone` stays the main phone. |
| `hours` | The profile's hours as exported. Pages use `business.openingHoursSpecification`. |
| `serviceAreas`, `serviceAreaText` | The areas served (`name`, Google `placeId`), and the same as one line of text. |
| `media` | Images and videos: `mediaTypeId`, `sortOrder`, `url`. Copy an image into `src/assets/` before using it; don't hotlink. |
| `featuredServices`, `collections` | The featured services and content library collections. |

## The file

A version 1 file (a version 2 file has the same blocks, `"schemaVersion": 2`, and the blocks above):


```json
{
  "schemaVersion": 1,
  "site": { "username": "choistowing", "profileId": 2095561 },
  "business": {
    "name": "Choi's Towing",
    "telephone": "+18325544233",
    "email": "office@example.com",
    "url": "https://www.choistowing.com/",
    "address": { "streetAddress": "10063 Timberoak Drive", "addressLocality": "Houston",
                 "addressRegion": "TX", "postalCode": "77080", "addressCountry": "US" },
    "geo": { "latitude": 29.8024, "longitude": -95.5441 },
    "openingHoursSpecification": [
      { "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "opens": "08:00", "closes": "17:00" },
      { "dayOfWeek": ["Saturday"], "opens": "09:00", "closes": "13:00" }
    ],
    "logo": "/assets/img/logo.webp",
    "sameAs": ["https://www.facebook.com/example", "https://www.yelp.com/biz/example"]
  },
  "brand": { "accent": "#c8102e", "accent_text": "#ffffff", "radius": 6 },
  "custom": { "reviewUrl": "https://search.google.com/local/writereview?placeid=...", "serviceRadiusMiles": 25 }
}
```

| Key | What it holds |
|---|---|
| `business` | schema.org `LocalBusiness` names. `telephone` is E.164. Hours are 24-hour `HH:MM`; a day that isn't listed is closed, and `00:00`–`23:59` is open all day. Fields with no value are left out, never empty. |
| `brand` | The site's look: main button colour and its text colour, corner radius, fonts. Calls to action use it so they match the site. |
| `custom` | Anything else pages need, in lowerCamelCase: `reviewUrl`, `googlePlaceId`, `serviceRadiusMiles`, ... |

## Using it in pages

Pages in `src/` are [Jinja](https://jinja.palletsprojects.com/) templates. Use placeholders, never copied values, so a
change in Deploy reaches every page:

| Write | Renders |
|---|---|
| `{{ business.name }}` | Choi's Towing |
| `<a href="{{ business.telephone \| tel_uri }}">{{ business.telephone \| phone_national }}</a>` | a call link showing (832) 554-4233 |
| `phone_dashed`, `phone_dotted`, `phone_spaced`, `phone_international`, `phone_digits` | 832-554-4233, 832.554.4233, 832 554 4233, +1 832-554-4233, 8325544233 |
| `{{ business.address \| address_line }}` | 10063 Timberoak Drive, Houston, TX 77080 |
| `{{ business.openingHoursSpecification \| hours_range("Monday", "8:00 am - 5:00 pm") }}` | Monday's hours in the style of the sample |
| `{{ business.email \| mailto }}` | mailto: link |
| `{{ business.sameAs \| same_as("facebook") }}` | the first profile URL containing "facebook" |
| `<script type="application/ld+json">{{ business \| jsonld }}</script>` | schema.org JSON-LD for the business |

- A missing value renders as empty text and the build prints a warning, so guard optional parts:
  `{% if business.email %}…{% endif %}`.
- Text that must show `{{` literally (inline scripts, for example) goes inside `{% raw %}…{% endraw %}`.
- Phone links are `tel:` links: the runtime tracks clicks on them as calls.

## Validate

`pip install -r build/requirements.txt && python build/render.py` renders `src/` into `public/` and fails on an
invalid `data/site.json` or `config/cta.json`. The site's Docker build runs the same command.
