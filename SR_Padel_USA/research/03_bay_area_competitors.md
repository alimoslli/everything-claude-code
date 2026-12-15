# 03 - Bay Area padel competitor map (SR Padel USA)

Checked on: 2026-12-15. Analyst workstream B (competitive intelligence).
Companion files: `03_competitors.json` (10 facility objects), `03_demographics.json` (15 cities), `03_sources.json` (55 sources, IDs B01-B55), `03_notes_raw.md` (working notes).

## 0. How far to trust this file

- **Direct page fetches were blocked for every host tried** (baypadel.us, parkpadel.com, playtomic.com, padelbrowser.com, diablopadel.com, thesanjoseblog.com, census.gov all returned ENOTFOUND). Everything below comes from **WebSearch result summaries**, not from reading the pages. Those hosts must be allowed in the session's network settings before prices and court counts can be confirmed at source.
- **The web-search budget ran out** after about 45 searches (shared limit across agents). Not completed: Census figures for Santa Clara city and Sunnyvale, a 2020-2024 refresh for Redwood City, county populations for Alameda, Contra Costa and Marin, city-by-city planning-agenda checks, and per-club Google review counts.
- Nothing has been filled from memory. Unknowns are `null` in the JSON and "not found" or "unverified" here.
- Latitude/longitude values are **approximate**, placed by the analyst from the street address, not geocoded.
- Operator prices conflict across sources for both main competitors. Treat every price as indicative until read off the operator's own booking page.

## 1. Headline

- **7 operational padel venues with about 35 courts** were verified across the nine-county area: 4 Bay Padel, 2 Park Padel, 1 Flyte (Marin). One further temporary single court in Sunnyvale could not be confirmed as still standing.
- **Two operators hold about 89% of courts**: Bay Padel 22 (63%), Park Padel 9 (26%), Flyte 4 (11%).
- **The East Bay and Tri-Valley have no operational padel court.** The only pipeline anywhere in the region is in Oakland: 2 outdoor courts due to open in December 2026 and a 6-court indoor club announced for 2027 with no site named.
- **No padel was found** in Berkeley, Alameda, Emeryville, San Leandro, Hayward, Fremont, Newark, Union City, Dublin, Pleasanton, Livermore, San Ramon, Danville, Walnut Creek, Redwood City, San Mateo, Mountain View, Santa Clara, Napa or Sonoma. That is absence of evidence in about 45 searches, not proof of absence.
- **No national or international chain** (Padel Haus, Ultra, Reserve, Ballers, Epic, Taktika as a permanent club) was found announcing a Bay Area site. **No Bay Club padel** was found; Bay Club's own pages mention pickleball and tennis only.
- **Indoor supply is 18 courts in four buildings**: Treasure Island 6, Dogpatch 2, South San Francisco 6, Sunnyvale 4. A 6-court indoor SR Padel flagship would add a third to regional indoor capacity.

## 2. Competitor table

Status is as of 2026-12-15. "PB" = Padel Browser directory. Full field set and source URLs per venue are in `03_competitors.json`.

### 2a. Operational

| # | Venue | Address | Padel courts | Type | Opened | Booking | Subregion |
|---|---|---|---|---|---|---|---|
| 1 | Bay Padel - Treasure Island | 29 Avenue G (Hangar 3), Treasure Island, SF | 6 | Indoor, 85 ft hangar | Sept 2023 | Bay Padel / Play by Point (not re-verified) | SF |
| 2 | Bay Padel - Dogpatch (Pier 70) | 1070 Maryland St, SF | 6 (2 indoor + 4 outdoor) | Mixed | Indoor c. 2025 (date not found); outdoor soft opening Oct 3, 2026 | Bay Padel | SF |
| 3 | Park Padel - Embarcadero Plaza | Embarcadero Plaza, SF 94105 | 3 | Outdoor, uncovered | Autumn 2023 | Playtomic | SF |
| 4 | Park Padel - Oyster Point | 550-4 Eccles Ave, South San Francisco 94080 | 6 | Indoor, 28 ft | Nov 2024 | Playtomic | Peninsula |
| 5 | Bay Padel - Sunnyvale | 1365 Geneva Dr, Sunnyvale | 4 | Indoor | Not found | Bay Padel | South Bay |
| 6 | Bay Padel - San Jose (Creekside Socials) | 87 Barack Obama Blvd (also listed as 92 S Montgomery St), San Jose | 6 | Outdoor | Soft opening Jul 11, 2026; full operations Sept 2026 | Bay Padel | South Bay |
| 7 | Flyte Racquet Club (Sky Sports) | 440 Smith Ranch Rd, San Rafael | 4 | Not verified | Club c. late 2023; padel date not found | Own site/app | Marin |

Court-count caveats:
- **Treasure Island**: most sources say 6. Funcheap reported a plan to add 2 more (to 8); completion not verified.
- **Dogpatch**: 2 indoor (PB, Potrero View) plus 4 outdoor (Funcheap event listing). CourtSource says 3 indoor. Whether all 6 are in daily service is not verified; the conservative count is 2.
- **Embarcadero**: 3 per Playtomic; one directory says 4.
- **Sunnyvale**: 4 per PB; Bounce (8) and CourtSource (1 outdoor) judged aggregator errors.

### 2b. Pipeline

| # | Venue | Address | Courts | Type | Status | Timing |
|---|---|---|---|---|---|---|
| 8 | Oakland Padel (Embarcadero Cove) | 2102 Dennison St, Oakland | 2 | Outdoor, lighted | Under construction; not confirmed open | Target moved from Nov 1/11, 2026 to "Opening in December" |
| 9 | Diablo Padel | Oakland / East Bay, site not named | 6 | Indoor, 30 ft (planned) | Announced | "Opening 2027", no month |

### 2c. Unverified

| # | Venue | What is known | Why unverified |
|---|---|---|---|
| 10 | Sunnyvale Tennis Center pop-up court (Lifetime Activities x Taktika Padel) | 1 outdoor temporary court; $40/hr resident, $44/hr non-resident per court; 90-min max; racket rental $5 | Operator FAQ says the court is not permanent. Announcement is undated. Excluded from supply totals. PB's "Taktika Sunnyvale" entry (no address) probably refers to it. |

### 2d. Prices, memberships, coaching

| Venue | Court price | Membership | Coaching / academy / juniors | Hours | Rating |
|---|---|---|---|---|---|
| Bay Padel (all four) | Priced **per person**. Third-party figures only: open play $37.50 member / $52.50 non-member (earlier run); Sunnyvale $30-60 per hour (CourtSource, basis unclear); about $112 per court-hour (directory, earlier run) | Conflicting: $49 / $99 / $139 / $319 per month (CourtSource) **or** $139 single-club / $159 regional / $199 all-clubs (PB guide) | Private and group lessons, clinics, kids programmes listed; discounts for students, kids, families, Googlers. **No prices found. No structured academy found.** | Sunnyvale and San Jose: weekdays 7am-11pm, weekends 8am-8pm. SF sites not found | TI: 4.9 / 125 Google (via aggregator); Sunnyvale 4.8 Google (via PB, count not shown) |
| Park Padel - Embarcadero | Conflicting: $100 per court-hour (property site, Aug 2025); $40 per person per hour at 2023 launch ($28 member); PB says members $16-20, non-members $25-40 | Premier $120-125/mo; Squad $60/mo; Founding $300/mo unlimited; multi-club $85/mo off-peak (Playtomic) or $200/mo (earlier run) | Clinics $35-60 | 9am-9pm daily (Playtomic) | Not found |
| Park Padel - Oyster Point | Earlier-run reading: about $30 per person for Premier members vs $50 non-member per hour. PB: non-members $25-40 | As above. Off-peak = weekdays 9am-3pm, weekends 3-8pm | **Adult Academy in three levels (Foundation / Development / Performance)**, weekly 90-min courses on Playtomic; intro clinics; Coach & Play. No junior academy found | Mon-Fri 9am-10pm, Sat-Sun 8am-8pm | Not found |
| Flyte | Not found | Adult and junior memberships exist; prices unpublished | Beginner padel clinics $40-50 incl. racquet | Not found | Not found |
| Oakland Padel | **$75 per court per hour** ($18.75 each for four); same rate all hours | None - pay per booking | None stated | 24/7 by access code (planned) | Not open |
| Diablo Padel | Not published | Founding round "sold out"; price unpublished | Not stated | - | Not open |

### 2e. Amenities and positioning

| Venue | Amenities | Positioning |
|---|---|---|
| Bay Padel - Treasure Island | Lounges, gym, pro shop, coworking space, art gallery; 7 pickleball courts | Large-format flagship and events venue; padel + pickleball |
| Bay Padel - Dogpatch | Snack bar, lounge; 7 outdoor pickleball courts | Urban neighbourhood club; described as members-only by Pickleheads |
| Bay Padel - Sunnyvale | Fitness zone, pro shop | First permanent indoor padel in Silicon Valley; PB says courts are "booked solid" |
| Bay Padel - San Jose | Recovery lounge (contrast therapy, compression boots), cold plunge, sauna, juice bar, event space, parking (planned list) | Wellness-led social club in Google's Creekside interim-use district |
| Park Padel - Embarcadero | Plaza setting, equipment rental; no clubhouse found | Accessible pay-and-play; city partnership; downtown footfall |
| Park Padel - Oyster Point | Lounge, lockers, hot showers, cold towels, Wi-Fi, parking, snack bar | Indoor flagship with the region's only named coaching ladder |
| Flyte | 23 pickleball + 6 tennis courts; PlaySight video on all courts (June 2026) | Pickleball-first multi-racquet club; padel is an add-on |
| Oakland Padel | Unstaffed; rental unconfirmed | Cheapest, no-membership, self-service |
| Diablo Padel | Cafe, sauna, table tennis, lockers, showers (planned) | Membership-first indoor social club |

### 2f. Approximate coordinates

| Venue | Lat | Lon |
|---|---|---|
| Bay Padel - Treasure Island | 37.817 | -122.366 |
| Bay Padel - Dogpatch | 37.761 | -122.386 |
| Park Padel - Embarcadero Plaza | 37.7949 | -122.3948 |
| Park Padel - Oyster Point | 37.662 | -122.388 |
| Bay Padel - Sunnyvale | 37.411 | -122.019 |
| Bay Padel - San Jose | 37.3305 | -121.9005 |
| Flyte Racquet Club | 38.018 | -122.522 |
| Sunnyvale Tennis Center pop-up | 37.364 | -122.034 |
| Oakland Padel | 37.7795 | -122.242 |
| Diablo Padel | none | none |

All approximate. Geocode before mapping or running drive-time analysis.

## 3. Courts per 100,000 residents

Operational courts only. Populations are Census Population Estimates for July 1, 2025 (QuickFacts V2025), read from search summaries.

| Subregion | Operational courts | Population used | Courts per 100k | Pipeline courts |
|---|---|---|---|---|
| San Francisco (city/county) | 15 (11 if Dogpatch outdoor courts are excluded) | 826,079 | **1.82** (1.33 conservative) | 0 verified (+2 at Treasure Island unverified) |
| Peninsula (San Mateo County) | 6 | 743,568 | **0.81** | 0 |
| South Bay (Santa Clara County) | 10 (11 with unverified pop-up) | 1,914,391 | **0.52** (0.57) | 0 |
| East Bay inner | 0 | 909,746 for Oakland + Fremont + Hayward + San Leandro only | **0.00** | 8 (2 outdoor Dec 2026; 6 indoor 2027, no site) |
| Tri-Valley | 0 | 315,824 for Dublin + Pleasanton + San Ramon + Livermore only | **0.00** | 0 |
| Marin | 4 | Not retrieved | Not computed | 0 |

Notes on the denominators:
- East Bay inner excludes Berkeley, Alameda, Emeryville, Newark and Union City; Tri-Valley excludes Danville. Their populations were not retrieved. This does not change the operational result, which is zero.
- If both Oakland projects open, East Bay inner reaches at most 0.88 courts per 100k on the partial denominator. The true figure is lower.
- Marin County population was not retrieved, so no ratio is given.
- The Peninsula's 6 courts all sit at its northern edge in South San Francisco. There is nothing between there and Sunnyvale.
- There is no accepted benchmark for "enough" courts per 100k in a US metro in this file. These ratios rank subregions against each other; they do not show unmet demand.

## 4. Coverage gaps and what evidence is missing

| Area | Supply found | What makes it interesting | What is NOT known |
|---|---|---|---|
| **Tri-Valley** (Dublin, Pleasanton, San Ramon, Livermore) | None, no pipeline | Highest incomes in the set: Dublin $214,385, San Ramon $196,161, Pleasanton $190,124, Livermore $160,775. About 316k residents in four cities | Padel awareness and playing population; share of residents from padel-playing countries; whether tennis/pickleball clubs there see padel enquiries; industrial rents and ceiling heights; whether a 6-court club can fill weekday off-peak hours in a commuter suburb |
| **Fremont / Newark / Union City** | None | Fremont: 226,442 residents, $181,506 median income; sits between the South Bay and East Bay with no club in either direction | Same demand unknowns; padeldir's "Bay Club Fremont" entry is not credible |
| **Inner East Bay** (Oakland, Berkeley, Alameda, Emeryville) | None operational; 8 pipeline courts | Oakland 440,838 residents; Diablo Padel claims a sold-out founding round | No count behind "sold out"; no site; Oakland Padel's opening unconfirmed; incomes are lower (Oakland $101,600, San Leandro $101,420) |
| **Mid-Peninsula** (San Mateo to Mountain View) | None | San Mateo $153,504; Redwood City $150,840 (older vintage); tech workforce; about 30 km of corridor with no court | Industrial space with 8 m+ clear height is scarce and expensive here - not costed; no planning filings found, but city agendas were not individually searched |
| **Walnut Creek / central Contra Costa** | None | Walnut Creek $130,432; affluent Lamorinda catchment nearby | Smaller city (70,012); catchment size depends on drive-time analysis not done here |
| **Marin** | 4 courts at Flyte | Affluent, racquet-club culture | Flyte's padel utilisation, pricing and court type; Bay Padel named Marin as a target in 2025 and has not opened there |
| **Napa / Sonoma** | None found | - | Likely too dispersed for a 6-court flagship; no evidence either way |

**A city without a club is not shown to be a profitable site.** The file contains no demand-side evidence: no utilisation data for existing clubs (other than one "booked solid" remark about Sunnyvale), no waitlist counts, no Playtomic player density, no survey. Before choosing a subregion the project needs: (1) peak and off-peak slot availability scraped from Playtomic and Bay Padel booking pages over two or more weeks; (2) drive-time catchments with ACS income and age bands; (3) broker data on warehouse rents and clear heights; (4) zoning and conditional-use requirements for indoor recreation in the candidate cities.

## 5. Indoor versus outdoor supply

| Type | Courts | Venues |
|---|---|---|
| Indoor | 18 | Treasure Island 6, Dogpatch 2, Oyster Point 6, Sunnyvale 4 |
| Outdoor, uncovered | 13 | Dogpatch 4, Embarcadero 3, San Jose 6 |
| Type not verified | 4 | Flyte |
| Covered-outdoor (canopy) | 0 found | - |

Why it matters here (qualitative; no climate statistics were retrieved in this run, so cite NOAA normals from the market workstream before quoting numbers):
- Bay Area rain is concentrated in roughly November to March. Glass-walled padel courts with sand-dressed turf are generally not played when wet, so outdoor clubs lose bookable hours in the season when indoor demand peaks.
- San Francisco and the bayshore are windy and foggy in summer evenings. This affects Embarcadero and Dogpatch outdoor courts in particular.
- San Jose and the inland valleys are drier and warmer, but Tri-Valley summer afternoons are hot, which pushes outdoor play to mornings and evenings.
- Every pipeline court confirmed with an address is outdoor (Oakland Padel). The only indoor pipeline (Diablo) has no site.
- South of Sunnyvale and east of the Bay there is **no indoor padel at all**. San Jose's 6 courts are outdoor.

Implication: an indoor 6-court venue sells weather-proof, year-round reliability, which matters most for coaching programmes, leagues and corporate bookings that cannot tolerate cancellations. Whether members pay a premium for that is untested in this file.

## 6. Customer-experience gaps

These are inferred from how the clubs are set up and described. **Review text could not be read**, so none of this is confirmed by customer complaints.

1. **Price opacity.** Neither main operator's price list could be pinned down; third-party sources disagree by a factor of two or more. Per-person pricing on top of a monthly fee is harder to compare than a per-court rate.
2. **Membership gates.** Bay Padel Sunnyvale and Dogpatch are described as membership-required or members-only. Casual and first-time players have fewer entry points in the South Bay.
3. **No junior pathway.** No junior academy, school programme or competitive junior squad was found at any venue. "Kids programmes" at Bay Padel are listed without detail.
4. **Thin coaching structure.** Park Padel Oyster Point is the only venue with a named, levelled academy, and it is adult-only. No head-coach credentials, international coaching brand or tournament pathway were found anywhere.
5. **Fragmented booking.** Bay Padel uses its own platform; Park Padel uses Playtomic; Flyte and Oakland Padel use their own sites. Level-matched open play does not cross operators.
6. **Padel shares space with pickleball** at Treasure Island, Dogpatch and Flyte. Padel-first players may see that as dilution; this is a hypothesis.
7. **Site tenure.** Treasure Island (described as "temporarily housed"), Embarcadero Plaza (city activation) and San Jose (interim use on Google land whose master plan is on hold) are all on uncertain tenure. Members cannot count on those venues long term; equally, SR Padel cannot count on them closing.
8. **Access.** Treasure Island needs a bridge trip or ferry; Embarcadero has no parking or clubhouse. Oyster Point and Sunnyvale are car-oriented business parks.

## 7. Where a premium international operator with an academy could differentiate

- **A real academy.** Named head coach, published curriculum, junior squads from about age 8, adult levels, and a competition pathway. No local operator offers this today; Park Padel's adult academy is the closest.
- **Indoor reliability outside San Francisco.** The South Bay, mid-Peninsula, East Bay and Tri-Valley have 4 indoor courts between them, all in Sunnyvale.
- **Padel-only identity** with tournament-grade courts and consistent ceiling height, in contrast to shared padel/pickleball venues.
- **Transparent per-court pricing** with a clear off-peak rate and a simple membership. Oakland Padel's $75 per court-hour sets the low anchor; Embarcadero's $100 per court-hour is the only premium per-court figure found.
- **Hospitality.** Bay Padel San Jose has already moved to recovery lounge, sauna and cold plunge, so wellness amenities alone will not be distinctive. Service standards, food and a members' lounge still could be.
- **Corporate and community programmes** for tech employers. Bay Padel already discounts for Googlers, so this is contested.

Risks to that positioning:
- Bay Padel has four sites, a multi-club membership and a record of opening about one site a year. It has publicly named the East Bay and Marin as targets.
- "Premium international brand" has no proven pull here; both incumbents are local and community-led.
- An Egyptian operating brand is unknown to Bay Area players. Coaching quality has to be shown, not asserted.

## 8. Competitor strengths and weaknesses

| Operator | Strengths | Weaknesses |
|---|---|---|
| **Bay Padel** (4 sites, 22 courts) | Largest network; multi-club membership; first mover in SF, Sunnyvale and San Jose; strong ratings where visible (4.9 and 4.8); events and wellness amenities; expanding to Los Angeles (Marina del Rey) | Half its newest courts are outdoor; three of four sites on interim or uncertain tenure; padel shares floor with pickleball at two sites; pricing hard to read; no structured academy found; nothing in the East Bay, Tri-Valley or mid-Peninsula |
| **Park Padel** (2 Bay Area sites, 9 courts) | Indoor flagship with parking; Playtomic network effects; only levelled academy in the region; city relationship in SF; accessible brand | Only 6 indoor courts; SF site is 3 exposed outdoor courts on a public plaza; latest growth went to West Sacramento, not the Bay Area; no junior programme found |
| **Flyte** (Marin, 4 courts) | Only padel in Marin; large multi-racquet member base; video analytics | Pickleball-first; padel pricing and court type opaque; no academy |
| **Oakland Padel** (pipeline, 2 courts) | Lowest price; no membership; 24/7; first in the East Bay | Outdoor, unstaffed, two courts, no coaching or social programme; opening has slipped twice |
| **Diablo Padel** (pipeline, 6 indoor) | Would be first indoor club in the East Bay; claims early membership demand | No site, no date beyond "2027", no prices; operator claims only |

## 9. Demographics (Census QuickFacts)

Population = July 1, 2025 estimate. Income = median household income, 2020-2024 ACS 5-year, 2024 dollars. Values were read from search summaries of census.gov, not the live pages. Source URLs are in `03_demographics.json`.

| City | Population | Median household income | Note |
|---|---|---|---|
| San Francisco | 826,079 | $140,970 | |
| Oakland | 440,838 | $101,600 | |
| Fremont | 226,442 | $181,506 | |
| Hayward | 157,113 | $113,318 | |
| Dublin | 71,602 | $214,385 | Highest income in the set |
| Pleasanton | 74,556 | $190,124 | 2020 Census count was 79,871 |
| San Ramon | 86,209 | $196,161 | |
| Livermore | 83,457 | $160,775 | |
| San Leandro | 85,353 | $101,420 | |
| San Jose | 989,814 | $146,427 | |
| Santa Clara | not retrieved | not retrieved | Search budget ran out |
| Sunnyvale | not retrieved | not retrieved | Search budget ran out |
| Redwood City | 82,982 (July 1, 2024) | $150,840 (2019-2023, 2023 dollars) | Older vintage; not comparable with other rows |
| San Mateo | 103,337 | $153,504 | |
| Walnut Creek | 70,012 | $130,432 | |

County figures retrieved: San Mateo County 743,568 and $158,855; Santa Clara County 1,914,391 and $164,281.

## 10. Unverified and rejected items

Unverified (keep on watch list):
- Bay Padel Treasure Island expansion from 6 to 8 padel courts.
- Whether Bay Padel Dogpatch's 4 outdoor courts are in regular service, and the indoor club's opening date.
- Bay Padel Sunnyvale opening date.
- Bay Padel San Jose street address (87 Barack Obama Blvd vs 92 S Montgomery St) and grand-opening date (Sept 12 vs Oct 24, 2026).
- All Bay Padel and Park Padel prices and membership tiers.
- Flyte: padel court type, pricing, opening date.
- Oakland Padel: whether it has opened.
- Diablo Padel: site, timing, prices, size of founding membership.
- Sunnyvale Tennis Center pop-up: whether the court still exists.
- Bay Padel's stated interest in Marin, the East Bay, Santa Cruz, New York and Canada (operator remarks in 2025 press).
- Google review counts for every venue except Treasure Island.

Rejected as not padel (auto-generated padeldir.com entries with no corroboration): Bay Club Fremont, Bay Club Courtside (Campbell), San Jose Swim & Racquet Club, Almaden Swim & Racquet Club, SJC Tennis, The Club at Los Gatos, Napa Valley Paddle, Sunnyvale Municipal Tennis Center as a separate entry, and single-court listings in San Mateo, Burlingame, Foster City and Redwood City.

Outside the Bay Area, noted for operator context only: Park Padel West Sacramento (4 outdoor courts, planned next to the River Cats ballpark); Bay Padel Marina del Rey (Los Angeles, under development).

Not searched or not completed: individual city planning-commission agendas (one combined search returned no Bay Area padel item); Yelp and Google review text; Bay Club, Life Time and private country-club member communications; Instagram announcements; Matchi, CourtReserve and Podplay listings.

## 11. Follow-up needed to close gaps

1. Allow baypadel.us, book.baypadel.us, parkpadel.com, playtomic.com, diablopadel.com, oaklandpadel site and census.gov, then re-read prices, hours and court counts at source.
2. Retrieve Census QuickFacts for Santa Clara city, Sunnyvale, Redwood City (2020-2024), plus Alameda, Contra Costa and Marin counties.
3. Sample booking grids for two weeks to estimate utilisation by daypart at each club.
4. Geocode addresses and build 15- and 25-minute drive-time catchments.
5. Phone-verify Flyte (court type, padel pricing) and the Sunnyvale pop-up.
