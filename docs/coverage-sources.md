# Coverage: Africa, the Caribbean, India and China

Board item `indy-coverage`. Research only; no records are added yet.

## What Indy already has there

UKHO already covers these coasts. Counts from `public/wrecks.json` (rough bounding boxes, see `scripts/wikidata-wrecks.rq`):

| Region | Records | Wrecks | Named | Named, sunk before 1900 |
|---|---|---|---|---|
| Africa | 11,771 | 8,760 | 2,853 | 21 |
| Caribbean | 3,116 | 2,534 | 850 | 17 |
| India | 1,420 | 1,226 | 611 | 11 |
| China | 3,060 | 2,339 | 618 | 3 |

So the gap is not modern hazards, it's **historical, named wrecks** (East Indiamen, Spanish fleets, junks): about 50 pre-1900 named wrecks across all four regions. That is what a new source must add.

## Candidate sources

| Source | Covers | Positions | Licence | Verdict |
|---|---|---|---|---|
| **Wikidata** shipwreck items (query in `scripts/wikidata-wrecks.rq`) | Worldwide, strongest on famous historical wrecks | Yes, per item | CC0 | **Best first step.** Free to merge, has dates and links to Wikipedia. Size unknown until the query is run. |
| [Zenodo "Ship Wrecks dataset"](https://zenodo.org/records/7347768) (Wikipedia lists, 2022) | Worldwide | Not confirmed | CC BY 4.0 (the source text is CC BY-SA) | 732 kB CSV. Check columns; likely overlaps Wikidata. |
| [Overberg list for SAHRA](https://d7.westerncape.gov.za/sites/www.westerncape.gov.za/files/documents/2005/6/annex_6_-_list_of_shipwrecks.pdf) | ~200 wrecks, Western Cape, 1673-1994 | Place names only | None stated | Good for names/dates to enrich UKHO points; would need hand geocoding. |
| SAHRA / [SAHRIS](https://sahris.org.za) shipwreck inventory | South Africa (size not published) | Held by SAHRA | Not open | Would need a data request to SAHRA. |
| [Trouet et al. 2016, NOAA NCEI](https://www.ncei.noaa.gov/pub/data/paleo/historical/caribbean/trouet2016ship.txt) | Caribbean 1495-1825 | **No**, yearly counts only | Public, cite | Not usable as points. |
| [Roncador Cay study](https://link.springer.com/article/10.1007/s10761-021-00612-9) | 23 Colombian Caribbean wrecks | Withheld by Colombian law | CC BY article | Not usable as points. |
| [Bahamas database, Allen Exploration](https://www.smithsonianmag.com/smart-news/shipwrecks-bahamas-research-map-180982314/) | 176 wrecks, 1526-1976 | Not published | Not published | Museum exhibit only. |
| Atlas of Mutual Heritage / VOC wrecks | Dutch East India Co. losses (Cape, India, China Sea) | Partly | Check terms | Worth a look for India and China, which have the thinnest historical cover. |

China and India have no open national wreck register that turned up; Wikidata and VOC records are the realistic sources there.

## Next step

1. Run `scripts/wikidata-wrecks.rq` on query.wikidata.org, download CSV.
2. If it's worth it, add a `src` value for Wikidata in `public/wrecks.json` (UKHO = 0, NOAA = 1) and a converter that drops items already within ~1 km of a UKHO point with the same name, then `npm run load`.

Step 2's converter now exists: `scripts/wikidata-wrecks.mjs` (source 5, `wikidata`), tested on a fixture in `tests/wikidata.test.mjs`. Only step 1, downloading the CSV, is left.

Not done here: no network in the build sandbox, so the Wikidata query and the Zenodo CSV were not run or opened.
