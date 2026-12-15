"""Builds SR_Padel_USA_Financial_Model.xlsx (compact, formula-driven)."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L

OUT = "/home/user/everything-claude-code/SR_Padel_USA/SR_Padel_USA_Financial_Model.xlsx"
NAVY = "101030"
F = "Arial"
BLUE = Font(name=F, size=10, color="0000FF")
BLK = Font(name=F, size=10)
BOLD = Font(name=F, size=10, bold=True)
GRN = Font(name=F, size=10, color="008000")
HDR = Font(name=F, size=10, bold=True, color="FFFFFF")
TITLE = Font(name=F, size=14, bold=True, color=NAVY)
NOTE = Font(name=F, size=9, italic=True, color="555555")
HFILL = PatternFill("solid", fgColor=NAVY)
SUB = PatternFill("solid", fgColor="E8EAF2")
KEY = PatternFill("solid", fgColor="FFFF00")
THIN = Border(top=Side(style="thin", color="999999"))
USD = '$#,##0;($#,##0);-'
USD2 = '$#,##0.00;($#,##0.00);-'
PCT = '0.0%;(0.0%);-'
NUM = '#,##0;(#,##0);-'
MULT = '0.0x'

wb = Workbook()


def hdr(ws, r, vals, c0=1):
    for i, v in enumerate(vals):
        c = ws.cell(r, c0 + i, v)
        c.font, c.fill = HDR, HFILL
        c.alignment = Alignment(horizontal="center" if i else "left", vertical="center", wrap_text=True)


def put(ws, r, c, v, font=BLK, fmt=None, fill=None):
    cell = ws.cell(r, c, v)
    cell.font = font
    if fmt:
        cell.number_format = fmt
    if fill:
        cell.fill = fill
    return cell


# ---------------------------------------------------------------- README
ws = wb.active
ws.title = "README"
ws.column_dimensions["A"].width = 118
lines = [
    ("SR Padel USA: compact financial model for a first Bay Area club", TITLE),
    ("Prepared 15 December 2026. Illustrative projections built from stated assumptions. These are not SR Padel results and not a forecast of actual performance.", NOTE),
    ("", BLK),
    ("How to use", BOLD),
    ("1. Change inputs only on the 'Assumptions' sheet (blue text). Each scenario has its own column: Conservative, Base, Upside. Yellow cells are the inputs that move the result most.", BLK),
    ("2. Every other sheet is formulas. Black = formula, green = link to another sheet, blue = hard-coded input.", BLK),
    ("3. 'Startup' builds the capital requirement. 'M_Cons', 'M_Base', 'M_Up' are 60-month operating models. 'Annual' and 'Scenarios' summarise them.", BLK),
    ("4. 'Sensitivity' tests utilisation (20% to 70%), price, rent, membership and build-cost overrun on the Base column at steady state, Year-1 prices.", BLK),
    ("5. 'Concepts' compares the six-court indoor flagship with two alternatives at steady state.", BLK),
    ("", BLK),
    ("How revenue avoids double counting", BOLD),
    ("Booked court-hours are split once: programme hours (academy, clinics) and rental hours. Rental hours are split into member hours and non-member hours.", BLK),
    ("Member hours are derived from the member count (members x plays per month x session length / players per court), capped at a share of rental hours.", BLK),
    ("Members pay a monthly fee plus a discounted court fee; the fee does not include free play. So a court-hour is never sold twice.", BLK),
    ("", BLK),
    ("Definitions", BOLD),
    ("EBITDA = revenue less direct costs and operating expenses, before depreciation, interest and tax.", BLK),
    ("Net profit = EBITDA less depreciation, interest and a simplified income tax (no loss carry-forward, so tax is slightly overstated in early years).", BLK),
    ("Unlevered free cash flow = EBITDA less tax less maintenance capital spend. Levered free cash flow also deducts debt service.", BLK),
    ("Payback = first month in which cumulative unlevered free cash flow covers total capital.", BLK),
    ("", BLK),
    ("Evidence quality", BOLD),
    ("No supplier quotation was obtained. Cost inputs come from published price lists, market reports and analyst estimates gathered from search-result summaries on 15 December 2026;", BLK),
    ("source ids in the Assumptions notes refer to SR_Padel_USA_Source_Register.xlsx. Replace them with written quotes before any capital decision.", BLK),
    ("Debt: since 1 March 2026 SBA 7(a)/504 borrowers must be 100% US-citizen owned (source L-series), so the debt share assumes a conventional or private lender and may not be available to a start-up.", BLK),
]
for i, (t, f) in enumerate(lines, 1):
    c = ws.cell(i, 1, t)
    c.font = f
    c.alignment = Alignment(wrap_text=True, vertical="top")

# ---------------------------------------------------------------- Assumptions
A = wb.create_sheet("Assumptions")
A.column_dimensions["A"].width = 46
A.column_dimensions["B"].width = 16
for col in "CDE":
    A.column_dimensions[col].width = 15
A.column_dimensions["F"].width = 90
put(A, 1, 1, "Assumptions (edit blue cells only)", TITLE)
put(A, 2, 1, "Yellow = inputs with the largest effect on the result. All money in US dollars.", NOTE)
hdr(A, 3, ["Input", "Unit", "Conservative", "Base", "Upside", "Basis and source id (see Source Register)"])
ROW = {}
r = 4


def section(name):
    global r
    for c in range(1, 7):
        A.cell(r, c).fill = SUB
    put(A, r, 1, name, BOLD, fill=SUB)
    r += 1


def inp(key, label, unit, vals, fmt, note, key_input=False):
    global r
    ROW[key] = r
    put(A, r, 1, label)
    put(A, r, 2, unit, NOTE)
    for i, v in enumerate(vals):
        put(A, r, 3 + i, v, BLUE, fmt, KEY if key_input else None)
    put(A, r, 6, note, NOTE)
    r += 1


section("Facility")
inp("courts", "Indoor courts", "courts", [6, 6, 6], NUM, "Concept under test. See 'Concepts' for alternatives.")
inp("sf", "Building area", "sq ft", [24000, 24000, 24000], NUM, "Analyst computation: 22,000-26,000 sq ft for 6 courts plus amenities (R-series). Needs architect validation.")
inp("hours", "Open hours per day", "hours", [15, 15, 15], NUM, "Assumption: 7am to 10pm.")
inp("days", "Days per month", "days", [30.4, 30.4, 30.4], '0.0', "365 / 12.")
section("Demand")
inp("util", "Steady-state utilisation of court-hours", "%", [0.28, 0.40, 0.52], PCT, "Estimate. Benchmark range 30% / 45% / 60% is an analyst estimate (C44, C51); no audited US figure found.", True)
inp("util0", "Utilisation in opening month", "%", [0.10, 0.15, 0.20], PCT, "Assumption.")
inp("ramp", "Months to reach steady state", "months", [24, 18, 12], NUM, "Assumption. Conservative column doubles as the slow-acquisition case.", True)
inp("prog_share", "Share of booked hours used by academy and clinics", "%", [0.15, 0.18, 0.20], PCT, "Assumption.")
section("Pricing (Year 1)")
inp("p_non", "Court fee, non-member", "$ / player / session", [32, 36, 42], USD, "Bay Area observed: about $50 non-member, $30 member per person (C36, B-series; sources conflict). Set below San Francisco for an East Bay site.", True)
inp("p_mem", "Court fee, member", "$ / player / session", [24, 26, 30], USD, "As above.")
inp("players", "Players per court", "players", [4, 4, 4], NUM, "Doubles play.")
inp("len", "Session length", "hours", [1.5, 1.5, 1.5], '0.0', "Standard 90-minute booking.")
inp("members", "Members at steady state", "members", [180, 300, 450], NUM, "Assumption. No Bay Area member counts are published.", True)
inp("fee", "Membership fee", "$ / month", [89, 99, 119], USD, "Bay Area standard tiers reported at $65-$150 (C36, C37, C40, C41).")
inp("plays", "Sessions per member per month", "sessions", [4, 4, 4], '0.0', "Assumption: about once a week.")
inp("mem_cap", "Maximum share of rental hours taken by members", "%", [0.85, 0.85, 0.85], PCT, "Cap that keeps member hours within rental hours.")
inp("prog_rate", "Academy and clinic revenue per court-hour", "$ / court-hour", [130, 150, 170], USD, "Assumption: 4-5 players at $30-$40 per hour. Bay Area clinics reported at $35-$60 per person (B-series).")
inp("spend", "Cafe and retail spend per player visit", "$ / visit", [3, 4, 5.5], USD2, "Assumption.")
inp("events", "Events and sponsorship at steady state", "$ / month", [3000, 6000, 12000], USD, "Assumption.")
inp("p_growth", "Annual price growth", "%", [0.02, 0.03, 0.03], PCT, "Assumption.")
section("Direct costs")
inp("coach_pct", "Coach payout as share of academy revenue", "%", [0.50, 0.45, 0.45], PCT, "Assumption.")
inp("anc_cogs", "Cost of cafe and retail goods", "% of sales", [0.60, 0.60, 0.60], PCT, "Assumption.")
inp("card", "Card processing", "% of revenue", [0.029, 0.029, 0.029], PCT, "Published rates 2.7%-3.5% (C49).")
section("Operating costs (Year 1)")
inp("rent", "Base rent", "$ / sq ft / month", [1.45, 1.25, 1.10], USD2, "Asking rents Q3 2026: East Bay $1.26-$1.60, Tri-Valley $1.19 (Q4 2025), Livermore lead about $1.05 (C52, R-series).", True)
inp("nnn", "Property charges on top of rent", "$ / sq ft / month", [0.40, 0.35, 0.30], USD2, "Estimate $0.21-$0.45 (C52, C51).")
inp("gm", "General manager salary", "$ / year", [130000, 120000, 120000], USD, "Estimate $95k-$175k (C51, C27).")
inp("ops", "Operations and community lead salary", "$ / year", [75000, 70000, 70000], USD, "Assumption.")
inp("fd_hours", "Front-desk staff hours per week", "hours", [130, 105, 105], NUM, "Base assumes one person on shift for all 105 open hours, with booking and enquiries automated.")
inp("fd_wage", "Front-desk wage", "$ / hour", [24, 23, 23], USD2, "Recreation worker median $22.26 in the SF metro (C28, BLS via secondary site).")
inp("coach_base", "Head coach base salary", "$ / year", [75000, 70000, 70000], USD, "Coach median $54,770, 75th percentile $73,270 (C29).")
inp("burden", "Employer payroll taxes, insurance and benefits", "% of wages", [0.22, 0.20, 0.20], PCT, "Estimate 12%-30% (C50, C51).")
inp("utilities", "Electricity and other utilities", "$ / year", [150000, 125000, 110000], USD, "Estimate $104k-$215k for about 25,000 sq ft at PG&E $0.415/kWh (C30, C51).")
inp("insurance", "Insurance", "$ / year", [45000, 35000, 30000], USD, "Estimate $20k-$60k (C34, C35, C51).")
inp("mkt_fix", "Marketing, fixed", "$ / year", [72000, 60000, 60000], USD, "Assumption.")
inp("mkt_pct", "Marketing, variable", "% of revenue", [0.03, 0.03, 0.03], PCT, "Assumption.")
inp("software", "Booking software, cameras and tools", "$ / year", [15000, 12000, 12000], USD, "Booking software $199-$599/month; replay cameras about GBP 25 per court per month (C31-C33, C48).")
inp("maint", "Maintenance and turf reserve", "$ / year", [36000, 30000, 30000], USD, "Turf about $10k-$14k per court (C05); assumed replaced every 4-5 years.")
inp("cleaning", "Cleaning", "$ / year", [48000, 40000, 40000], USD, "Assumption.")
inp("ga", "Accounting, legal and general", "$ / year", [48000, 40000, 40000], USD, "Assumption.")
inp("c_infl", "Annual cost inflation, including rent steps", "%", [0.035, 0.03, 0.03], PCT, "Assumption.")
section("Build and opening costs")
inp("court_cost", "Court, delivered and installed", "$ / court", [85000, 70000, 55000], USD, "Estimate $50k-$100k from secondary guides; no supplier quote obtained (C01, C04, C05, C11).", True)
inp("duty", "Import duty", "$ / court", [12000, 6000, 3600], USD, "Estimate: 15%-50% of customs value on an EU court, HTS 7308.90.9590, Section 232 (C12-C19). Rate to be confirmed by a customs broker.")
inp("conv", "Warehouse conversion, all trades", "$ / sq ft", [90, 65, 45], USD, "Estimate $40 / $65 / $110 blended; national vendor sources, not Bay Area quotes (C20, C23, C51).", True)
inp("ffe", "Furniture, equipment and technology", "$", [150000, 120000, 100000], USD, "Assumption.")
inp("soft", "Design, permits and legal", "% of hard cost", [0.18, 0.15, 0.12], PCT, "Estimate 10%-20% (C51).")
inp("cont", "Contingency", "% of hard cost", [0.20, 0.15, 0.10], PCT, "Estimate 10%-20% (C51).")
inp("preopen", "Pre-opening payroll and launch marketing", "$", [180000, 150000, 120000], USD, "Assumption.")
inp("wc", "Opening cash reserve", "$", [900000, 650000, 200000], USD, "Sized to cover the Base cash trough during ramp-up. The benchmark estimate of $150k-$400k (C51) is not enough in this model.", True)
inp("deposit", "Lease deposit", "months of rent", [3, 3, 2], NUM, "Assumption.")
inp("ti", "Landlord contribution to fit-out", "$ / sq ft", [0, 10, 25], USD, "Published range $10-$60 (C22, C23). Not confirmed for any shortlisted building.")
section("Financing, tax and returns")
inp("debt", "Debt as share of capital before fees", "%", [0.0, 0.25, 0.25], PCT, "Assumption. SBA loans are closed to any foreign-owned borrower since 1 March 2026; conventional debt for a start-up is uncertain.")
inp("rate", "Interest rate", "%", [0.11, 0.10, 0.095], PCT, "Assumption.")
inp("term", "Loan term", "years", [10, 10, 10], NUM, "Assumption.")
inp("fin_fee", "Financing fees", "% of debt", [0.03, 0.03, 0.03], PCT, "Assumption.")
inp("tax", "Income tax rate", "%", [0.28, 0.28, 0.28], PCT, "Federal 21% plus California 8.84%, net of deduction. Simplified.")
inp("life", "Depreciation life", "years", [10, 10, 10], NUM, "Simplified straight line.")
inp("mcapex", "Maintenance capital spend", "$ / year", [20000, 20000, 20000], USD, "Assumption.")
inp("exit", "Exit multiple of Year-5 EBITDA (illustrative)", "x", [4.0, 5.0, 6.0], MULT, "Assumption for the return calculation only; no padel-club transaction multiple was found.")
A.freeze_panes = "C4"

SCEN = [("Conservative", "C", "M_Cons"), ("Base", "D", "M_Base"), ("Upside", "E", "M_Up")]


def a(key, col):
    return f"Assumptions!${col}${ROW[key]}"


# ---------------------------------------------------------------- Startup
S = wb.create_sheet("Startup")
S.column_dimensions["A"].width = 46
for col in "BCD":
    S.column_dimensions[col].width = 16
S.column_dimensions["E"].width = 70
put(S, 1, 1, "Capital required to open", TITLE)
put(S, 2, 1, "All lines are formulas on the Assumptions sheet. Estimates, not quotations.", NOTE)
hdr(S, 3, ["Line", "Conservative", "Base", "Upside", "How it is calculated"])
SR = {}
srow = 4
lines = [
    ("courts", "Courts, delivered and installed", lambda c: f"={a('courts',c)}*{a('court_cost',c)}", "Courts x cost per court"),
    ("duty", "Import duty", lambda c: f"={a('courts',c)}*{a('duty',c)}", "Courts x duty per court"),
    ("conv", "Warehouse conversion", lambda c: f"={a('sf',c)}*{a('conv',c)}", "Area x conversion cost per sq ft"),
    ("ffe", "Furniture, equipment and technology", lambda c: f"={a('ffe',c)}", "Input"),
    ("hard", "Hard cost", None, "Sum of the four lines above"),
    ("soft", "Design, permits and legal", None, "Hard cost x %"),
    ("cont", "Contingency", None, "Hard cost x %"),
    ("ti", "Less landlord contribution", lambda c: f"=-{a('sf',c)}*{a('ti',c)}", "Area x contribution per sq ft"),
    ("build", "Net build cost (depreciable)", None, "Hard + soft + contingency - landlord contribution"),
    ("preopen", "Pre-opening payroll and launch marketing", lambda c: f"={a('preopen',c)}", "Input"),
    ("deposit", "Lease deposit", lambda c: f"={a('deposit',c)}*{a('sf',c)}*({a('rent',c)}+{a('nnn',c)})", "Months x monthly rent and charges"),
    ("wc", "Opening cash reserve", lambda c: f"={a('wc',c)}", "Input"),
    ("sub", "Capital before financing fees", None, "Net build + pre-opening + deposit + reserve"),
    ("debtamt", "Debt", None, "Share x capital before fees"),
    ("fees", "Financing fees", None, "Debt x fee %"),
    ("total", "Total capital required", None, "Capital before fees + fees"),
    ("equity", "Equity required", None, "Total capital - debt"),
    ("percourt", "Total capital per court", None, "Total / courts"),
]
for key, label, fn, how in lines:
    SR[key] = srow
    bold = key in ("hard", "build", "sub", "total", "equity")
    put(S, srow, 1, label, BOLD if bold else BLK)
    put(S, srow, 5, how, NOTE)
    srow += 1
for i, (_, acol, _) in enumerate(SCEN):
    col = L(2 + i)
    g = lambda k: f"{col}{SR[k]}"
    formulas = {
        "hard": f"=SUM({g('courts')}:{g('ffe')})",
        "soft": f"={g('hard')}*{a('soft',acol)}",
        "cont": f"={g('hard')}*{a('cont',acol)}",
        "build": f"={g('hard')}+{g('soft')}+{g('cont')}+{g('ti')}",
        "sub": f"={g('build')}+{g('preopen')}+{g('deposit')}+{g('wc')}",
        "debtamt": f"={g('sub')}*{a('debt',acol)}",
        "fees": f"={g('debtamt')}*{a('fin_fee',acol)}",
        "total": f"={g('sub')}+{g('fees')}",
        "equity": f"={g('total')}-{g('debtamt')}",
        "percourt": f"={g('total')}/{a('courts',acol)}",
    }
    for key, label, fn, how in lines:
        f = fn(acol) if fn else formulas[key]
        bold = key in ("hard", "build", "sub", "total", "equity")
        c = put(S, SR[key], 2 + i, f, BOLD if bold else (GRN if fn else BLK), USD)
        if bold:
            c.border = THIN


def st(key, i):
    return f"Startup!${L(2+i)}${SR[key]}"


# ---------------------------------------------------------------- Monthly sheets
NM = 60
C0 = 3
MR = dict(month=4, year=5, pidx=6, cidx=7, util=8, avail=9, booked=10, prog=11, rental=12, members=13,
          memh=14, nonh=15, visits=16,
          r_mem=18, r_non=19, r_fee=20, r_prog=21, r_anc=22, r_ev=23, rev=24,
          d_coach=26, d_anc=27, d_card=28, direct=29, gp=30,
          o_rent=32, o_pay=33, o_util=34, o_ins=35, o_mkt=36, o_soft=37, o_maint=38, o_clean=39, o_ga=40, opex=41,
          ebitda=42, margin=43, dep=45, interest=46, pretax=47, taxr=48, net=49,
          f_tax=52, f_capex=53, ufcf=54, ds=55, lfcf=56, cum=57, cash=58, d_open=60, d_prin=61, d_close=62, neg=63)
LAB = dict(month="Month", year="Year", pidx="Price index", cidx="Cost index", util="Utilisation", avail="Available court-hours",
           booked="Booked court-hours", prog="Academy and clinic court-hours", rental="Rental court-hours", members="Members",
           memh="Member court-hours", nonh="Non-member court-hours", visits="Player visits",
           r_mem="Court fees, members", r_non="Court fees, non-members", r_fee="Membership fees", r_prog="Academy and clinics",
           r_anc="Cafe and retail", r_ev="Events and sponsorship", rev="Total revenue",
           d_coach="Coach payouts", d_anc="Cost of cafe and retail goods", d_card="Card processing", direct="Total direct costs", gp="Gross profit",
           o_rent="Rent and property charges", o_pay="Payroll", o_util="Utilities", o_ins="Insurance", o_mkt="Marketing",
           o_soft="Software and tools", o_maint="Maintenance and turf reserve", o_clean="Cleaning", o_ga="Accounting, legal and general",
           opex="Total operating expenses", ebitda="EBITDA", margin="EBITDA margin", dep="Depreciation", interest="Interest",
           pretax="Profit before tax", taxr="Income tax (simplified)", net="Net profit",
           f_tax="Less income tax", f_capex="Less maintenance capital spend", ufcf="Unlevered free cash flow", ds="Less debt service",
           lfcf="Levered free cash flow", cum="Cumulative unlevered free cash flow", cash="Cash balance (opening reserve + levered cash flow)",
           neg="Helper: month number if cash is negative, else 999", d_open="Debt, opening balance", d_prin="Principal repaid", d_close="Debt, closing balance")
HEAD = {17: "REVENUE", 25: "DIRECT COSTS", 31: "OPERATING EXPENSES", 44: "BELOW EBITDA", 50: "CASH FLOW", 59: "DEBT"}
BOLDROWS = {"rev", "direct", "gp", "opex", "ebitda", "net", "ufcf", "lfcf", "cash"}
FIRST, LAST = L(C0), L(C0 + NM - 1)

for si, (sname, acol, shname) in enumerate(SCEN):
    M = wb.create_sheet(shname)
    M.column_dimensions["A"].width = 46
    M.column_dimensions["B"].width = 4
    for j in range(NM):
        M.column_dimensions[L(C0 + j)].width = 11.5
    put(M, 1, 1, f"Monthly operating model: {sname} scenario", TITLE)
    put(M, 2, 1, "60 months from opening. Illustrative projection from the Assumptions sheet; not actual results.", NOTE)
    hdr(M, 3, ["Line", ""] + [f"M{j+1}" for j in range(NM)])
    for rr, t in HEAD.items():
        for c in range(1, C0 + NM):
            M.cell(rr, c).fill = SUB
        put(M, rr, 1, t, BOLD, fill=SUB)
    for k, rr in MR.items():
        put(M, rr, 1, LAB[k], BOLD if k in BOLDROWS else BLK)
    put(M, 51, 1, "EBITDA")
    x = lambda k: a(k, acol)
    for j in range(NM):
        col = L(C0 + j)
        prev = L(C0 + j - 1)
        c = lambda k: f"{col}{MR[k]}"
        fm = {
            "month": j + 1,
            "year": f"=INT(({c('month')}-1)/12)+1",
            "pidx": f"=(1+{x('p_growth')})^({c('year')}-1)",
            "cidx": f"=(1+{x('c_infl')})^({c('year')}-1)",
            "util": f"=MIN({x('util')},{x('util0')}+({x('util')}-{x('util0')})*({c('month')}-1)/MAX(1,{x('ramp')}-1))",
            "avail": f"={x('courts')}*{x('hours')}*{x('days')}",
            "booked": f"={c('avail')}*{c('util')}",
            "prog": f"={c('booked')}*{x('prog_share')}",
            "rental": f"={c('booked')}-{c('prog')}",
            "members": f"={x('members')}*{c('util')}/{x('util')}",
            "memh": f"=MIN({c('rental')}*{x('mem_cap')},{c('members')}*{x('plays')}*{x('len')}/{x('players')})",
            "nonh": f"={c('rental')}-{c('memh')}",
            "visits": f"={c('booked')}*{x('players')}/{x('len')}",
            "r_mem": f"={c('memh')}*{x('players')}/{x('len')}*{x('p_mem')}*{c('pidx')}",
            "r_non": f"={c('nonh')}*{x('players')}/{x('len')}*{x('p_non')}*{c('pidx')}",
            "r_fee": f"={c('members')}*{x('fee')}*{c('pidx')}",
            "r_prog": f"={c('prog')}*{x('prog_rate')}*{c('pidx')}",
            "r_anc": f"={c('visits')}*{x('spend')}*{c('pidx')}",
            "r_ev": f"={x('events')}*{c('util')}/{x('util')}*{c('pidx')}",
            "rev": f"=SUM({col}{MR['r_mem']}:{col}{MR['r_ev']})",
            "d_coach": f"={c('r_prog')}*{x('coach_pct')}",
            "d_anc": f"={c('r_anc')}*{x('anc_cogs')}",
            "d_card": f"={c('rev')}*{x('card')}",
            "direct": f"=SUM({col}{MR['d_coach']}:{col}{MR['d_card']})",
            "gp": f"={c('rev')}-{c('direct')}",
            "o_rent": f"={x('sf')}*({x('rent')}+{x('nnn')})*{c('cidx')}",
            "o_pay": f"=({x('gm')}+{x('ops')}+{x('fd_hours')}*52*{x('fd_wage')}+{x('coach_base')})/12*(1+{x('burden')})*{c('cidx')}",
            "o_util": f"={x('utilities')}/12*{c('cidx')}",
            "o_ins": f"={x('insurance')}/12*{c('cidx')}",
            "o_mkt": f"={x('mkt_fix')}/12*{c('cidx')}+{c('rev')}*{x('mkt_pct')}",
            "o_soft": f"={x('software')}/12*{c('cidx')}",
            "o_maint": f"={x('maint')}/12*{c('cidx')}",
            "o_clean": f"={x('cleaning')}/12*{c('cidx')}",
            "o_ga": f"={x('ga')}/12*{c('cidx')}",
            "opex": f"=SUM({col}{MR['o_rent']}:{col}{MR['o_ga']})",
            "ebitda": f"={c('gp')}-{c('opex')}",
            "margin": f"=IF({c('rev')}=0,0,{c('ebitda')}/{c('rev')})",
            "dep": f"={st('build',si)}/{x('life')}/12",
            "interest": f"={c('d_open')}*{x('rate')}/12",
            "pretax": f"={c('ebitda')}-{c('dep')}-{c('interest')}",
            "taxr": f"=MAX(0,{c('pretax')})*{x('tax')}",
            "net": f"={c('pretax')}-{c('taxr')}",
            "f_tax": f"=-{c('taxr')}",
            "f_capex": f"=-{x('mcapex')}/12",
            "ufcf": f"={col}51+{c('f_tax')}+{c('f_capex')}",
            "ds": f"=IF(AND({st('debtamt',si)}>0,{c('month')}<={x('term')}*12),PMT({x('rate')}/12,{x('term')}*12,{st('debtamt',si)}),0)",
            "lfcf": f"={c('ufcf')}+{c('ds')}",
            "cum": f"={c('ufcf')}" if j == 0 else f"={prev}{MR['cum']}+{c('ufcf')}",
            "cash": f"={st('wc',si)}+{c('lfcf')}" if j == 0 else f"={prev}{MR['cash']}+{c('lfcf')}",
            "d_open": f"={st('debtamt',si)}" if j == 0 else f"={prev}{MR['d_close']}",
            "d_prin": f"=-{c('ds')}-{c('interest')}",
            "d_close": f"={c('d_open')}-{c('d_prin')}",
            "neg": f"=IF({c('cash')}<0,{c('month')},999)",
        }
        put(M, 51, C0 + j, f"={c('ebitda')}", BLK, USD)
        for k, f in fm.items():
            if k in ("util", "margin"):
                fmt = PCT
            elif k in ("pidx", "cidx"):
                fmt = '0.000'
            elif k in ("month", "year", "neg"):
                fmt = '0'
            elif k in ("avail", "booked", "prog", "rental", "members", "memh", "nonh", "visits"):
                fmt = NUM
            else:
                fmt = USD
            cell = put(M, MR[k], C0 + j, f, BOLD if k in BOLDROWS else BLK, fmt)
            if k in ("rev", "gp", "ebitda", "net", "ufcf"):
                cell.border = THIN
    M.freeze_panes = "C4"


def mrow(sh, key):
    return f"{sh}!${FIRST}${MR[key]}:${LAST}${MR[key]}"


# ---------------------------------------------------------------- Annual
AN = wb.create_sheet("Annual")
AN.column_dimensions["A"].width = 44
for col in "BCDEF":
    AN.column_dimensions[col].width = 15
put(AN, 1, 1, "Five-year summary by scenario", TITLE)
put(AN, 2, 1, "Sums of the monthly sheets. EBITDA, net profit and free cash flow are shown separately because they are not the same thing.", NOTE)
AROW = {}
arow = 4
ann_lines = [("rev", "Revenue", USD), ("direct", "Direct costs", USD), ("opex", "Operating expenses", USD), ("ebitda", "EBITDA", USD),
             ("margin", "EBITDA margin", PCT), ("dep", "Depreciation", USD), ("interest", "Interest", USD), ("taxr", "Income tax", USD),
             ("net", "Net profit", USD), ("ufcf", "Unlevered free cash flow", USD), ("lfcf", "Levered free cash flow", USD),
             ("cash", "Cash balance at year end", USD)]
for si, (sname, acol, sh) in enumerate(SCEN):
    hdr(AN, arow, [f"{sname} scenario", "Year 1", "Year 2", "Year 3", "Year 4", "Year 5"])
    arow += 1
    for key, label, fmt in ann_lines:
        AROW[(sh, key)] = arow
        put(AN, arow, 1, label, BOLD if key in ("rev", "ebitda", "net", "ufcf") else BLK)
        for y in range(1, 6):
            col = L(1 + y)
            if key == "margin":
                f = f"=IF({col}{AROW[(sh,'rev')]}=0,0,{col}{AROW[(sh,'ebitda')]}/{col}{AROW[(sh,'rev')]})"
            elif key == "cash":
                f = f"={sh}!{L(C0 + y*12 - 1)}{MR['cash']}"
            else:
                f = f"=SUMIF({mrow(sh,'year')},{y},{mrow(sh,key)})"
            put(AN, arow, 1 + y, f, BOLD if key in ("rev", "ebitda", "net", "ufcf") else (GRN if key != "margin" else BLK), fmt)
        arow += 1
    arow += 1

# ---------------------------------------------------------------- Scenarios
SC = wb.create_sheet("Scenarios")
SC.column_dimensions["A"].width = 52
for col in "BCD":
    SC.column_dimensions[col].width = 18
SC.column_dimensions["E"].width = 64
put(SC, 1, 1, "Scenario comparison and investment returns", TITLE)
put(SC, 2, 1, "Illustrative. Returns are before any brand fee, management fee or profit split between partners.", NOTE)
hdr(SC, 3, ["Metric", "Conservative", "Base", "Upside", "Note"])
SCR = {}
scl = [
    ("cap", "Total capital required", USD, lambda i, ac, sh: f"={st('total',i)}", ""),
    ("eq", "Equity required", USD, lambda i, ac, sh: f"={st('equity',i)}", "Total capital less debt"),
    ("util", "Steady-state utilisation", PCT, lambda i, ac, sh: f"={a('util',ac)}", "Input"),
    ("rev1", "Revenue, Year 1", USD, lambda i, ac, sh: f"=Annual!B{AROW[(sh,'rev')]}", ""),
    ("rev3", "Revenue, Year 3", USD, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'rev')]}", ""),
    ("rev5", "Revenue, Year 5", USD, lambda i, ac, sh: f"=Annual!F{AROW[(sh,'rev')]}", ""),
    ("rpc", "Revenue per court, Year 3", USD, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'rev')]}/{a('courts',ac)}", "Vendor claims for US clubs run $80k-$250k; no audited figure found"),
    ("e1", "EBITDA, Year 1", USD, lambda i, ac, sh: f"=Annual!B{AROW[(sh,'ebitda')]}", ""),
    ("e3", "EBITDA, Year 3", USD, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'ebitda')]}", ""),
    ("m3", "EBITDA margin, Year 3", PCT, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'margin')]}", "Fitness-club average 23.6% (HFA 2024)"),
    ("n3", "Net profit, Year 3", USD, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'net')]}", "After depreciation, interest and tax"),
    ("f3", "Unlevered free cash flow, Year 3", USD, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'ufcf')]}", ""),
    ("cum5", "Cumulative unlevered free cash flow, 5 years", USD, lambda i, ac, sh: f"=SUM(Annual!B{AROW[(sh,'ufcf')]}:F{AROW[(sh,'ufcf')]})", ""),
    ("mincash", "Lowest cash balance in 60 months", USD, lambda i, ac, sh: f"=MIN({mrow(sh,'cash')})", "Negative means the opening reserve is not enough"),
    ("runway", "Months of cash before the reserve runs out", '0', lambda i, ac, sh: f"=IF(MIN({mrow(sh,'cash')})>=0,\"Does not run out\",MIN({mrow(sh,'neg')})-1)", "Months until the cash balance first turns negative"),
    ("be", "First month with positive EBITDA", '0', lambda i, ac, sh: f"=IF(COUNTIF({mrow(sh,'ebitda')},\"<=0\")=60,\"Not within 60 months\",COUNTIF({mrow(sh,'ebitda')},\"<=0\")+1)", "Counts months with EBITDA at or below zero"),
    ("payback", "Payback month (unlevered, on total capital)", '0', lambda i, ac, sh: f"=IF(MAX({mrow(sh,'cum')})>={st('total',i)},COUNTIF({mrow(sh,'cum')},\"<\"&{st('total',i)})+1,\"Not within 60 months\")", ""),
    ("roic", "Year-3 EBITDA as % of total capital", PCT, lambda i, ac, sh: f"=Annual!D{AROW[(sh,'ebitda')]}/{st('total',i)}", "Pre-tax cash yield on capital"),
    ("irr", "5-year return incl. illustrative exit value (IRR)", PCT, lambda i, ac, sh: f"=IFERROR(IRR(B{30+i}:G{30+i}),\"n/m\")", "Year-5 EBITDA x exit multiple; multiple is an assumption"),
]
for n, (key, label, fmt, fn, note) in enumerate(scl):
    rr = 4 + n
    SCR[key] = rr
    put(SC, rr, 1, label, BOLD if key in ("cap", "e3", "payback", "roic") else BLK)
    for i, (sname, ac, sh) in enumerate(SCEN):
        put(SC, rr, 2 + i, fn(i, ac, sh), GRN, fmt).alignment = Alignment(horizontal="right")
    put(SC, rr, 5, note, NOTE)

hdr(SC, 28, ["Cash flows used for the return calculation", "Year 0", "Year 1", "Year 2", "Year 3", "Year 4", "Year 5"])
for col in "EFG":
    SC.column_dimensions[col].width = 18 if col != "E" else 64
put(SC, 29, 1, "Year 0 = total capital; Years 1-5 = unlevered free cash flow; Year 5 adds exit value.", NOTE)
for i, (sname, ac, sh) in enumerate(SCEN):
    rr = 30 + i
    put(SC, rr, 1, sname)
    put(SC, rr, 2, f"=-{st('total',i)}", GRN, USD)
    for y in range(1, 6):
        f = f"=Annual!{L(1+y)}{AROW[(sh,'ufcf')]}" + (f"+{a('exit',ac)}*Annual!{L(1+y)}{AROW[(sh,'ebitda')]}" if y == 5 else "")
        put(SC, rr, 2 + y, f, GRN, USD)

# ---------------------------------------------------------------- Sensitivity
SE = wb.create_sheet("Sensitivity")
SE.column_dimensions["A"].width = 44
for j in range(2, 10):
    SE.column_dimensions[L(j)].width = 14
put(SE, 1, 1, "Sensitivity analysis: Base column, steady state, Year-1 prices and costs", TITLE)
put(SE, 2, 1, "Annual EBITDA once the club is fully ramped. 70% utilisation is shown for completeness; nothing in the research supports assuming it.", NOTE)
D = lambda k: a(k, "D")


def ss(u, pm="1", rent=None, members=None, part="ebitda"):
    """Annual steady-state value as one Excel expression (Base assumptions)."""
    booked = f"({D('courts')}*{D('hours')}*{D('days')}*{u})"
    prog = f"({booked}*{D('prog_share')})"
    rental = f"({booked}-{prog})"
    mem = members or f"({D('members')}*{u}/{D('util')})"
    memh = f"MIN({rental}*{D('mem_cap')},{mem}*{D('plays')}*{D('len')}/{D('players')})"
    pp = f"{D('players')}/{D('len')}"
    r_court = f"(({memh})*{pp}*{D('p_mem')}+({rental}-{memh})*{pp}*{D('p_non')})*{pm}"
    r_fee = f"{mem}*{D('fee')}*{pm}"
    r_prog = f"{prog}*{D('prog_rate')}*{pm}"
    r_anc = f"{booked}*{pp}*{D('spend')}"
    r_ev = f"{D('events')}*{u}/{D('util')}"
    rev = f"({r_court}+{r_fee}+{r_prog}+{r_anc}+{r_ev})"
    if part == "rev":
        return f"=12*{rev}"
    rent_x = rent or f"({D('rent')}+{D('nnn')})"
    fixed = (f"({D('sf')}*{rent_x}+({D('gm')}+{D('ops')}+{D('fd_hours')}*52*{D('fd_wage')}+{D('coach_base')})/12*(1+{D('burden')})"
             f"+({D('utilities')}+{D('insurance')}+{D('mkt_fix')}+{D('software')}+{D('maint')}+{D('cleaning')}+{D('ga')})/12)")
    var = f"({r_prog}*{D('coach_pct')}+{r_anc}*{D('anc_cogs')}+{rev}*({D('card')}+{D('mkt_pct')}))"
    return f"=12*({rev}-{var}-{fixed})"


UT = [0.20, 0.30, 0.40, 0.50, 0.60, 0.70]
# Table 1
hdr(SE, 4, ["1. Utilisation"] + [None] * 6)
for j, u in enumerate(UT):
    c = put(SE, 4, 2 + j, u, HDR, PCT, HFILL)
t1 = [("Revenue", "rev"), ("EBITDA", "ebitda")]
put(SE, 5, 1, "Revenue")
put(SE, 6, 1, "EBITDA", BOLD)
put(SE, 7, 1, "EBITDA margin")
put(SE, 8, 1, "EBITDA as % of total capital (Base)")
put(SE, 9, 1, "Years to repay total capital from EBITDA")
for j in range(6):
    col = L(2 + j)
    put(SE, 5, 2 + j, ss(f"{col}$4", part="rev"), BLK, USD)
    put(SE, 6, 2 + j, ss(f"{col}$4"), BOLD, USD)
    put(SE, 7, 2 + j, f"={col}6/{col}5", BLK, PCT)
    put(SE, 8, 2 + j, f"={col}6/{st('total',1)}", BLK, PCT)
    put(SE, 9, 2 + j, f"=IF({col}6<=0,\"never\",{st('total',1)}/{col}6)", BLK, '0.0').alignment = Alignment(horizontal="right")
put(SE, 10, 1, "Break-even utilisation (EBITDA = 0)", BOLD)
put(SE, 10, 2, "=IF(COUNTIF(B6:G6,\"<0\")=0,\"below 20%\",IF(COUNTIF(B6:G6,\"<0\")=6,\"above 70%\","
              "INDEX(B4:G4,COUNTIF(B6:G6,\"<0\"))+(0-INDEX(B6:G6,COUNTIF(B6:G6,\"<0\")))/(INDEX(B6:G6,COUNTIF(B6:G6,\"<0\")+1)-INDEX(B6:G6,COUNTIF(B6:G6,\"<0\")))*0.1))",
    BOLD, PCT, KEY)
put(SE, 10, 3, "Linear interpolation between the two columns where EBITDA changes sign; before debt service.", NOTE)


def grid(r0, title, col_label, col_vals, col_fmt, fn):
    hdr(SE, r0, [title] + [None] * len(col_vals))
    put(SE, r0 + 1, 1, f"Utilisation (down) / {col_label} (across)", NOTE)
    for j, v in enumerate(col_vals):
        put(SE, r0 + 1, 2 + j, v, BLUE, col_fmt)
    for i, u in enumerate(UT):
        rr = r0 + 2 + i
        put(SE, rr, 1, u, BLUE, PCT).alignment = Alignment(horizontal="left")
        for j in range(len(col_vals)):
            put(SE, rr, 2 + j, fn(f"$A{rr}", f"{L(2+j)}${r0+1}"), BLK, USD)
    return r0 + 2 + len(UT) + 1


nr = grid(12, "2. EBITDA by court price", "price vs Base", [0.8, 0.9, 1.0, 1.1, 1.2], '0%', lambda u, v: ss(u, pm=v))
nr = grid(nr, "3. EBITDA by rent", "rent + charges, $/sq ft/month", [1.2, 1.6, 2.0, 2.4], USD2, lambda u, v: ss(u, rent=v))
nr = grid(nr, "4. EBITDA by membership base", "members at steady state", [150, 225, 300, 375, 450], NUM, lambda u, v: ss(u, members=v))
hdr(SE, nr, ["5. Build-cost overrun (Base, Year-3 EBITDA)"] + [None] * 5)
OV = [0, 0.1, 0.2, 0.3, 0.5]
put(SE, nr + 1, 1, "Overrun on net build cost")
put(SE, nr + 2, 1, "Total capital required")
put(SE, nr + 3, 1, "Year-3 EBITDA as % of total capital")
put(SE, nr + 4, 1, "Years to repay total capital from Year-3 EBITDA")
for j, v in enumerate(OV):
    col = L(2 + j)
    put(SE, nr + 1, 2 + j, v, BLUE, '0%')
    put(SE, nr + 2, 2 + j, f"={st('total',1)}+{st('build',1)}*{col}{nr+1}", BLK, USD)
    put(SE, nr + 3, 2 + j, f"=Scenarios!$C${SCR['e3']}/{col}{nr+2}", BLK, PCT)
    put(SE, nr + 4, 2 + j, f"=IF(Scenarios!$C${SCR['e3']}<=0,\"never\",{col}{nr+2}/Scenarios!$C${SCR['e3']})", BLK, '0.0').alignment = Alignment(horizontal="right")
put(SE, nr + 6, 1, "6. Slower customer acquisition: see the Conservative scenario, which ramps over 24 months instead of 18 and reaches lower utilisation.", NOTE)

# ---------------------------------------------------------------- Concepts
CO = wb.create_sheet("Concepts")
CO.column_dimensions["A"].width = 50
for col in "BCD":
    CO.column_dimensions[col].width = 22
CO.column_dimensions["E"].width = 70
put(CO, 1, 1, "Concept alternatives at steady state (Year-1 prices, Base price and cost inputs)", TITLE)
put(CO, 2, 1, "Tests whether the six-court indoor flagship is the best first step. Concept C has no identified host; its inputs are assumptions.", NOTE)
hdr(CO, 3, ["Line", "A. Six-court indoor flagship", "B. Eight-court indoor flagship", "C. Four courts hosted at an existing club", "Note"])
CR = {}
crow = 4
cin = [
    ("courts", "Courts", NUM, [f"={D('courts')}", 8, 4], "A links to Assumptions"),
    ("sf", "Leased area (sq ft)", NUM, [f"={D('sf')}", 30000, 0], "C uses the host's land; no lease"),
    ("hours", "Open hours per day", NUM, [f"={D('hours')}", f"={D('hours')}", 13], "C is covered outdoor; fewer usable hours"),
    ("util", "Utilisation", PCT, [f"={D('util')}", f"={D('util')}", 0.35], "C lower for weather; all are assumptions"),
    ("members", "Members", NUM, [f"={D('members')}", 400, 160], "Scaled with courts"),
    ("share", "Revenue share paid to host", PCT, [0, 0, 0.20], "Assumption for C instead of rent"),
    ("payroll", "Payroll incl. on-costs ($ / year)", USD, [f"=({D('gm')}+{D('ops')}+{D('fd_hours')}*52*{D('fd_wage')}+{D('coach_base')})*(1+{D('burden')})", f"=({D('gm')}+{D('ops')}+{D('fd_hours')}*52*{D('fd_wage')}*1.25+{D('coach_base')})*(1+{D('burden')})", f"=(85000+40*52*{D('fd_wage')}+{D('coach_base')}*0.5)*(1+{D('burden')})"], "C: one club lead, part-time desk, half a head coach"),
    ("other", "Other fixed costs ($ / year)", USD, [f"={D('utilities')}+{D('insurance')}+{D('mkt_fix')}+{D('software')}+{D('maint')}+{D('cleaning')}+{D('ga')}", f"=({D('utilities')}+{D('cleaning')})*1.25+{D('insurance')}+{D('mkt_fix')}+{D('software')}+{D('maint')}*8/6+{D('ga')}", 110000], "C: lighting, insurance, marketing, tools, maintenance"),
    ("capital", "Total capital required ($)", USD, [f"={st('total',1)}", f"={st('total',1)}+2*({D('court_cost')}+{D('duty')})*(1+{D('soft')}+{D('cont')})+6000*({D('conv')}*(1+{D('soft')}+{D('cont')})-{D('ti')})", f"=4*({D('court_cost')}+{D('duty')}+30000)*(1+{D('soft')}+{D('cont')})+60000+60000+80000"], "C: courts, duty, $30k site work per court, soft cost, contingency, kiosk, pre-opening, reserve"),
]
for key, label, fmt, vals, note in cin:
    CR[key] = crow
    put(CO, crow, 1, label)
    for i, v in enumerate(vals):
        put(CO, crow, 2 + i, v, GRN if isinstance(v, str) else BLUE, fmt)
    put(CO, crow, 5, note, NOTE)
    crow += 1
crow += 1
calc = ["booked", "prog", "rental", "memh", "r_court", "r_fee", "r_prog", "r_anc", "r_ev", "rev", "var", "host", "rentc", "fixed", "ebitda", "margin", "rpc", "yield", "years"]
clab = dict(booked="Booked court-hours per month", prog="Academy and clinic court-hours", rental="Rental court-hours", memh="Member court-hours",
            r_court="Court fees ($ / month)", r_fee="Membership fees", r_prog="Academy and clinics", r_anc="Cafe and retail", r_ev="Events and sponsorship",
            rev="Revenue ($ / year)", var="Direct and variable costs ($ / year)", host="Host revenue share ($ / year)", rentc="Rent and property charges ($ / year)",
            fixed="Payroll and other fixed costs ($ / year)", ebitda="EBITDA ($ / year)", margin="EBITDA margin", rpc="Revenue per court ($ / year)",
            yield_="", years="Years to repay capital from EBITDA")
clab["yield"] = "EBITDA as % of capital"
for k in calc:
    CR[k] = crow
    put(CO, crow, 1, clab[k], BOLD if k in ("rev", "ebitda", "yield") else BLK)
    crow += 1
pp = f"{D('players')}/{D('len')}"
for i in range(3):
    col = L(2 + i)
    g = lambda k: f"{col}{CR[k]}"
    f = {
        "booked": (f"={g('courts')}*{g('hours')}*{D('days')}*{g('util')}", NUM),
        "prog": (f"={g('booked')}*{D('prog_share')}", NUM),
        "rental": (f"={g('booked')}-{g('prog')}", NUM),
        "memh": (f"=MIN({g('rental')}*{D('mem_cap')},{g('members')}*{D('plays')}*{D('len')}/{D('players')})", NUM),
        "r_court": (f"={g('memh')}*{pp}*{D('p_mem')}+({g('rental')}-{g('memh')})*{pp}*{D('p_non')}", USD),
        "r_fee": (f"={g('members')}*{D('fee')}", USD),
        "r_prog": (f"={g('prog')}*{D('prog_rate')}", USD),
        "r_anc": (f"={g('booked')}*{pp}*{D('spend')}", USD),
        "r_ev": (f"={D('events')}*{g('courts')}/{D('courts')}", USD),
        "rev": (f"=12*SUM({col}{CR['r_court']}:{col}{CR['r_ev']})", USD),
        "var": (f"=12*({g('r_prog')}*{D('coach_pct')}+{g('r_anc')}*{D('anc_cogs')})+{g('rev')}*({D('card')}+{D('mkt_pct')})", USD),
        "host": (f"={g('rev')}*{g('share')}", USD),
        "rentc": (f"=12*{g('sf')}*({D('rent')}+{D('nnn')})", USD),
        "fixed": (f"={g('payroll')}+{g('other')}", USD),
        "ebitda": (f"={g('rev')}-{g('var')}-{g('host')}-{g('rentc')}-{g('fixed')}", USD),
        "margin": (f"={g('ebitda')}/{g('rev')}", PCT),
        "rpc": (f"={g('rev')}/{g('courts')}", USD),
        "yield": (f"={g('ebitda')}/{g('capital')}", PCT),
        "years": (f"=IF({g('ebitda')}<=0,\"never\",{g('capital')}/{g('ebitda')})", '0.0'),
    }
    for k, (formula, fmt) in f.items():
        cell = put(CO, CR[k], 2 + i, formula, BOLD if k in ("rev", "ebitda", "yield") else BLK, fmt)
        cell.alignment = Alignment(horizontal="right")

for wsx in wb.worksheets:
    wsx.sheet_view.showGridLines = False
wb.save(OUT)
print("saved", OUT)
