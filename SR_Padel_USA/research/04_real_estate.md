# 04 — Real Estate & Site Acquisition: SR Padel USA (Bay Area flagship, ~6 indoor courts)

Reference date: 2026-12-15. Companion files: `04_listings.json` (20 leads), `04_site_scores.json`, `04_sources.json` (R01–R55).

## 0. Read this first — evidence quality

- **Every external figure in this file is "search snippet only".** In this session all direct page access (WebFetch and curl) was blocked by the network policy (LoopNet, Crexi, Cushman & Wakefield, CBRE, Kidder, municode, padelfip.com, lta.org.uk, padelusa.org all refused). Data comes from web-search result summaries; no listing page, PDF or code section was opened and read in full.
- **The shared web-search budget ran out after ~36 searches.** Four planned searches did not run: (a) California Building Code change of occupancy, (b) padel noise measurements, (c) court-spacing/layout guidance, (d) Census demographics. Content on those topics is marked **[analyst, unsourced]** and must be verified.
- Zoning status is confirmed with reasonable confidence only for **Dublin**. For the other seven cities the use-table cell was not legible in the snippets; what is known comes from precedents and partial text.
- Nothing here is a verified availability. All listings must be confirmed with the listing broker; aggregator pages are often stale.

---

## 1. Technical requirements

### 1.1 Court and height standards

| Item | Requirement | Source |
|---|---|---|
| Playing area | 20 m × 10 m (65.6 ft × 32.8 ft), tolerance 0.5% | FIP Rules of Padel (R01) |
| Minimum free height (indoor) | **6 m = 19.7 ft** over the whole court, no obstructions (lights etc.) | FIP (R01) |
| Recommended for new facilities | **8 m = 26.2 ft** | Older FIP regulations (R02) |
| LTA (GB) guidance | ≥ 6.0 m at rear of court, 8.0 m above the net line; 8.0 m everywhere where possible | LTA (R03) |
| US operator rule of thumb | "at least 26 ft of unobstructed height"; measure clear height, not roof height | PadelBrowser blog (R05), low authority |
| USPA/ASBA manual | "Padel Courts: Installation and Maintenance" (Sept 2025) exists, sold by ASBA for $39.95; **not public, clear-height figure not seen** | R04 |

Secondary guides quote 7 m (23 ft) as a recommendation; the FIP's own older text says 8 m. Recommendation: buy the ASBA manual ($39.95) before lease negotiations.

### 1.2 What that means for Bay Area warehouse stock

| Advertised clear height | Metres | Verdict |
|---|---|---|
| 16–18 ft (most Dublin/Pleasanton flex found) | 4.9–5.5 m | **Fails** FIP minimum |
| 20 ft | 6.1 m | Fails in practice: no room for lights, sprinkler mains, ducts |
| 22 ft | 6.7 m | Marginal: ~0.7 m for services; laser survey of lowest obstruction needed |
| **24 ft** (common 1990s+ product) | 7.3 m | **Meets the 6 m minimum** with ~1.3 m for lighting/HVAC; below the 8 m recommendation (lobs will hit the roof occasionally) |
| 28 ft+ | 8.5 m+ | Meets the 8 m recommendation — tournament-grade; Park Padel Oyster Point reports 28 ft (R22), Diablo Padel advertises 30 ft (R54) |

Practical screening rule: **minimum 24 ft clear, prefer 28 ft+**. "Clear height" in listings is normally to the underside of structure; sprinkler mains, unit heaters and lights may hang lower, so each building needs a measured survey **[analyst, unsourced]**. Competitors' 28–30 ft ceilings mean a 24 ft flagship would be visibly inferior on this point.

### 1.3 Building area for 6 courts — analyst computation

No public standard for run-off between padel courts was retrieved (search budget). Assumptions below are mine and stated explicitly.

| Component | Assumption | m² | sf |
|---|---|---|---|
| Net playing area | 6 × 200 m² | 1,200 | 12,917 |
| Court hall, compact 3×2 grid | 1 m between courts, 1.5 m perimeter, 2 m centre aisle → 35 m × 45 m | 1,575 | 16,953 |
| Court hall, comfortable 3×2 grid | 2 m between courts, 2 m perimeter, 3 m centre aisle → 38 m × 47 m | 1,786 | 19,224 |
| Court hall, 6 in a row | 1.5 m gaps, 2 m ends, 2 m + 4 m aisles → 71.5 m × 26 m | 1,859 | 20,010 |
| Reception + pro shop | | 65 | 700 |
| Lounge / café / viewing | | 140 | 1,500 |
| Changing rooms, showers, restrooms | 2 rooms, ~4 showers each | 167 | 1,800 |
| Staff office, storage, MEP, janitor | | 93 | 1,000 |
| Internal circulation (~20% of amenity) | | 93 | 1,000 |
| **Amenity block** | (can sit partly on a mezzanine) | **558** | **6,000** |

**Total building need: ~22,000–26,000 sf** (court hall 17,000–20,000 sf + amenities 4,500–6,000 sf). Search band used: 20,000–35,000 sf; ~25,000 sf is the target; 30,000+ sf leaves room for courts 7–8.

Other physical screens **[analyst, unsourced]**: column grid must leave 10 m × 20 m column-free bays (or columns falling in the gaps); slab flatness; no need for dock doors, but at least one grade-level door helps court-glass delivery.

---

## 2. Market data — industrial vacancy and asking rents (Q3 2026 unless noted)

All rents $/sf/month. Brokerages use different inventories and definitions — do not mix them.

| Submarket | Source (period) | Vacancy | Avg asking rent | ID |
|---|---|---|---|---|
| East Bay (total) | Kidder Mathews (Q3 2026) | 8.3% direct / 10.0% total | $1.60 (Q2: $1.59) | R06 |
| East Bay / Oakland | Cushman & Wakefield MarketBeat (Q3 2026, dated 2026-10-22) | 8.4% (+60 bps QoQ) | not retrieved; new Fremont/Hayward listings $1.95–$2.25 | R08 |
| East Bay / Oakland | Savills (Q3 2026) | 9.7% | $1.26 (from $1.30) | R07 |
| East Bay | Lee & Associates (Q3 2026) | — | ~$1.43 NNN (column order inferred) | R09 |
| Fremont/Newark | Kidder Mathews (Q3 2026) | ~6.8% | ~$1.71 (columns uncertain) | R06 |
| Tri-Valley (Livermore/Dublin/Pleasanton) | Lee & Associates (Q3 2026) | 10.0% (Q2 10.2%, Q1 13.8%) | not retrieved | R12 |
| Tri-Valley | Cushman & Wakefield (Q3 2026) | 7.3% (−210 bps QoQ) | not retrieved | R13 |
| Tri-Valley | CBRE (**Q4 2025**, latest found) | 7.7% | $1.19 NNN | R14 |
| Silicon Valley | Kidder Mathews (Q3 2026) | warehouse 6.7% | $1.83 NNN direct industrial; $1.72 NNN warehouse | R10 |
| Peninsula | Kidder Mathews (Q3 2026) | 7.8% direct; 9.2% availability | $1.96 NNN | R15 |
| Peninsula | CBRE (Q3 2026) | not retrieved | $1.96 NNN (from $2.00) | R16 |
| San Mateo County | Cushman & Wakefield (**Q2 2026**) | 4.7% | $1.74 | R17 |

Exact URLs are in `04_sources.json`. **Gaps:** no Q3 2026 Tri-Valley asking rent; no city-level rows for Hayward, Oakland, San Leandro, San Jose, Santa Clara; no flex/R&D report figures; Colliers, JLL and Newmark reports were not found.

Reading: rent rises west and south (Tri-Valley ≈ $1.2 → East Bay ≈ $1.4–1.6 → Silicon Valley ≈ $1.7–1.8 → Peninsula ≈ $2.0). Vacancy of 8–10% in East Bay/Tri-Valley gives a tenant leverage on free rent and TI, which matters for a non-standard use.

**Rent budget (computed from listings below):** 25,000 sf at $1.05–$1.65/sf/month = **$26,000–$41,000/month base ($315k–$495k/year)**, plus NNN charges (one listing shows $0.21/sf/month opex, R47; assume $0.25–$0.45 until quoted **[analyst]**).

---

## 3. Current listings (20 leads; all "search snippet only" — confirm with broker)

Full fields in `04_listings.json`. Monthly rents converted from annual where needed.

| # | Address, city | Available sf | Clear ht | Asking rent | Fit |
|---|---|---|---|---|---|
| 1 | **6567 Brisa St, Livermore** | 33,143 (26,643 whse + 6,500 office) | 24 ft | $34,800/mo (~$1.05/sf) | Best all-round match; phone 925-239-1425 (Showcase) |
| 2 | Prologis Park Livermore 3, Livermore | ~30,697 | 24 ft min | not shown | Institutional landlord — test use acceptance |
| 3 | 7066 Las Positas Rd, Livermore | 21,331 | not shown | not shown | Verify height |
| 4 | 5990–5996 Gleason Dr, Dublin | 23,998–33,559 | 22 ft | not shown | Best Dublin option; height marginal |
| 5 | 6575 Trinity Ct, Dublin | 20,700 | not shown | on request | Likely low clear height |
| 6 | 45388 Warm Springs Blvd, Fremont | 13,410–23,051 | 24 ft | $17.40/sf/yr (~$1.45) | C&W listing |
| 7 | 2700–2728 Prune Ave, Fremont | 25,474+ | 24 ft | on request (NNN) | Right size |
| 8 | 48541 Warm Springs Blvd, Fremont | 10,000–61,340 | 24 ft | not shown | Divisible, expansion |
| 9 | Mowry Business Center, Newark | 16,377 | 24 ft | $19.80/sf/yr NNN (~$1.65) | Near miss (4 courts) |
| 10 | **2263–2277 National Ave, Hayward** | 25,784 | 24–28 ft | not shown | Best height found; Newmark |
| 11 | 23751–23759 Eichler St Bldg 2, Hayward | 24,000 | 22–24 ft | $14.40/sf/yr NNN ($1.20) | C&W; multi-tenant park |
| 12 | 31801 Hayman St, Hayward | 24,000 | not shown | $1.38/sf/mo | Verify height |
| 13 | 835 Fremont Ave, San Leandro | ~25,900 (21,900 whse + 4,000 office) | 24 ft | TBD; sale or lease | Purchase option; sprinklered |
| 14 | 2300 Polvorosa Ave, San Leandro | ~20,000 | 23–26 ft | not shown | JLL flyer; tight size |
| 15 | 1936–1980 W Avenue 140th, San Leandro | ~35,458 | 22–24 ft | not shown | Room for 7–8 courts |
| 16 | 2378 Polvorosa Ave, San Leandro | 28,920 (8,000 office) | 22 ft | not shown | Office convertible to amenities |
| 17 | **6195–6201 Coliseum Way, Oakland** | units 19,000–39,830 | 24 ft, ESFR | $0.90–$0.95/sf/mo | Cheapest; Colliers flyer |
| 18 | 470 Needles Dr, San Jose | ~29,670 | 24 ft | $0.99 NNN + $0.21 opex (inconsistent field) | CBRE; rate suspiciously low |
| 19 | 890 Service St, San Jose | 12,747–25,494 | 24 ft | $17.88/sf/yr NNN ($1.49) | Right size |
| 20 | Rockin' Jump trampoline park, Concord (comp) | 24,000 | not shown | $31,884/mo (~$1.33/sf) | Business sale pending; rent comp for assembly-use box |

**Screened out / incomplete:** 6591 Sierra Ln Dublin (30,723 sf, $22.20/sf/yr, 16 ft); 6938/6761/6988 Sierra Ct Dublin (16–20 ft); 1279 Quarry Ln Pleasanton (21,285 sf, 18 ft); 2021 Omega Dr San Ramon (20 ft); 14054–14072 Catalina St San Leandro (19,800 sf, 20 ft); 745 85th Ave Oakland (24 ft, no size/price); 950 Yosemite Dr Milpitas (24 ft, no size/price); 384 Laurelwood Rd and 1501 Martin Ave Santa Clara (33,000 / 37,780 sf, height not shown); 550 E Trimble Rd San Jose (sublease to 2027-06-30 — too short).

**Not found:** any vacant former sports facility or big-box in the size band; any Pleasanton or San Ramon building ≥ 22 ft; parking counts and zoning for any listing (not in snippets). Livermore's Pickleball Kingdom took a former JOANN store (R24), which shows that retail big-box is a live alternative — but ceiling heights in that format need checking.

---

## 4. Zoning and entitlement

### 4.1 Indoor commercial recreation in industrial zones — by city

| City | Status in industrial zones | Confidence | Basis |
|---|---|---|---|
| **Dublin** | **Permitted** in M-P, M-1, M-2 (also C-1, C-2) by ministerial **Zoning Clearance** if standards are met; otherwise **Minor Use Permit**; CUP only for a parking exception | Medium-high | DMC Ch. 8.70 "Recreational Facilities (Indoor)" (R18) |
| **Livermore** | **CUP** (Planning Commission), routinely granted | Medium | Dec 2024 staff report: I-3 batting facility CUP, "PC has previously approved other CUPs for indoor commercial recreation in industrial buildings" (R25); Pickleball Kingdom CUP 4-0, June 2026 (R24); Dev. Code Part 6 standards (R29) |
| **Fremont** | Use listed in Ch. 18.50 table 18.50.090; permit type **not confirmed**; in practice **CUP**, slow | Low-medium | R20; badminton CUP ~1 year (R23) |
| **Hayward** | "Recreational Facility" row in Table 10-1.1603 (P / AUP / CUP codes); IL/IG/IP cells **not confirmed** | Low-medium | R21 |
| **San Leandro** | Restricted: assembly/commercial recreation channelled to **(AU) overlay** industrial parcels with **CUP** | Low-medium | Ord. 2012-004 history, Sec. 2.12.200 (R28) |
| **San Jose** | **Conditional**, dependent on General Plan designation, in several industrial districts; not allowed in one | Low | Table 20-110 snippet via mirror (R26) |
| **Oakland** | Likely **CUP** ("entertainment, educational and athletic uses"); Ch. 17.73 row not confirmed; 2025 amendments may relax | Low | R27 |
| **Pleasanton** | **Not confirmed**; Table 18.44.080 + use permit under Ch. 18.124; many parks are PUDs with their own use lists | Low | R19 |

No city was found where the use is clearly prohibited outright, but none besides Dublin was confirmed as by-right. **Action:** request a written zoning verification letter for any shortlisted parcel before signing a letter of intent.

### 4.2 Precedents

- **Padel, South San Francisco:** Park Padel, 550 Eccles Ave — CUP (P23-0104 / UP23-0005) in the Business Technology Park-High district, CEQA categorical exemption; now operating 6 indoor courts under 28 ft ceilings (R22). Closest precedent to the SR Padel concept.
- **Pickleball, Livermore:** Pickleball Kingdom, 8 indoor courts, former JOANN at 4650 Arroyo Vista — CUP approved 4-0 on June 16, 2026; 6am–10pm; all play indoors (R24).
- **Batting cages, Livermore I-3 heavy industrial:** ~19,165 sf, CUP heard Dec 3, 2024 (R25).
- **Badminton, Fremont industrial zone:** CUP granted after ~1 year, with traffic study and parking work (R23, broker-reported).
- **Pickleball, Carlsbad (out of area):** Minor CUP for a 56,915 sf industrial warehouse conversion (R53).
- **Not found:** Bay Area climbing-gym or trampoline-park approvals (the searches returned none), any Diablo Padel Oakland case file, and Bay Padel Sunnyvale's permit.

### 4.3 Building code, accessibility, parking **[analyst, unsourced — verify with a California architect]**

The CBC search did not run. The points below are from professional knowledge, not from a source read in this session.

- **Occupancy:** warehouses are normally Group S-1 (flex may be B/F-1). Indoor courts without spectator seating are normally Group A-3; with fixed spectator seating A-4. A change of occupancy under the California Existing Building Code brings egress, fire protection, plumbing-fixture and possibly structural/seismic review.
- **Sprinklers:** Group A-3 fire areas over 12,000 sf (or occupant load ≥ 300) require sprinklers (CBC 903.2.1.3), so a ~25,000 sf club needs a sprinklered building. Most 24 ft+ Bay Area warehouses already are (two listings state ESFR/fully sprinklered); budget for head relocation and for coverage under any mezzanine.
- **Occupant load:** the factor the building official applies to the court hall (exercise 50 sf/person vs actual use) decides whether the load passes 300, which affects exits, plumbing counts and risk category. Settle this in a pre-application meeting.
- **Accessibility:** CBC Chapter 11B applies to the alteration, including path-of-travel upgrades (entrance, route, restrooms, parking, signage); spending is capped at 20% of project cost only below the annually adjusted valuation threshold, which this project will exceed. Courts need an accessible route and at least one accessible entry.
- **Energy:** new HVAC and lighting must meet Title 24 Part 6; warehouses are often unconditioned, so HVAC is a new system, not an upgrade.
- **Parking demand (computed):** 6 courts × 4 players = 24 on court; with changeover overlap (~24), staff (~5) and lounge/coaching (~5–10), peak ≈ **55–65 cars ≈ 2.2–2.6 stalls per 1,000 sf on 25,000 sf**. Warehouses are often parked at about 1–2 per 1,000 sf, so parking is a likely pinch point and a likely CUP condition (Dublin requires a CUP for parking exceptions, R18; Fremont required a traffic study, R23).

### 4.4 Noise

- Indoor operation removes most of the issue; Livermore conditioned its pickleball CUP on all play being indoors (R24).
- UK experience shows outdoor padel generates complaints: the LTA expects noise and light surveys where homes are within 50 m (R03); a UK magistrates' court upheld a nuisance finding over "explosive" padel noise (search result title only: localgovernmentlawyer.co.uk). Oakland requires a CUP for outdoor activity within 300 ft of a residential zone (R27).
- Measured dB values were not retrieved (search did not run). For a warehouse: keep roll-up doors closed during play, check the wall shared with any neighbouring tenant, and avoid sites backing onto housing.

### 4.5 Timelines

| Step | Evidence | Planning assumption [analyst] |
|---|---|---|
| Zoning approval | Dublin: ministerial clearance (R18). Livermore: single PC hearing (R24). Fremont: ~12 months vs "usual" 6 (R23). A vendor claim of 60–90 days for change of use (R52) is not credible for these cities. | 1–2 months (Dublin clearance) / 4–8 months (CUP) / up to 12 months (Fremont-type) |
| Building permit (change of occupancy TI) | not sourced | 2–4 months, partly overlapping |
| Construction + court install | not sourced | 3–5 months |
| **Lease signing → opening** | | **~9–15 months**; negotiate free rent / a CUP contingency accordingly |

---

## 5. Weighted site-selection model

Weights (sum 100): household income 15, competitor proximity 15, zoning feasibility 13, drive-time access 12, rent 12, building suitability 12, population density 8, parking 8, expansion potential 5. Scores 1–5 (5 = best for SR Padel). Full justifications per cell in `04_site_scores.json`.

| Rank | Submarket | Dens. | Inc. | Access | Compet. | Park. | Rent | Bldg | Zoning | Expan. | **Weighted** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Livermore | 2 | 4 | 3 | 5 | 4 | 5 | 5 | 4 | 4 | **4.11** |
| 2 | Dublin / Pleasanton / San Ramon | 3 | 5 | 4 | 5 | 4 | 3 | 2 | 4 | 3 | **3.81** |
| 3 | Fremont / Newark | 4 | 5 | 4 | 4 | 3 | 3 | 4 | 2 | 3 | **3.64** |
| 4 | Hayward | 4 | 3 | 4 | 4 | 2 | 4 | 5 | 3 | 3 | **3.63** |
| 5 | Oakland (Coliseum) | 5 | 2 | 4 | 2 | 3 | 5 | 5 | 3 | 4 | **3.51** |
| 6 | San Jose | 5 | 4 | 4 | 2 | 3 | 3 | 4 | 3 | 3 | **3.40** |
| 7 | Peninsula (reference) | 4 | 5 | 4 | 1 | 2 | 1 | 3 | 4 | 2 | **2.96** |
| 8 | San Leandro | 4 | 2 | 4 | 3 | 2 | 3 | 4 | 2 | 2 | **2.91** |
| 8 | Santa Clara / Sunnyvale / Milpitas | 4 | 5 | 4 | 1 | 3 | 2 | 2 | 3 | 2 | **2.91** |

**How much to trust this ranking:**
- Rent, building, zoning and competitor scores are tied to snippets gathered here and in `03_notes_raw.md`.
- **Density, income and drive-time scores are analyst priors, not sourced** (the Census search did not run). They carry 35% of the weight. Replace with ACS 5-year data and 15/20-minute drive-time isochrones before a decision.
- Livermore wins on supply-side factors (cheap, tall, available, CUP precedent). Dublin/Pleasanton/San Ramon wins on demand-side factors (income, access, white space) but has almost no tall buildings. The two are one catchment along I-580.
- The gaps between ranks 2–5 (3.81–3.51) are small relative to the uncertainty in the scores.

**Recommendation:** focus the search on the **Tri-Valley I-580 corridor** — first choice a ≥24 ft building in Dublin (ministerial zoning path) or west Livermore; 6567 Brisa St (Livermore) is the lead to qualify first. Keep **Fremont (Warm Springs)** and **Hayward (National Ave)** as second-track options with larger catchments but slower or unconfirmed entitlement. Treat Oakland Coliseum as a low-rent fallback only, given Diablo Padel's planned 6 indoor courts in Oakland for 2027.

---

## 6. Conversion cost benchmarks

All from vendor, franchisor or blog sources (low confidence, national not Bay Area).

| Item | Benchmark | Source |
|---|---|---|
| Warehouse → indoor court-sports TI | $40–$100/sf; franchisor disclosure "up to $60/sf" for vanilla-shell conversion, total construction $1.08M–$1.8M | R50 |
| Per court, all-in conversion (pickleball) | $50,000–$150,000 | R50 |
| HVAC (warehouse) | $6–$18/sf full system; packaged rooftop units $14–$28/sf installed | R50 |
| Padel court, indoor | $70,000–$100,000+ per court incl. structure; conversions $50,000–$150,000 per court; 15–30% multi-court discount | R51 |
| Padel court, outdoor | $38,000–$55,000 | R51 |
| Whole-club budget (US) | $500k–$2M+ | R51 |
| Leasehold improvements, hybrid 6 padel + 10 pickleball | $380,000 (concrete, HVAC, lighting, partitions) — manufacturer figure, looks low | R52 |
| Sprinklers, restrooms/showers ($/sf or per fixture) | **not found** | — |

**Planning range for SR Padel (computed, 25,000 sf, 6 courts):**
- Building TI at the sourced $40–$100/sf = **$1.0M–$2.5M**.
- Courts at $70k–$100k each = **$420k–$600k**.
- **Total ≈ $1.4M–$3.1M** before FF&E, soft costs and pre-opening rent. Bay Area labour and code costs argue for the upper half **[analyst]**. Locker rooms with showers and new HVAC are the two largest TI lines; an already sprinklered, partly conditioned building with existing office (e.g. leads 1, 13, 16) reduces both.
- Get a contractor's conceptual estimate on a specific building; the public numbers are too wide to budget from.

---

## 7. Open items

1. Open and read the Q3 2026 broker PDFs (URLs in `04_sources.json`) for Tri-Valley rent and city-level rows.
2. Call brokers on leads 1, 10, 7, 6, 4, 13: availability, NNN rate and opex, measured clear height to lowest obstruction, column grid, parking count, sprinkler type, power, landlord stance on assembly use.
3. Zoning verification for each shortlisted parcel; confirm use-table cells for Fremont, Hayward, Pleasanton, San Jose, Oakland, San Leandro.
4. Buy the ASBA/USPA manual; get court-spacing and height guidance from the court supplier.
5. Commission a code analysis (occupancy, occupant load, sprinklers, 11B, seismic) from a California architect.
6. Replace demographic priors in the scoring model with ACS data and drive-time isochrones.
7. To make re-verification possible in a future session, the network policy needs to allow: loopnet.com, crexi.com, cushmanwakefield.com, cbre.com, kidder.com, lee-associates.com, codepublishing.com, ecode360.com, library.municode.com, hayward-ca.gov, padelfip.com, padelusa.org, lta.org.uk.
