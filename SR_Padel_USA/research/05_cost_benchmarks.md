# 05 — Cost and revenue benchmarks for the SR Padel USA financial model

Reference date: 15 December 2026. Scope: a ~6-court indoor flagship in the SF Bay Area.
Source ids (C01…, L01…) resolve in `05_07_sources.json`. Machine-readable table: `05_benchmarks.json`.

## Read this first

- **Total project cost for 6 indoor courts is estimated at about $1.5M (low) / $2.9M (mid) / $5.9M (high)** before any landlord TI allowance. Fit-out, not the courts, is roughly 75–85% of the hard cost. With under $1M on the US side, the venture is not fundable without SR Padel capital, outside equity, or a landlord-funded build.
- **Courts are the small line:** about $50k–$100k each installed (6 courts ≈ $300k–$600k). No formal supplier quotes were obtained; published European kit prices are €18.7k–€28k per court.
- **Tariff exposure is real but bounded:** CBP classifies a padel court as a steel structure (HTS 7308.90.9590). Since April 2026 Section 232 duty applies to the *full* customs value. Depending on annex and origin the rate is 15%, 25% or 50% — roughly $3.6k–$12k per EU court. The annex placement was not confirmed.
- **Occupancy and labour drive operating cost:** about $420k–$723k a year for 25,000 sf (rent + NNN), and San Francisco's minimum wage is $19.61/hr.
- **Break-even utilisation is roughly 43%** at a $95 blended yield per court-hour (before debt service and ancillary income) — close to the 40–50% that vendors quote for year one. The margin of safety is thin.

## How this was done, and what limits it

- 37 web searches ran. The shared search budget then ran out, so ten planned searches did not run (AI voice agents, unstaffed clubs, Sweden, closures, unemployment, SBA rates, Egypt FX, sprinkler/HVAC unit costs, GM wages, Playtomic fees).
- **Page fetching was blocked for every host tried** (sportsfield.com, foley.com, bls.gov, ecfr.gov, travel.state.gov). All figures below come from search-result summaries, not from reading the full pages. The hosts would need to be allowed in the session's network settings to verify them.
- **No supplier quote was obtained.** Nothing in the table carries the "Supplier quote" label. Every court price is a published web price or an estimate. Mejorset, AFP Courts/adidas, Padel Galis, Padelcreations, Padel Courts USA and Xcel/SportsField returned no usable price.
- "Published price" means a figure published by a vendor, operator, government body or research house (including via a secondary site). "Estimate" means an analyst assumption or a derived number.
- Rent, Sweden, pickleball and permitting figures are cross-referenced from the sibling files `04_real_estate.md` and `01_global_us_market.md`.

## Benchmark table

| Cost / revenue line | Low | Mid | High | Unit | Source id | Quote vs estimate |
|---|---|---|---|---|---|---|
| **CAPEX - courts** | | | | | | |
| Panoramic court, EU ex-works/web price (court kit only) | 18,700 | 21,000 | 28,000 | EUR per court | C06, C07, C08 | Published price |
| Panoramic court, China ex-factory | 8,000 | 10,000 | 12,000 | USD per court | C09 | Published price |
| Premium-brand panoramic court (Mejorset / AFP-adidas / Padel Galis class), ex-works | 25,000 | 30,000 | 38,000 | EUR per court | C51 | Estimate |
| Panoramic court installed in the US (kit + freight + install; excl. slab/building) | 50,000 | 70,000 | 100,000 | USD per court | C01, C04, C05, C11 | Estimate |
| Premium turf, installed | 10,000 | 12,000 | 14,000 | USD per court | C05 | Published price |
| Ocean freight, 40ft HC container EU -> US West Coast | 6,000 | 9,000 | 14,000 | USD per container | C51, C06 | Estimate |
| US import duty on EU-origin court (HTS 7308.90.9590), % of FULL customs value | 15 | 25 | 50 | % of customs value | C12, C13, C14, C15, C16, C18, C19 | Estimate |
| US import duty on China-origin court, % of customs value | 25 | 50 | 75 | % of customs value | C14, C15, C19, C51 | Estimate |
| Duty cost per EU court at EUR 21,000 kit value (approx USD 24,000) | 3,600 | 6,000 | 12,000 | USD per court | C51 | Estimate |
| **CAPEX - fit-out (Bay Area)** | | | | | | |
| Reference: SF office fit-out (not sports) | 174 | 228 | 342 | USD per sf | C22, C20, C21 | Published price |
| Reference: US gym / fitness TI | 50 | 100 | 160 | USD per sf | C23 | Published price |
| Warehouse-to-padel conversion, blended over gross building sf | 40 | 65 | 110 | USD per sf | C20, C23, C51 | Estimate |
| Building size for 6 courts + lounge/pro shop/lockers | 20,000 | 25,000 | 30,000 | sf | C51 | Estimate |
| HVAC / ventilation (within blended rate) | 8 | 15 | 30 | USD per sf | C20, C23, C51 | Estimate |
| Fire sprinkler modification (existing sprinklered warehouse) | 3 | 6 | 12 | USD per sf | C51 | Estimate |
| Sports LED lighting per court (if not in court kit) | 6,000 | 10,000 | 18,000 | USD per court | C51 | Estimate |
| Restrooms / showers / lockers package | 150,000 | 300,000 | 500,000 | USD lump sum | C51, C23 | Estimate |
| Electrical (trade reference) | 10 | 25 | 58 | USD per sf | C23, C20 | Published price |
| Soft costs (A&E, permits, CUP, legal) as % of hard cost | 10 | 15 | 20 | % | C51 | Estimate |
| Construction contingency as % of hard cost | 10 | 15 | 20 | % | C51 | Estimate |
| Landlord TI allowance (offset) | 10 | 30 | 60 | USD per sf | C23, C22 | Published price |
| Pre-opening + working-capital reserve | 150,000 | 250,000 | 400,000 | USD | C51 | Estimate |
| TOTAL project cost, 6 indoor courts (before TI allowance) | 1,470,000 | 2,908,000 | 5,860,000 | USD | C51 | Estimate |
| **OPEX** | | | | | | |
| Rent, industrial asking, NNN (Tri-Valley / East Bay-Silicon Valley / Peninsula) | 1.19 | 1.60 | 1.96 | USD per sf per month | C52 | Published price |
| NNN operating charges on top of base rent | 0.21 | 0.35 | 0.45 | USD per sf per month | C52, C51 | Estimate |
| Occupancy cost per year, 25,000 sf (rent + NNN) | 420,000 | 585,000 | 723,000 | USD per year | C52, C51 | Estimate |
| California minimum wage (2026 -> 1 Jan 2027) | 16.90 | 17.40 | 17.40 | USD per hour | C24 | Published price |
| Bay Area city minimum wages 2026 (Alameda / Palo Alto / San Francisco) | 17.46 | 18.70 | 19.61 | USD per hour | C25, C26 | Published price |
| Front-desk / recreation worker wage, SF metro (P10 / median / P90) | 18.26 | 22.26 | 29.77 | USD per hour | C28 | Published price |
| Coach base pay, SF metro (P25 / median / P75) | 43,950 | 54,770 | 73,270 | USD per year | C29 | Published price |
| General manager salary | 95,000 | 130,000 | 175,000 | USD per year | C51, C27 | Estimate |
| Employer burden (payroll tax, workers' comp, benefits) | 12 | 20 | 30 | % of wages | C50, C51 | Estimate |
| Electricity rate, PG&E small commercial B-1 bundled (avg / avg / summer peak) | 0.415 | 0.415 | 0.478 | USD per kWh | C30 | Published price |
| Electricity cost per year, ~25,000 sf hall | 104,000 | 145,000 | 215,000 | USD per year | C30, C51 | Estimate |
| Insurance (GL + property + umbrella, excl. workers' comp) | 20,000 | 35,000 | 60,000 | USD per year | C34, C35, C51 | Estimate |
| Card processing | 2.70 | 2.90 | 3.50 | % of card revenue | C49 | Published price |
| Booking / club-management software | 199 | 499 | 599 | USD per month | C31, C32, C33 | Published price |
| AI replay camera subscription (MATCHi TV) | 25 | 25 | 25 | GBP per court per month | C48 | Published price |
| **REVENUE** | | | | | | |
| Court rental, US secondary markets (Texas) | 25 | 45 | 60 | USD per court-hour | C41, C42 | Published price |
| Court rental, premium metros (SF / LA / NYC / Miami) | 100 | 140 | 200 | USD per court-hour | C36, C37, C38, C40 | Published price |
| Bay Area per-player fee (member / open-play member / non-member) | 30 | 37.50 | 52.50 | USD per person per session | C36 | Published price |
| Membership, standard tier | 65 | 125 | 150 | USD per month | C36, C37, C40, C41 | Published price |
| Membership, unlimited / premium tier | 225 | 300 | 319 | USD per month | C36, C40 | Published price |
| Initiation fee | 0 | 0 | 490 | USD one-off | C37 | Published price |
| Booking revenue per court per month, top-performing clubs (global) | 3,531 | 3,531 | 3,531 | EUR per court per month | C43 | Published price |
| Booking revenue per court per month, bottom-performing clubs (global) | 736 | 736 | 736 | EUR per court per month | C43 | Published price |
| Utilisation of bookable court hours | 30 | 45 | 60 | % | C44, C51 | Estimate |
| Revenue per court per year, US (vendor/consultant claims) | 80,000 | 120,000 | 250,000 | USD per court per year | C44 | Estimate |
| Court-related revenue per court per year, Bay Area model | 115,000 | 234,000 | 394,000 | USD per court per year | C36, C51 | Estimate |
| EBITDA margin, fitness clubs (HFA 2024 average) | 23.60 | 23.60 | 23.60 | % | C45 | Published price |
| EBITDA margin, single padel club (modelling range) | 5 | 18 | 30 | % | C51, C45 | Estimate |
| Break-even / payback claim | 24 | 30 | 36 | months | C44 | Estimate |
| **CUSTOMER** | | | | | | |
| Annual member retention, fitness clubs (HFA 2024) | 66.40 | 66.40 | 66.40 | % | C45 | Published price |
| Annual churn, US consumer panel (2025 / 2025 / 2024) | 7.10 | 7.10 | 10.20 | % | C46 | Published price |
| Monthly member churn (modelling range) | 2.50 | 4 | 7 | % per month | C45, C46, C51 | Estimate |
| Customer acquisition cost per member | 60 | 125 | 250 | USD per member | C51 | Estimate |
| Lifetime value per member | 1,500 | 2,625 | 4,200 | USD per member | C51 | Estimate |

## Notes by line

- **Panoramic court, EU ex-works/web price (court kit only)** - Donatif EUR 18,699; Padel1969 EUR 20,800-21,400; Origin GBP 23,999.99 (approx EUR 28k, FX approximate). No formal quotes from Mejorset/AFP/Padel Galis/Padelcreations obtained.
- **Panoramic court, China ex-factory** - Marketplace listings; quality unverified; +$17-20k versions include roof.
- **Premium-brand panoramic court (Mejorset / AFP-adidas / Padel Galis class), ex-works** - Analyst background only - RFQ required; no quote obtained this session.
- **Panoramic court installed in the US (kit + freight + install; excl. slab/building)** - Secondary guides: $50-85k panoramic; $43-96k; $39-100k; indoor $70-100k+.
- **Premium turf, installed** - Usually included in court kit price - do not double count.
- **Ocean freight, 40ft HC container EU -> US West Coast** - Not sourced; Padel1969 quotes EUR 6,500 transport per court (destination unspecified). Assume 1-2 courts per container - confirm with supplier.
- **US import duty on EU-origin court (HTS 7308.90.9590), % of FULL customs value** - Scenario: 15% if EU partner ceiling applies; 25% derivative tier; 50% if treated as 'almost entirely' steel. Annex placement unconfirmed - customs broker ruling needed.
- **US import duty on China-origin court, % of customs value** - Section 232 tier plus possible legacy Section 301 China duties; unconfirmed.
- **Duty cost per EU court at EUR 21,000 kit value (approx USD 24,000)** - Derived: 15% / 25% / 50% x approx $24k; FX approximate.
- **Reference: SF office fit-out (not sports)** - JLL (older) / C&W 2026 / T&T low-spec; T&T high-spec $532.
- **Reference: US gym / fitness TI** - National vendor guides; not California.
- **Warehouse-to-padel conversion, blended over gross building sf** - Open court floor is cheap; wet areas, MEP, ADA, sprinkler/occupancy change are expensive at Bay Area trade rates.
- **Building size for 6 courts + lounge/pro shop/lockers** - Court 20x10 m = 2,153 sf playing area; needs roughly 26-32 ft clear height.
- **HVAC / ventilation (within blended rate)** - C&W SF office mech+plumbing+fire about $53/sf as an upper reference.
- **Fire sprinkler modification (existing sprinklered warehouse)** - No sourced figure found.
- **Sports LED lighting per court (if not in court kit)** - No sourced figure found.
- **Restrooms / showers / lockers package** - Plumbing-heavy; ADA; driven by occupancy load.
- **Electrical (trade reference)** - Gym guide $10-25/sf; SF office $58/sf.
- **Construction contingency as % of hard cost** - US fit-out inflation +5.5% y/y (C20).
- **Landlord TI allowance (offset)** - Fitness leases; industrial landlords often give little.
- **TOTAL project cost, 6 indoor courts (before TI allowance)** - = (6 x installed court + sf x blended fit-out) x (1 + soft + contingency) + reserve.
- **Rent, industrial asking, NNN (Tri-Valley / East Bay-Silicon Valley / Peninsula)** - Broker market reports Q3 2026 (Q4 2025 for Tri-Valley) via project file 04_real_estate.md; add NNN opex.
- **NNN operating charges on top of base rent** - One listing shows $0.21; remainder analyst assumption in 04_real_estate.md.
- **Occupancy cost per year, 25,000 sf (rent + NNN)** - Derived: 25,000 sf x 12 x (1.19+0.21 / 1.60+0.35 / 1.96+0.45).
- **Bay Area city minimum wages 2026 (Alameda / Palo Alto / San Francisco)** - San Jose, Oakland, Sunnyvale, South SF not retrieved.
- **Front-desk / recreation worker wage, SF metro (P10 / median / P90)** - BLS OEWS May 2025 via secondary; city minimum may exceed P10.
- **Coach base pay, SF metro (P25 / median / P75)** - Head pros on lesson commission will exceed this.
- **General manager salary** - BLS GM row not retrieved; SF all-occupation mean is $48.19/hr.
- **Electricity rate, PG&E small commercial B-1 bundled (avg / avg / summer peak)** - Jan 2026; B-10 demand tariff may apply.
- **Electricity cost per year, ~25,000 sf hall** - Derived: 250k / 350k / 450k kWh.
- **Insurance (GL + property + umbrella, excl. workers' comp)** - Published small-business averages ($350-$800/yr) are not representative.
- **Card processing** - List rates from analyst background - not retrieved this session.
- **Booking / club-management software** - CourtReserve / Playbypoint; Playtomic is quote-based.
- **AI replay camera subscription (MATCHi TV)** - Or GBP 525 per camera upfront.
- **Court rental, premium metros (SF / LA / NYC / Miami)** - Bay Padel ~ $112; LA $140; NYC $160; Park Padel non-member implies ~ $200 if $50 per person.
- **Membership, standard tier** - Texas $65-80; Pura/Park $125; Padel Haus $140-150.
- **Membership, unlimited / premium tier** - Reserve Padel ~ $600 is an anecdote.
- **Initiation fee** - Padel Haus 2022.
- **Booking revenue per court per month, top-performing clubs (global)** - Playtomic bookings only, global.
- **Utilisation of bookable court hours** - Vendor claims 40-50% year 1.
- **Revenue per court per year, US (vendor/consultant claims)** - Unaudited claims.
- **Court-related revenue per court per year, Bay Area model** - Derived: 5,475 bookable hrs x utilisation 30/45/60% x blended yield $70/$95/$120 per court-hour.
- **EBITDA margin, fitness clubs (HFA 2024 average)** - Mature multi-site operators.
- **EBITDA margin, single padel club (modelling range)** - No audited padel-club margin found.
- **Break-even / payback claim** - Vendor claim.
- **Annual churn, US consumer panel (2025 / 2025 / 2024)** - Different definition from operator retention.
- **Monthly member churn (modelling range)** - 66.4% annual retention is about 3.4% per month.
- **Customer acquisition cost per member** - No HFA CAC benchmark found.
- **Lifetime value per member** - Derived: $150 monthly revenue x 70% contribution / monthly churn 7% / 4% / 2.5%.

## Worked detail

### 1. Court system: price, freight, duty

**Price evidence found (all per court, kit only):**

| Source | Price | Basis | Id |
|---|---|---|---|
| Donatif (Italy), full panoramic | €18,699 | Web-shop price | C07 |
| Padel1969 (EU), premium panoramic | €20,800 indoor / €21,400 outdoor; transport estimate €6,500 | 2024 promotional price | C06 |
| Origin Fitness (UK), 20×10 m panoramic | £23,999.99, delivery and install extra | Web-shop price | C08 |
| Chinese factories (marketplace) | $8,000–$12,000; $17,000–$20,000 with roof | Listing | C09 |
| US guides, panoramic installed | $50,000–$85,000; $43,000–$96,100; $39,076–$99,920 | Secondary guides | C01, C04, C11 |
| US guides, indoor per court | $70,000–$100,000+ | Secondary guides | C05, C10 |

The gap between a ~€21k European kit and a ~$70k installed US court is freight, duty, US installation labour, reseller margin and lighting/turf upgrades. Buying direct ex-works and hiring the manufacturer's install crew is the obvious saving, but it moves import, tariff and warranty risk onto the venture.

**Duty (issue for a licensed customs broker, not legal advice):**

1. **Classification.** CBP ruling N336509 (30 Nov 2023, court from Spain) and N249165 (2014) classify an unassembled padel court in **HTSUS 7308.90.9590** (steel structures). The steel frame gives the "essential character" even though the kit has 18 glass panels, turf and LED lights [C12, C13].
2. **IEEPA "reciprocal" tariffs are gone.** The Supreme Court struck them down on 20 Feb 2026 [C17]. The replacement Section 122 surcharge expired 24 Jul 2026 and was replaced by Section 301 tariffs (EU: 10% ceiling including MFN; China: 12.5% on top of older China duties). Section 232 goods are generally excluded from those new duties [C18, C19].
3. **Section 232 is what matters for a steel structure.** Since 6 Apr 2026 it applies to the **full customs value**, not just the steel content [C14]. Tiers: 50% for articles made entirely or almost entirely of steel; 25% for derivatives; a 15% all-in ceiling for some listed products and, from 8 Jun 2026, for eligible products from the EU, UK, Japan and others, through 31 Dec 2027 [C15, C16].
4. **Not confirmed:** which annex HTS 7308.90.95 sits in, and whether the EU 15% ceiling covers it. The latest tariff source found is from August 2026.
5. **Planning range:** 15% / 25% / 50% of customs value for an EU court. At ~€21,000 (~$24,000) that is ~$3,600 / $6,000 / $12,000 per court, or **$22k–$72k for six**. A Chinese court could carry 25–75%, which erases much of its price advantage.
6. **Questions for the broker:** Can glass, turf and lighting be invoiced and entered separately so only the steel frame bears Section 232? Does a US-fabricated frame with imported glass cost less overall? Request a binding ruling before ordering.

### 2. Fit-out: how the $40–$110/sf blended estimate was built

No sourced $/sf figure exists for a Bay Area warehouse-to-padel conversion. The estimate brackets two published references:

- **Upper reference:** San Francisco office fit-out is $228/sf (San Jose $224), the most expensive in the Americas, up 5.5% nationally year on year. Electrical alone is ~$58/sf and mechanical/plumbing/fire ~$53/sf [C20]. Turner & Townsend's basis gives $342–$532/sf [C21].
- **Lower reference:** US gym build-outs run $50–$100/sf (boutique) to $100–$150/sf (full-service with locker rooms) [C23].
- **Adjustment:** about 60–70% of a padel hall is open slab under courts needing only lighting, ventilation and paint. The remaining 30–40% (lobby, lounge, restrooms, showers, pro shop, offices) is built at something close to Bay Area gym or office rates.

Mid case arithmetic: 25,000 sf × $65 = $1.63M fit-out + 6 × $70k courts = $0.42M → hard cost $2.05M; + 15% soft costs + 15% contingency → $2.66M; + $250k pre-opening and working capital → **$2.91M**. A landlord allowance of $30/sf would offset $750k, but industrial landlords often give little.

Cost drivers to settle early (details in `04_real_estate.md`): change of occupancy from warehouse (S-1) to assembly (A-3); sprinkler coverage; occupant load and the restroom count it triggers; parking; and a conditional use permit in most cities.

### 3. Operating cost build (mid case, 25,000 sf, 6 courts)

| Line | Annual | Basis |
|---|---|---|
| Occupancy (rent $1.60 + NNN $0.35) | $585,000 | C52 + estimate |
| Staff: GM $130k; 4 FTE front desk at $22.26/hr (~$185k); 20% burden | ~$380,000 | C28, estimate |
| Coaching | Largely variable (revenue share) | Estimate |
| Electricity (350,000 kWh × $0.415) | $145,000 | C30 + estimate |
| Insurance | $35,000 | Estimate |
| Software, marketing, maintenance, other | ~$150,000 | Estimate |
| **Fixed cost before debt service** | **~$1.3M** | Estimate |

Break-even: $1.3M ÷ (6 courts × 5,475 bookable hours × $95) ≈ **42–43% utilisation**, net of card fees slightly higher. Each 5 points of utilisation is worth about $156k a year. At Peninsula rents ($723k occupancy) the break-even moves to about 46%.

### 4. US price benchmarks found

| Market | Court rental | Membership | Id |
|---|---|---|---|
| SF Bay Area — Bay Padel | ~$112 per court-hour (directory); open play $37.50 member / $52.50 non-member | $99 standard / $319 unlimited | C36 |
| SF Bay Area — Park Padel Oyster Point | $30 per person member vs $50 non-member | $125 Premier; $200 multi-club; $300 Founding unlimited | C36 |
| New York — Padel Haus | $55 per person-hour non-member (2022); $160 per court-hour (later listing) | $150/month + $490 initiation (2022); from $140 (later) | C37 |
| Miami — Reserve Padel | from $100 per hour; $60 slot (listing) | ~$600/month (2023 anecdote) | C38 |
| Miami — Ultra Padel | $25–$60 per hour (basis unclear) | not found | C39 |
| Los Angeles — The Padel Courts / Pura Padel | $140 per court-hour | $125 and $225/month; $2,700/year | C40 |
| Texas — Houston/Katy/Hill Country | $25–$60 per court-hour | $65–$80/month | C41 |
| US generally | $20–$60 per court-hour | — | C42 |

Reading: the Bay Area sits in the premium band with New York and Los Angeles, at two to four times Texas pricing. Several figures are dated or from aggregators; re-check on each club's booking page before fixing prices.

### 5. Utilisation, revenue per court and margins — what is actually published

- **Playtomic Global Padel Report 2026:** top-performing clubs take about €3,531 per court per month in bookings; bottom performers €736 — a fivefold gap inside the same markets [C43]. These are bookings through Playtomic, global, not total club revenue.
- **US revenue per court:** only vendor and consultant claims were found — $80k–$250k per court-year, 40–50% year-one utilisation, break-even in 24–36 months, and one anecdote of a club with $3.5M revenue [C44]. None is audited.
- **UK Companies House:** the operators checked file micro-entity or abridged accounts with no P&L. Rocket Padel's Ilford subsidiary shows £3.63M of liabilities against £26k of net assets — evidence of leverage, not of margin [C47].
- **Fitness clubs (HFA):** average EBITDA margin 23.6% and median revenue growth 9.9% in 2024, for established multi-site operators [C45].
- **No published North American padel occupancy or EBITDA figure was found.**

### 6. Customer acquisition, churn and LTV

- HFA 2025 benchmarking: average annual member retention **66.4%** (≈3.4% monthly churn) [C45]. HFA's consumer panel shows 7.1% churn in 2025 against 10.2% in 2024, on a different definition [C46].
- **HFA does not publish CAC or LTV** in anything found. The $60 / $125 / $250 CAC range is an analyst assumption.
- LTV is derived: $150 monthly revenue per member × 70% contribution ÷ monthly churn → $1,500 / $2,625 / $4,200. That gives an LTV:CAC of about 21:1 in the mid case, which is flattering because early members come from an existing padel community; test it against the marginal member after month six.

## Gaps to close before the model is final

1. Written quotes (ex-works, DDP Oakland, installed) from at least three court suppliers, with container counts and lead times.
2. Customs broker opinion on HTS 7308.90.9590 and the current Section 232 annex and rate.
3. A Bay Area general contractor's conceptual estimate for one real building.
4. Playtomic and Playbypoint written fee quotes, including player-side fees.
5. BLS wage rows for general managers; city minimum wages for San Jose, Oakland, Sunnyvale, South San Francisco.
6. Insurance broker indication for a 25,000 sf racquet club.
7. PG&E rate schedule (B-1 vs B-10) for the chosen building.
