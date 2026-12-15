"""Builds the Source Register and the Site Shortlist workbooks from the research JSON."""
import json, re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter as L

R = "/home/user/everything-claude-code/SR_Padel_USA/research/"
O = "/home/user/everything-claude-code/SR_Padel_USA/"
NAVY = "101030"; F = "Arial"
HDR = Font(name=F, size=10, bold=True, color="FFFFFF"); HF = PatternFill("solid", fgColor=NAVY)
B = Font(name=F, size=10); BB = Font(name=F, size=10, bold=True); BLUE = Font(name=F, size=10, color="0000FF")
T = Font(name=F, size=14, bold=True, color=NAVY); N = Font(name=F, size=9, italic=True, color="555555")
LINK = Font(name=F, size=10, color="0563C1", underline="single")
KEY = PatternFill("solid", fgColor="FFFF00")
WRAP = Alignment(wrap_text=True, vertical="top")

def header(ws, r, vals, widths=None):
    for i, v in enumerate(vals, 1):
        c = ws.cell(r, i, v); c.font = HDR; c.fill = HF; c.alignment = Alignment(wrap_text=True, vertical="center")
        if widths: ws.column_dimensions[L(i)].width = widths[i-1]
    ws.row_dimensions[r].height = 30

def text(ws, rows, width=120):
    ws.column_dimensions["A"].width = width
    for i, (t, f) in enumerate(rows, 1):
        c = ws.cell(i, 1, t); c.font = f; c.alignment = WRAP

def clean(v):
    if v is None: return ""
    if isinstance(v, (list, dict)): v = json.dumps(v, ensure_ascii=False)
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v))

# ------------------------------------------------------------ Source register
wb = Workbook(); ws = wb.active; ws.title = "README"
text(ws, [
 ("SR Padel USA: source register", T),
 ("Every figure used in the deck, model, market report and site shortlist traces to a row in the 'Sources' sheet. All rows were checked on 15 December 2026.", B),
 ("", B),
 ("Read this before relying on any row", BB),
 ("1. Access level. This research session could run web searches but could not open web pages (the network blocked direct page access). Figures were therefore taken from search-result summaries of the pages listed, not from the full pages. Treat each row as a lead to re-verify at its URL before it is quoted to a third party.", B),
 ("2. No supplier, landlord or broker quotation was obtained. Rows of type 'Estimate' are analyst estimates built from the published figures cited beside them.", B),
 ("3. Rows without a URL are analyst background or computations and are marked as such. They are not evidence.", B),
 ("4. 'Operator claim' means a company's own statement about itself, not independently verified.", B),
 ("5. Where two sources disagree, both are listed. The 'Conflicts' sheet summarises the important disagreements and how the deliverables handle them.", B),
 ("", B),
 ("Id prefixes", BB),
 ("G, U and other ids from workstream 01: global and US market.  B: Bay Area competitors and demographics.  R: real estate, zoning and site data.", B),
 ("C: costs and prices.  L: legal, tax and visas.  A: AI in club operations.  K: risk.  S: SR Padel company research.  X: material supplied by the client (screenshots) and this project's own model.", B),
])
src = wb.create_sheet("Sources")
cols = ["Id", "Workstream", "Claim or statistic", "Exact figure", "Source organisation", "Direct source URL", "Publication date",
        "Data measurement period", "Methodology", "Type", "Confidence", "Limitations", "Date checked", "How it was accessed"]
header(src, 1, cols, [8, 20, 46, 34, 26, 44, 14, 18, 40, 16, 12, 46, 12, 30])
files = [("01_sources.json", "Global and US market"), ("03_sources.json", "Bay Area competitors"), ("04_sources.json", "Real estate and zoning"),
         ("05_07_sources.json", "Costs, legal, AI, risk"), ("06_sources.json", "SR Padel company")]
rows = []
for fn, wsname in files:
    for s in json.load(open(R + fn)):
        url = clean(s.get("url"))
        has = url.lower().startswith("http")
        rows.append([clean(s.get("id")), wsname, clean(s.get("claim")), clean(s.get("figure")), clean(s.get("organization")), url,
                     clean(s.get("publication_date")), clean(s.get("data_period")), clean(s.get("methodology")), clean(s.get("type")),
                     clean(s.get("confidence")), clean(s.get("limitations")), clean(s.get("checked_on")) or "2026-12-15",
                     "Search-result summary; page not opened" if has else "No URL: analyst background or computation"])
extra = [
 ["X01", "Client-supplied", "SR Padel app listing: name, icon, rating", "4.8 from 99 ratings; developer Rami Selim; version 1.500.935", "Apple App Store (screenshot supplied by client)", "", "2026-12-15", "As displayed 15 Dec 2026", "Screenshot of the App Store listing on the client's phone", "Measured fact", "High", "Screenshot only; listing not opened by the research team", "2026-12-15", "Client screenshot (assets/sr_padel_appstore_reference.png)"],
 ["X02", "Client-supplied", "SR Padel app users", "50,000+ app users", "SR Padel Instagram (@srpadeleg), post dated 16 Dec 2023", "", "2023-12-16", "December 2023", "Company marketing post", "Operator claim", "Medium", "Self-reported; three years old; not independently verified", "2026-12-15", "Client screenshot (assets/sr_padel_instagram_reference.png)"],
 ["X03", "Client-supplied", "SR Padel courts bookable in app", "78+ courts in 17 different locations", "SR Padel Instagram (@srpadeleg), post dated 16 Dec 2023", "", "2023-12-16", "December 2023", "Company marketing post", "Operator claim", "Medium", "Conflicts with 67 courts in 19 locations self-reported in June 2026 (S-series). The app may include partner courts. Ask the founders.", "2026-12-15", "Client screenshot (assets/sr_padel_instagram_reference.png)"],
 ["X04", "Client-supplied", "SR Padel brand colours", "Navy about #000040 / #101030; aqua about #90D4E0; white", "Sampled from the two client screenshots", "", "2026-12-15", "n/a", "Pixel sampling of logo, app screens and Instagram artwork", "Estimate", "Medium", "Sampled from compressed screenshots; not official brand values", "2026-12-15", "Client screenshots"],
 ["X05", "Project model", "Illustrative financial projections", "See SR_Padel_USA_Financial_Model.xlsx", "This project", "", "2026-12-15", "60 months from opening", "Formula-driven model on stated assumptions", "Projection", "Low", "Assumption-driven; no quotes; not SR Padel results", "2026-12-15", "Built in this project"],
]
rows += extra
for i, row in enumerate(rows, 2):
    for j, v in enumerate(row, 1):
        c = src.cell(i, j, v); c.font = B; c.alignment = WRAP
    u = row[5]
    if u.lower().startswith("http") and len(u) < 250:
        src.cell(i, 6).hyperlink = u; src.cell(i, 6).font = LINK
src.freeze_panes = "D2"; src.auto_filter.ref = f"A1:{L(len(cols))}{len(rows)+1}"

cf = wb.create_sheet("Conflicts")
header(cf, 1, ["Topic", "Figure A", "Figure B", "Why they differ", "How the deliverables handle it"], [26, 40, 40, 50, 50])
conf = [
 ["Global players", "More than 40M players (FIP World Padel Report, Oct 2026)", "19.4M active players (Playtomic/PwC 2026, end-2025)", "FIP counts anyone who plays; Playtomic counts active players. Definitions not reconciled.", "Both shown with their source; neither used for sizing."],
 ["Global courts", "More than 91,200 (FIP, Oct 2026)", "58,334 at end-2025 (Playtomic/PwC)", "Different dates and counting methods.", "Both shown."],
 ["US courts", "Just over 1,000 in 31 states (USPA, Apr 2026)", "1,305 open courts, 335 clubs, 38 states (Padel Browser, 24 Oct 2026)", "Six months apart; a federation count versus a directory count. A directory listing does not prove a court is operating.", "Both shown; Padel Browser used for state and metro comparison because it is the only source with that detail."],
 ["Bay Area courts", "About 35 operating courts", "31 on a conservative count", "Four Dogpatch outdoor courts rest on a single event listing.", "Shown as 'about 31 to 35'."],
 ["Bay Padel membership prices", "$49 / $99 / $139 / $319 per month", "$139 / $159 / $199 per month", "Different dates or sites; operator pages could not be opened.", "Shown as a range; model uses $99 base."],
 ["Park Padel court price", "$100 per court-hour (Embarcadero, Aug 2025)", "About $30 member / $50 non-member per person (Oyster Point)", "Per-court versus per-person pricing at different sites.", "Model prices per person per 90-minute session."],
 ["East Bay industrial rent", "$1.60 (Kidder Mathews)", "$1.43 (Lee) / $1.26 (Savills)", "Different building samples and lease bases.", "Model tests $1.20 to $2.40 including charges."],
 ["Tri-Valley vacancy", "10.0% (Lee)", "7.3% (Cushman & Wakefield)", "Different submarket boundaries.", "Both shown."],
 ["SR Padel footprint", "78+ courts in 17 locations (Dec 2023, own post)", "67 courts in 19 locations (Jun 2026, own profile)", "Unknown. The app may count partner venues, or sites may have closed.", "Both shown with dates; listed as a question for the founders."],
 ["Minimum indoor height", "6 m (FIP minimum)", "8 m (older FIP text and LTA recommendation)", "Minimum versus recommended.", "Shortlist screens at 24 ft and prefers 28 ft."],
 ["Break-even utilisation", "About 43% at a $95 yield (cost research estimate)", "About 35% (this project's model)", "The model adds membership, academy and ancillary revenue and uses a leaner payroll.", "Model figure used, with the assumptions visible."],
]
for i, row in enumerate(conf, 2):
    for j, v in enumerate(row, 1):
        c = cf.cell(i, j, v); c.font = B; c.alignment = WRAP
for w in wb.worksheets: w.sheet_view.showGridLines = False
wb.save(O + "SR_Padel_USA_Source_Register.xlsx"); print("sources", len(rows))

# ------------------------------------------------------------ Site shortlist
wb = Workbook(); ws = wb.active; ws.title = "README"
text(ws, [
 ("SR Padel USA: Bay Area site shortlist", T),
 ("Checked 15 December 2026. Twenty property leads, a weighted submarket scoring model, zoning status by city and the technical screen for indoor padel.", B),
 ("", B),
 ("Read this first", BB),
 ("1. Every listing is a lead taken from a search-result summary. The listing pages could not be opened in this session, so no rent, size, clear height or availability has been confirmed. Call the broker before relying on any row.", B),
 ("2. No listing showed parking or zoning. Both are open questions for every property.", B),
 ("3. Zoning: only Dublin was confirmed as allowing indoor recreation in industrial zones without a full hearing. An industrial building is not automatically approved for recreation; ask the city for a written zoning verification letter on any parcel before signing a letter of intent.", B),
 ("4. Scores: change the blue weights or scores on the 'Scores' sheet and the ranking recalculates. Population density, household income and drive-time access (35% of the weight) rest on analyst judgement, not sourced measurements.", B),
 ("5. Stage 1 of the proposed entry is a hosted club at an existing venue, which needs a host, not a warehouse. This shortlist serves Stage 2 (the indoor flagship) and shows where suitable buildings exist. Host candidates still need to be identified.", B),
 ("6. Source ids (R-series) refer to SR_Padel_USA_Source_Register.xlsx.", B),
])
ls = wb.create_sheet("Listings")
lc = ["#", "Priority", "City", "Address", "Submarket", "Listing link", "Type", "Available sq ft", "Clear height (ft)", "Asking rent (as listed)", "Rent, $ / sq ft / month",
      "Est. monthly rent incl. charges", "Meets 24 ft minimum?", "Parking", "Zoning shown", "Zoning question to ask the city", "Condition / availability", "Broker contact", "Notes", "Verified?", "Checked"]
header(ls, 1, lc, [4, 9, 12, 30, 20, 40, 12, 12, 11, 30, 12, 14, 12, 12, 12, 44, 24, 24, 50, 26, 11])
put = lambda r, c, v, f=B, fmt=None: (lambda cell: (setattr(cell, "font", f), setattr(cell, "alignment", WRAP), fmt and setattr(cell, "number_format", fmt)))(ls.cell(r, c, v))
zq = {"Livermore": "Conditional use permit needed. Confirm zone and that indoor recreation is eligible; ask about parking ratio.",
      "Dublin": "Confirm zone is M-P, M-1 or M-2 and whether Zoning Clearance or Minor Use Permit applies (DMC Ch. 8.70).",
      "Fremont": "Permit type unconfirmed; one badminton permit took about a year. Ask for pre-application meeting.",
      "Newark": "Not researched. Ask planning whether indoor recreation is allowed in this zone.",
      "Hayward": "Industrial district table cell not confirmed. Ask whether administrative or conditional use permit applies.",
      "San Leandro": "Recreation may be limited to parcels in the assembly-use overlay. Ask whether this parcel is in it.",
      "Oakland": "Likely conditional use permit; confirm under Planning Code Ch. 17.73.",
      "San Jose": "Depends on General Plan designation; confirm conditional use eligibility.",
      "Concord": "Rent comparison only (existing trampoline park), not a candidate."}
prio = {"6567 Brisa St": "A", "2263-2277 National Ave": "A", "2700-2728 Prune Ave": "A", "45388 Warm Springs Blvd": "A", "835 Fremont Ave": "B",
        "6195-6201 Coliseum Way (Coliseum Way Industrial Park)": "B", "Prologis Park Livermore 3 (street address not shown in snippet)": "B", "5990-5996 Gleason Dr": "B"}
def num(x):
    try: return float(x)
    except Exception: return None
def ht(x):
    m = re.findall(r"\d+(?:\.\d+)?", str(x or "")); return float(m[0]) if m else None
listings = json.load(open(R + "04_listings.json"))
for i, l in enumerate(listings, 2):
    sf = num(l.get("available_sf")) or num(l.get("building_sf"))
    unit = clean(l.get("asking_rent_unit")); rent = num(l.get("asking_rent")); rpm = None
    if rent is not None:
        if "month total" in unit and sf: rpm = rent / sf
        elif "sf/year" in unit: rpm = rent / 12
        elif "sf/month" in unit: rpm = rent
    h = ht(l.get("clear_height_ft")); city = clean(l.get("city"))
    vals = [i-1, prio.get(l.get("address"), "C" if city != "Concord" else "Comp"), city, clean(l.get("address")), clean(l.get("submarket")), clean(l.get("url")), clean(l.get("listing_type")),
            sf, h, (f"{rent:,.2f} {unit}" if rent is not None else unit or "Not shown"), rpm, None, None,
            clean(l.get("parking")) or "Not shown", clean(l.get("zoning")) or "Not shown", zq.get(city, "Ask planning department."),
            " / ".join(x for x in [clean(l.get("condition")), clean(l.get("availability"))] if x) or "Not shown", clean(l.get("broker_contact")) or "Not shown",
            clean(l.get("notes")), "No: search summary only; confirm with broker", clean(l.get("checked_on")) or "2026-12-15"]
    for j, v in enumerate(vals, 1):
        put(i, j, v, BLUE if j in (8, 9, 11) and v is not None else B, '#,##0' if j == 8 else ('$#,##0.00' if j == 11 else None))
    put(i, 12, f'=IF(OR(K{i}="",H{i}=""),"Rent not shown",H{i}*(K{i}+Scores!$C$20))', B, '$#,##0')
    put(i, 13, f'=IF(I{i}="","Not shown",IF(I{i}>=24,"Yes","No"))')
    u = vals[5]
    if u.startswith("http") and len(u) < 250: ls.cell(i, 6).hyperlink = u; ls.cell(i, 6).font = LINK
ls.freeze_panes = "E2"; ls.auto_filter.ref = f"A1:{L(len(lc))}{len(listings)+1}"
n = len(listings) + 3
ls.cell(n, 1, "Priority: A = qualify first (size, height and rent look workable). B = second call. C = weaker fit or missing data. Comp = rent comparison only. Priorities are analyst judgement.").font = N
ls.cell(n+1, 1, "Blue cells are figures as listed. 'Est. monthly rent incl. charges' adds the property-charge assumption from Scores!C20. Clear height shows the lower figure where a range was listed.").font = N

sc = wb.create_sheet("Scores")
d = json.load(open(R + "04_site_scores.json")); crit = list(d["weights"].keys())
nice = dict(population_density="Population density", household_income="Household income", drive_time_access="Drive-time access", competitor_proximity="Distance from competitors",
            parking="Parking", rent="Rental cost", building_suitability="Building suitability", zoning_feasibility="Zoning feasibility", expansion_potential="Expansion potential")
sc.cell(1, 1, "Weighted submarket scoring model").font = T
sc.cell(2, 1, "Scores 1 (poor) to 5 (strong). Edit blue cells. Weighted score = sum of score x weight / total weight.").font = N
header(sc, 3, ["Submarket", "Weighted score", "Rank"] + [nice[c] for c in crit] + ["Main risk"], [50, 11, 7] + [12]*len(crit) + [90])
sc.cell(4, 1, "Weight").font = BB
for j, c in enumerate(crit):
    x = sc.cell(4, 4 + j, d["weights"][c]); x.font = BLUE; x.fill = KEY
first, last = L(4), L(3 + len(crit)); subs = d["submarkets"]
sc.cell(4, 2, f"=SUM({first}4:{last}4)").font = B
for i, s in enumerate(subs, 5):
    sc.cell(i, 1, s["name"]).font = B
    for j, c in enumerate(crit):
        sc.cell(i, 4 + j, s["scores"][c]).font = BLUE
    x = sc.cell(i, 2, f"=SUMPRODUCT({first}{i}:{last}{i},${first}$4:${last}$4)/SUM(${first}$4:${last}$4)"); x.font = BB; x.number_format = "0.00"
    sc.cell(i, 3, f"=RANK(B{i},$B$5:$B${4+len(subs)})").font = B
    y = sc.cell(i, 4 + len(crit), clean(s.get("risks"))); y.font = B; y.alignment = WRAP
r0 = 5 + len(subs) + 1
sc.cell(r0, 1, "Evidence behind the scores").font = BB
sc.cell(r0+1, 1, "Sourced: rent (market reports and listings), building suitability (listings found), zoning (municipal codes and precedents), competitor distance (competitor map).").font = N
sc.cell(r0+2, 1, "Analyst judgement, not measured: population density, household income band, drive-time access. Run a drive-time study before choosing a site.").font = N
sc.cell(20, 1, "Property charges assumed on top of base rent ($ / sq ft / month)").font = B
x = sc.cell(20, 3, 0.35); x.font = BLUE; x.number_format = "$0.00"
sc.cell(21, 1, "Used by the Listings sheet to estimate all-in monthly rent. Estimate range $0.21 to $0.45.").font = N
js = wb.create_sheet("Score reasons")
header(js, 1, ["Submarket", "Criterion", "Score", "Reason given by the analyst"], [48, 24, 8, 110])
k = 2
for s in subs:
    for c in crit:
        for j, v in enumerate([s["name"], nice[c], s["scores"][c], clean(s.get("justification", {}).get(c))], 1):
            x = js.cell(k, j, v); x.font = B; x.alignment = WRAP
        k += 1
zn = wb.create_sheet("Zoning")
header(zn, 1, ["City", "Indoor recreation in industrial zones", "Confidence", "Basis (source id)"], [16, 70, 14, 80])
zrows = [
 ["Dublin", "Permitted in M-P, M-1 and M-2 by ministerial Zoning Clearance if standards are met; otherwise a Minor Use Permit.", "Medium-high", "Dublin Municipal Code Ch. 8.70, Recreational Facilities (Indoor) (R18)"],
 ["Livermore", "Conditional use permit from the Planning Commission; granted routinely.", "Medium", "Dec 2024 staff report on a batting facility (R25); Pickleball Kingdom permit approved 4-0 on 16 June 2026 (R24)"],
 ["Fremont", "Use is listed; permit type not confirmed. In practice a conditional use permit, and slow.", "Low-medium", "Ch. 18.50 (R20); a badminton permit took about a year (R23, broker-reported)"],
 ["Hayward", "A 'Recreational Facility' row exists in the industrial table; the permit level for each zone was not confirmed.", "Low-medium", "Table 10-1.1603 (R21)"],
 ["San Leandro", "Restricted to industrial parcels in the assembly-use overlay, with a conditional use permit.", "Low-medium", "Ordinance 2012-004, Sec. 2.12.200 (R28)"],
 ["San Jose", "Conditional in several industrial districts depending on General Plan designation; not allowed in one.", "Low", "Table 20-110 via a mirror site (R26)"],
 ["Oakland", "Likely a conditional use permit; the code row was not confirmed.", "Low", "Planning Code Ch. 17.73 (R27)"],
 ["Pleasanton", "Not confirmed. Many business parks have their own use lists.", "Low", "Table 18.44.080, Ch. 18.124 (R19)"],
 ["", "", "", ""],
 ["Precedents", "Park Padel, 550 Eccles Ave, South San Francisco: conditional use permit, environmental-review exemption, six indoor courts under 28 ft ceilings.", "", "R22"],
 ["", "Pickleball Kingdom, Livermore: eight indoor courts in a former retail store, permit approved June 2026.", "", "R24"],
 ["", "Badminton club, Fremont industrial zone: permit granted after about a year with a traffic study.", "", "R23"],
 ["Not researched", "California Building Code change of occupancy, sprinklers, accessibility, parking ratios and padel noise limits. A California architect must review these for any building.", "", "Searches did not run"],
]
for i, row in enumerate(zrows, 2):
    for j, v in enumerate(row, 1):
        x = zn.cell(i, j, v); x.font = BB if j == 1 else B; x.alignment = WRAP
tk = wb.create_sheet("Technical screen")
header(tk, 1, ["Requirement", "Figure", "Basis"], [40, 50, 80])
trows = [
 ["Court playing area", "20 m x 10 m (about 66 ft x 33 ft)", "FIP regulations"],
 ["Minimum clear height over the court", "6 m (19.7 ft)", "FIP minimum"],
 ["Recommended clear height", "8 m (26.2 ft)", "Older FIP text and LTA guidance"],
 ["Screen used in this shortlist", "24 ft minimum; 28 ft or more preferred", "Local indoor clubs report 28-30 ft (Park Padel, Diablo Padel)"],
 ["What fails", "16-20 ft buildings fail; 22 ft is marginal and needs a survey of the lowest beam, sprinkler or duct", "Analyst reading of the standards"],
 ["Hall for six courts", "17,000 to 20,000 sq ft", "Analyst computation; needs an architect's layout"],
 ["Reception, lounge, changing rooms, store", "4,500 to 6,000 sq ft", "Analyst computation"],
 ["Total building", "22,000 to 26,000 sq ft; model uses 24,000", "Analyst computation"],
 ["Not seen", "USPA / ASBA USA Padel Court Installation Manual (paywalled)", "Buy and review before design"],
]
for i, row in enumerate(trows, 2):
    for j, v in enumerate(row, 1):
        x = tk.cell(i, j, v); x.font = B; x.alignment = WRAP
for w in wb.worksheets: w.sheet_view.showGridLines = False
wb.save(O + "SR_Padel_USA_Site_Shortlist.xlsx"); print("listings", len(listings))
