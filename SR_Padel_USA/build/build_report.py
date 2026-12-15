"""Assembles the Market Intelligence report (.docx) from the lead section and workstream reports."""
import re, subprocess, os
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

B = "/home/user/everything-claude-code/SR_Padel_USA/"
chapters = [("01_global_us_market.md", "Chapter 1: Global and United States market"),
            ("03_bay_area_competitors.md", "Chapter 2: Bay Area competitors and demographics"),
            ("04_real_estate.md", "Chapter 3: Real estate, zoning and site selection"),
            ("05_cost_benchmarks.md", "Chapter 4: Cost, price and operating benchmarks"),
            ("06_sr_padel.md", "Chapter 5: SR Padel company profile"),
            ("07_structures_ai_risk.md", "Chapter 6: Partnership structures, AI in operations, and risk")]
md = open(B + "build/report_front.md").read()
for fn, title in chapters:
    t = open(B + "research/" + fn).read()
    t = re.sub(r"^# .*$", "# " + title, t, count=1, flags=re.M)
    t = t.replace("`", "")
    md += "\n\n" + t + "\n"
md = md.replace("—", ",").replace(" , ", ", ")
md = re.sub(r"(?m)^(?![-*|#>\s]|\d+\. )(.+)\n(?=(?:- |\d+\. ))", r"\1\n\n", md)
open(B + "build/report_full.md", "w").write(md)
ref = B + "build/reference.docx"
if not os.path.exists(ref):
    with open(ref, "wb") as f:
        f.write(subprocess.run(["pandoc", "--print-default-data-file", "reference.docx"], capture_output=True).stdout)
d = Document(ref)
NAVY = RGBColor(0x10, 0x10, 0x30)
def st(name, font, size, bold=False, color=None, before=None, after=None):
    s = next(x for x in d.styles if x.name == name); s.font.name = font; s.font.size = Pt(size); s.font.bold = bold
    rpr = s.element.get_or_add_rPr(); rf = rpr.find(qn("w:rFonts"))
    if rf is None: rf = OxmlElement("w:rFonts"); rpr.append(rf)
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"): rf.set(qn(a), font)
    for a in ("w:asciiTheme", "w:hAnsiTheme", "w:cstheme", "w:eastAsiaTheme"):
        if rf.get(qn(a)) is not None: del rf.attrib[qn(a)]
    if color is not None: s.font.color.rgb = color
    if before is not None: s.paragraph_format.space_before = Pt(before)
    if after is not None: s.paragraph_format.space_after = Pt(after)
for n in ("Normal", "Body Text", "First Paragraph", "Compact"):
    st(n, "Arial", 10, after=6)
st("Title", "Cambria", 28, True, NAVY, after=4); st("Subtitle", "Cambria", 15, False, NAVY); st("Date", "Arial", 10)
st("Heading 1", "Cambria", 20, True, NAVY, 24, 8); st("Heading 2", "Cambria", 14, True, NAVY, 16, 6)
st("Heading 3", "Arial", 11, True, NAVY, 12, 4); st("Heading 4", "Arial", 10, True, NAVY, 8, 3)
next(x for x in d.styles if x.name == "Heading 1").paragraph_format.page_break_before = True
sec = d.sections[0]
sec.left_margin = sec.right_margin = Inches(0.8); sec.top_margin = sec.bottom_margin = Inches(0.85)
d.save(ref)
out = B + "SR_Padel_USA_Market_Intelligence.docx"
subprocess.run(["pandoc", B + "build/report_full.md", "-f", "markdown", "-o", out, "--reference-doc", ref, "--toc", "--toc-depth=2"], check=True)

doc = Document(out)
def shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr(); sh = OxmlElement("w:shd")
    sh.set(qn("w:val"), "clear"); sh.set(qn("w:color"), "auto"); sh.set(qn("w:fill"), hexcolor); tcPr.append(sh)
for t in doc.tables:
    tblPr = t._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement(f"w:{edge}"); e.set(qn("w:val"), "single"); e.set(qn("w:sz"), "4"); e.set(qn("w:space"), "0"); e.set(qn("w:color"), "B8BCCB"); borders.append(e)
    tblPr.append(borders)
    ncol = len(t.columns); size = 9 if ncol <= 4 else (8 if ncol <= 6 else 7)
    for ri, row in enumerate(t.rows):
        for cell in row.cells:
            if ri == 0: shade(cell, "101030")
            for p in cell.paragraphs:
                p.paragraph_format.space_after = Pt(2)
                for r in p.runs:
                    r.font.size = Pt(size); r.font.name = "Arial"
                    if ri == 0: r.font.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
# header / footer
s = doc.sections[0]
hp = s.header.paragraphs[0]; hp.text = "SR Padel USA  |  Market Intelligence Report  |  15 December 2026"; hp.runs[0].font.size = Pt(8); hp.runs[0].font.color.rgb = RGBColor(0x66, 0x66, 0x66); hp.runs[0].font.name = "Arial"
fp = s.footer.paragraphs[0]; fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = fp.add_run("Illustrative research for discussion. Figures are from search-result summaries and must be re-verified. Page "); r.font.size = Pt(8); r.font.name = "Arial"
for tag, txt in (("begin", None), (None, "PAGE"), ("end", None)):
    run = fp.add_run(); run.font.size = Pt(8)
    if tag:
        fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), tag); run._r.append(fc)
    else:
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = txt; run._r.append(it)
doc.save(out)
print("saved", out, "tables", len(doc.tables))
