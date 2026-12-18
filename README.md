# REVE Boulder — Available Apartments

The public prospect site: https://reveboulder.github.io/prospect/

One page: the site map (available apartments in orange), quick filters for
bedrooms and more filters below, then a month-by-month move-in calendar
starting this month (today highlighted; a Move-in date filter scrolls to and
highlights that day). Tapping an apartment opens its details: floor plan,
facts, rent by lease term, the current special and a quote.

## Files

- `index.html`, `styles.css`, `app.js`, `map.css`: the page.
- `data/units.json`: each apartment's public details (floor plan, beds/baths,
  square feet, building, floor, view, address, apply link, video tour link).
  Copied from REVE Office (no internal fields such as commission, mailbox or
  Yardi codes). The video link shows only as a **Video Tour** button in an
  apartment's details.
- `data/map.json`: the site map, one drawing per floor, from REVE Office.
- `floorplans/`: the floor plan images the apartments use.
- `pricing.json`: today's availability and prices. **Written only by REVE
  Office**, not edited here (see below). Until the first publish the site says
  availability is being updated.

## Pricing (published from REVE Office)

When a signed-in agent uploads the daily pricing sheet in REVE Office
(Tour › Daily pricing sheet), REVE Office writes `pricing.json` here and
confirms "Prospect site published with pricing as of …". GitHub Pages puts it
live within a minute or two. Prospects can only read it.

`pricing.json` holds, per available apartment: the move-in date, rent by lease
term, the best term and the special (weeks free or dollars off); plus `asOf`,
when the pricing sheet was uploaded.

Rules the page enforces:

- Prices show for **48 hours after `asOf`**. After that the page shows
  availability only, with: *Updated pricing and availability may be changed.
  For current details, contact the leasing office or check the reveboulder.com
  website.* Publishing an old sheet again never extends this.
- A **quote** (the prices in an apartment's details) is valid for 48 hours from
  the hour it is given, rounded up: viewed at 9:27 AM, it's valid until
  10:00 AM two days later.

### The publish key (one-time setup by the Owner)

REVE Office needs a GitHub token that can only change this repo:

1. On GitHub: your picture › **Settings** › **Developer settings** ›
   **Personal access tokens** › **Fine-grained tokens** › **Generate new token**.
2. Name it "REVE prospect publish". Resource owner: **reveboulder**. Expiration:
   the longest allowed (note the date; publishing stops when it expires).
3. Repository access: **Only select repositories** › **reveboulder/prospect**.
4. Permissions › Repository permissions › **Contents: Read and write**
   (Metadata: Read-only is added automatically). Nothing else.
5. **Generate token** and copy it.
6. In REVE Office, signed in as the Owner: **Admin › Settings › Prospect Site**
   › paste it › **Save key** (it's checked with GitHub first). Every
   signed-in agent can then publish; it happens on each daily upload.

If the key is refused (expired or removed), REVE Office says so on upload;
make a new one and save it the same way.

## Updating the map or unit details

`data/map.json`, `data/units.json` and `floorplans/` come from REVE Office's
site map and unit list. If those change there, they're copied here again.
