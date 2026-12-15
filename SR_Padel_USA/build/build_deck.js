// Builds SR_Padel_USA_Expansion_Proposal.pptx (14 slides, SR Padel brand: navy / white / aqua).
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const path = require("path");
const SKILL = process.env.PPTX_SKILL;
const { applyTheme } = require(path.join(SKILL, "scripts/apply_theme.js"));

const ROOT = "/home/user/everything-claude-code/SR_Padel_USA/";
const OUT = ROOT + "SR_Padel_USA_Expansion_Proposal.pptx";
const A = (f) => ROOT + "assets/" + f;

const THEME = {
  name: "SR Padel USA",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "101030", lt1: "FFFFFF", dk2: "3B4060", lt2: "F2F4F9",
    accent1: "90D4E0", accent2: "101030", accent3: "5F6785", accent4: "1B7F8E",
    accent5: "D6EEF3", accent6: "C7CCDA", hlink: "1B7F8E", folHlink: "5F6785",
  },
};
const HEX = { navy: "101030", aqua: "90D4E0", teal: "1B7F8E", grey: "5F6785", pale: "F2F4F9", line: "D9DDE8", paleAqua: "D6EEF3" };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "SR Padel USA: a staged entry into the United States";
pres.author = "Ali Moslli";
pres.company = "SR Padel USA proposal";
const C = pres.SchemeColor;
const W = 13.33, M = 0.6;

async function icon(Comp, color) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

// ---------- layouts
pres.defineSlideMaster({
  title: "Cover", background: { color: HEX.navy },
  objects: [],
});
pres.defineSlideMaster({
  title: "Content", background: { color: "FFFFFF" }, margin: [0.5, 0.6, 0.9, 0.6],
  objects: [
    { image: { path: A("logo_navy.png"), x: M, y: 6.93, w: 0.3, h: 0.335 } },
    { text: { text: "SR Padel USA  |  Proposal for discussion  |  December 2026", options: { x: 1.0, y: 6.95, w: 6, h: 0.3, fontSize: 10, color: C.accent3, margin: 0, valign: "middle" } } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.45, w: W - 2 * M, h: 1.15, fontSize: 30, bold: true, color: C.text1, align: "left", valign: "top", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.23, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: C.accent3, align: "right" },
});
pres.defineSlideMaster({
  title: "Dark", background: { color: HEX.navy }, margin: [0.5, 0.6, 0.9, 0.6],
  objects: [
    { image: { path: A("logo_white.png"), x: M, y: 6.93, w: 0.3, h: 0.335 } },
    { text: { text: "SR Padel USA  |  Proposal for discussion  |  December 2026", options: { x: 1.0, y: 6.95, w: 6, h: 0.3, fontSize: 10, color: C.accent6, margin: 0, valign: "middle" } } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.45, w: W - 2 * M, h: 1.15, fontSize: 30, bold: true, color: C.background1, align: "left", valign: "top", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.23, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
});

const T = (s, text, o) => s.addText(text, Object.assign({ isTextBox: true, margin: 0, fontSize: 14, color: C.text1, valign: "top" }, o));
const source = (s, text, dark) => T(s, text, { x: M, y: 6.5, w: W - 2 * M, h: 0.36, fontSize: 10, color: dark ? C.accent6 : C.accent3, valign: "bottom", objectName: "Source note" });
const card = (s, x, y, w, h, fill, name) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill || C.background2 }, line: { type: "none" }, objectName: name || "Card" });

// accurate padel court plan (20 m x 10 m; service lines 6.95 m from the net; centre line between service lines only)
function court(s, x, y, w, color, weight, name) {
  const h = w * 2, sl = (3.05 / 20) * h;
  const ln = (x1, y1, x2, y2, wt) => s.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line: { color, width: wt || weight }, objectName: name + " line" });
  s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { type: "none" }, line: { color, width: weight }, objectName: name + " outline" });
  ln(x, y + h / 2, x + w, y + h / 2, weight * 2.2);
  ln(x, y + sl, x + w, y + sl); ln(x, y + h - sl, x + w, y + h - sl);
  ln(x + w / 2, y + sl, x + w / 2, y + h - sl);
}

(async () => {
  const IC = {
    home: await icon(fa.FaWarehouse, HEX.navy), cap: await icon(fa.FaGraduationCap, HEX.navy), bot: await icon(fa.FaRobot, HEX.navy), globe: await icon(fa.FaGlobeAfrica, HEX.navy),
    chat: await icon(fa.FaCommentDots, HEX.navy), users: await icon(fa.FaUsers, HEX.navy), reply: await icon(fa.FaUserCheck, HEX.navy), video: await icon(fa.FaVideo, HEX.navy),
  };

  // ============ 1. Cover
  pres.addSection({ title: "Proposal" });
  let s = pres.addSlide({ masterName: "Cover", sectionTitle: "Proposal" });
  s.addImage({ path: A("logo_white.png"), x: M, y: 0.6, w: 1.0, h: 1.117, altText: "SR Padel logo" });
  T(s, "PROPOSAL FOR DISCUSSION  |  DECEMBER 2026", { x: M, y: 2.35, w: 7.5, h: 0.35, fontSize: 12, color: C.accent1, charSpacing: 3, bold: true });
  T(s, "SR Padel USA", { x: M, y: 2.8, w: 7.8, h: 1.2, fontSize: 66, bold: true, color: C.background1, fontFace: THEME.headFontFace, valign: "middle" });
  T(s, "A staged entry into the United States, starting in the San Francisco Bay Area", { x: M, y: 4.15, w: 6.9, h: 1.0, fontSize: 22, color: C.background1 });
  T(s, [{ text: "Prepared for Khaled Nagy and Seif Abousenna", options: { breakLine: true } }, { text: "Presented by Ali Moslli" }], { x: M, y: 6.1, w: 7, h: 0.7, fontSize: 14, color: C.accent6 });
  court(s, 9.35, 0.75, 3.0, HEX.aqua, 1.25, "Court plan");
  s.addNotes("Opening. This is a proposal for discussion, not a finished business plan. The drawing on the right is a padel court to regulation proportions; it is the visual motif of the deck. Logo cropped from SR Padel's App Store listing.");

  // ============ 2. The proposal
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Proposal" });
  s.addText("Enter the United States in three steps, each one paid for only after the last one works", { placeholder: "title" });
  T(s, [
    { text: "Why the United States", options: { bold: true, breakLine: true } },
    { text: "About 1.07 million Americans played padel in 2025, against 24.3 million for pickleball. The sport is at the start of its curve.", options: { breakLine: true, paraSpaceAfter: 12 } },
    { text: "Why the Bay Area", options: { bold: true, breakLine: true } },
    { text: "Roughly 31 to 35 courts serve the region. None operates in the East Bay or the Tri-Valley, where household incomes are highest.", options: { breakLine: true, paraSpaceAfter: 12 } },
    { text: "Why in steps", options: { bold: true, breakLine: true } },
    { text: "Our model shows a six-court indoor club needs about $3.5M and yields about 6% at 40% utilisation. Demand should be proven before that money is spent." },
  ], { x: M, y: 1.85, w: 5.2, h: 4.4, fontSize: 15, color: C.text1 });
  const steps = [
    ["0", "Prove the tools", "A 90-day AI automation pilot inside one or two of your clubs in Egypt", "Minimal capital"],
    ["1", "Prove the demand", "Four covered courts and an academy, hosted at an existing club in the Tri-Valley", "About $0.75M"],
    ["2", "Build the flagship", "Six to eight indoor courts once utilisation and a paid waitlist justify it", "About $3.5M to $4.1M"],
  ];
  steps.forEach((st, i) => {
    const y = 1.85 + i * 1.35;
    card(s, 6.4, y, 6.33, 1.17, C.background2, "Step card " + st[0]);
    s.addShape(pres.shapes.OVAL, { x: 6.62, y: y + 0.26, w: 0.65, h: 0.65, fill: { color: C.text1 }, line: { type: "none" }, objectName: "Step number disc" });
    T(s, st[0], { x: 6.62, y: y + 0.26, w: 0.65, h: 0.65, fontSize: 22, bold: true, color: C.background1, align: "center", valign: "middle", fontFace: THEME.headFontFace });
    T(s, st[1], { x: 7.5, y: y + 0.14, w: 3.3, h: 0.35, fontSize: 17, bold: true });
    T(s, st[2], { x: 7.5, y: y + 0.5, w: 3.35, h: 0.6, fontSize: 12, color: C.text2 });
    T(s, st[3], { x: 10.95, y: y + 0.14, w: 1.6, h: 0.9, fontSize: 14, bold: true, color: C.accent4, align: "right", valign: "middle" });
  });
  card(s, 6.4, 5.9, 6.33, 0.55, C.text1, "Ask band");
  T(s, "The ask today: a 45-minute call to scope step 0", { x: 6.62, y: 5.9, w: 5.9, h: 0.55, fontSize: 15, bold: true, color: C.background1, valign: "middle" });
  source(s, "Sources: SFIA 2026 Topline Participation Report; project competitor map and financial model (illustrative, 15 Dec 2026). Capital figures are model estimates, not quotations.");
  s.addNotes("The whole proposal on one page. Three steps. Each step has a gate. The capital figures come from our own model and are estimates; no supplier or landlord quote has been obtained yet.");

  // ============ 3. What you have built
  pres.addSection({ title: "SR Padel and the market" });
  s = pres.addSlide({ masterName: "Dark", sectionTitle: "SR Padel and the market" });
  s.addText("You have built one of Egypt's largest padel networks, and none of it is outside Egypt yet", { placeholder: "title" });
  const stats = [
    ["2017", "Founded as PadelPod Sports Academy; later renamed SR Padel"],
    ["67", "Courts across 19 locations, as reported in June 2026"],
    ["50,000+", "App users, as stated in your December 2023 post"],
    ["102", "Players from 10 countries at FIP Silver Egypt III, April 2025"],
  ];
  stats.forEach((st, i) => {
    const x = M + i * 3.07;
    T(s, st[0], { x, y: 2.25, w: 2.85, h: 1.15, fontSize: 50, bold: true, color: C.accent1, fontFace: THEME.headFontFace, valign: "bottom" });
    T(s, st[1], { x, y: 3.55, w: 2.75, h: 1.2, fontSize: 15, color: C.background1 });
  });
  T(s, "Partner of Allianz Egypt since 2020. Sites sit inside developer compounds, clubs and malls, which suggests a model that grows without owning property.", { x: M, y: 5.15, w: 9.5, h: 0.75, fontSize: 15, color: C.accent6 });
  source(s, "Sources: Scene Now profile (8 Jun 2026); SR Padel Instagram (16 Dec 2023); FIP event listing; Allianz Egypt. Company-reported figures gathered from public sources; please correct anything we have wrong.", true);
  s.addNotes("Shows we did the homework and invites correction. Note the two court counts we found: 78+ courts in 17 locations in a December 2023 post, and 67 courts in 19 locations in June 2026. We ask which is right. The asset-light reading is our inference, not a confirmed fact.");

  // ============ 4. US is early
  s = pres.addSlide({ masterName: "Content", sectionTitle: "SR Padel and the market" });
  s.addText("American padel is early: one million players against 24 million for pickleball", { placeholder: "title" });
  s.addChart(pres.charts.BAR, [{ name: "US participants, 2025 (millions)", labels: ["Tennis", "Pickleball", "Padel"], values: [27.3, 24.3, 1.07] }], {
    x: M, y: 1.8, w: 6.2, h: 4.5, barDir: "col", chartColors: [HEX.navy], barGapWidthPct: 70,
    showTitle: true, title: "US participants in 2025, millions", titleFontSize: 13, titleColor: HEX.navy, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0", dataLabelFontSize: 13, dataLabelColor: HEX.navy, dataLabelFontFace: "+mn-lt",
    catAxisLabelColor: HEX.grey, valAxisLabelColor: HEX.grey, catAxisLabelFontSize: 13, valAxisLabelFontSize: 11, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: HEX.line, size: 0.5 }, catGridLine: { style: "none" }, showLegend: false, valAxisMaxVal: 30, valAxisMajorUnit: 10,
  });
  const facts = [
    ["1,000 to 1,305", "courts open nationwide, depending on who counts"],
    ["65%", "of US courts are in Florida, Texas, California and New York"],
    ["€92", "average booking price per session, the highest of any country"],
  ];
  facts.forEach((f, i) => {
    const y = 1.85 + i * 1.3;
    T(s, f[0], { x: 7.3, y, w: 5.4, h: 0.6, fontSize: 32, bold: true, color: C.accent4, fontFace: THEME.headFontFace, valign: "bottom" });
    T(s, f[1], { x: 7.3, y: y + 0.63, w: 5.4, h: 0.5, fontSize: 14, color: C.text2 });
  });
  card(s, 7.3, 5.75, 5.43, 0.72, C.background2, "Caution card");
  T(s, "Caution: about 78% of US players are casual, and Sweden closed 100+ facilities after overbuilding.", { x: 7.5, y: 5.75, w: 5.05, h: 0.72, fontSize: 12, color: C.text1, valign: "middle" });
  source(s, "Sources: SFIA 2026 Topline (calendar 2025); USPA (Apr 2026); Padel Browser (24 Oct 2026); Playtomic and PwC Global Padel Report 2026. Figures taken from search summaries; to be re-verified.");
  s.addNotes("First year SFIA tracked padel: 1.073 million players, about 238 thousand of them core players. Court counts differ because USPA and the Padel Browser directory count differently and six months apart. We show the Swedish bust because experienced operators will think of it anyway.");

  // ============ 5. Metro density
  s = pres.addSlide({ masterName: "Content", sectionTitle: "SR Padel and the market" });
  s.addText("The Bay Area has a fraction of the court density of Miami or Houston", { placeholder: "title" });
  const metros = ["Miami", "Houston", "Austin", "San Diego", "New York", "SF Bay Area", "Phoenix", "Chicago", "Dallas"];
  const vals = [27, 11.2, 6.4, 5.5, 4.3, 4.1, 3.2, 2.9, 2.5];
  s.addChart(pres.charts.BAR, [
    { name: "Other metros", labels: metros, values: vals.map((v, i) => (i === 5 ? 0 : v)) },
    { name: "SF Bay Area", labels: metros, values: vals.map((v, i) => (i === 5 ? v : 0)) },
  ], {
    x: M, y: 1.8, w: 7.4, h: 4.55, barDir: "bar", barGrouping: "stacked", chartColors: [HEX.navy, HEX.teal], barGapWidthPct: 45,
    showTitle: true, title: "Open padel courts per million residents", titleFontSize: 13, titleColor: HEX.navy, titleFontFace: "+mn-lt",
    showValue: false, catAxisOrientation: "maxMin", valAxisHidden: false,
    catAxisLabelColor: HEX.grey, valAxisLabelColor: HEX.grey, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: HEX.line, size: 0.5 }, catGridLine: { style: "none" }, showLegend: false, valAxisMaxVal: 30, valAxisMajorUnit: 5,
  });
  T(s, "about 4", { x: 8.5, y: 1.85, w: 4.2, h: 0.8, fontSize: 44, bold: true, color: C.accent4, fontFace: THEME.headFontFace, valign: "bottom" });
  T(s, "courts per million residents in the San Francisco metro, against more than 27 in Miami and about 11 in Houston", { x: 8.5, y: 2.72, w: 4.2, h: 0.95, fontSize: 14, color: C.text2 });
  T(s, [
    { text: "What this shows", options: { bold: true, breakLine: true } },
    { text: "Miami, Houston and Austin are the markets closest to saturation. The Bay Area sits in the low-density group.", options: { breakLine: true, paraSpaceAfter: 10 } },
    { text: "What it does not show", options: { bold: true, breakLine: true } },
    { text: "Low density ranks places against each other. It does not prove unmet demand." },
  ], { x: 8.5, y: 3.95, w: 4.2, h: 2.4, fontSize: 13, color: C.text1 });
  source(s, "Sources: Padel Browser and CourtSource court counts (2026); Census 2025 metro populations. Miami, Austin and San Diego are lower bounds; New York, SF, Phoenix and Chicago are midpoints of a range. Los Angeles omitted (range too wide).");
  s.addNotes("Density is the cleanest comparison we could build from public data. Several values are ranges or lower bounds; the footnote says which. The point is relative position, not precision.");

  // ============ 6. Bay Area map
  pres.addSection({ title: "Bay Area" });
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Bay Area" });
  s.addText("Every operating court sits west or south of the Bay", { placeholder: "title" });
  const MX = M, MY = 1.55, MW = 4.67, MH = 4.9;
  const BB = { lon0: -122.62, lon1: -121.62, lat0: 37.25, lat1: 38.08 };
  const px = (lon) => MX + ((lon - BB.lon0) / (BB.lon1 - BB.lon0)) * MW;
  const py = (lat) => MY + ((BB.lat1 - lat) / (BB.lat1 - BB.lat0)) * MH;
  s.addImage({ path: A("bay_area_base_map.png"), x: MX, y: MY, w: MW, h: MH, altText: "Map of the San Francisco Bay Area with padel clubs marked" });
  s.addShape(pres.shapes.OVAL, { x: px(-122.03), y: py(37.83), w: px(-121.70) - px(-122.03), h: py(37.60) - py(37.83), fill: { color: C.accent1, transparency: 55 }, line: { color: C.accent4, width: 1.25, dashType: "dash" }, objectName: "Tri-Valley highlight" });
  const clubs = [
    [37.817, -122.366, 6, "Bay Padel, Treasure Island"], [37.761, -122.386, 6, "Bay Padel, Dogpatch"], [37.7949, -122.3948, 3, "Park Padel, Embarcadero"],
    [37.662, -122.388, 6, "Park Padel, South San Francisco"], [37.411, -122.019, 4, "Bay Padel, Sunnyvale"], [37.3305, -121.9005, 6, "Bay Padel, San Jose"], [38.018, -122.522, 4, "Flyte, San Rafael"],
  ];
  clubs.forEach((c) => { const d = 0.16 + c[2] * 0.022; s.addShape(pres.shapes.OVAL, { x: px(c[1]) - d / 2, y: py(c[0]) - d / 2, w: d, h: d, fill: { color: C.text1 }, line: { color: C.background1, width: 1 }, objectName: c[3] }); });
  s.addShape(pres.shapes.OVAL, { x: px(-122.242) - 0.09, y: py(37.7795) - 0.09, w: 0.18, h: 0.18, fill: { color: C.background1 }, line: { color: C.text1, width: 1.5 }, objectName: "Oakland Padel (opening)" });
  const lab = (t, lon, lat, dx, dy, o) => T(s, t, Object.assign({ x: px(lon) + dx, y: py(lat) + dy, w: 1.5, h: 0.22, fontSize: 10, color: C.text2 }, o));
  lab("San Francisco", -122.42, 37.775, -1.25, -0.02, { align: "right", w: 1.1 }); lab("Oakland", -122.242, 37.7795, 0.14, -0.2); lab("San Rafael", -122.522, 38.018, 0.18, -0.1);
  lab("Sunnyvale", -122.019, 37.411, -0.95, -0.02, { align: "right", w: 0.8 }); lab("San Jose", -121.9005, 37.3305, 0.2, -0.1); lab("Fremont", -121.989, 37.548, -0.3, -0.1, { color: C.accent3 }); lab("Hayward", -122.081, 37.669, -0.3, -0.1, { color: C.accent3 });
  T(s, "Tri-Valley", { x: px(-122.03), y: py(37.715) - 0.14, w: px(-121.70) - px(-122.03), h: 0.28, fontSize: 12, bold: true, color: C.text1, align: "center", valign: "middle" });
  s.addShape(pres.shapes.OVAL, { x: 0.7, y: 6.28, w: 0.14, h: 0.14, fill: { color: C.text1 }, line: { type: "none" }, objectName: "Legend operating" });
  T(s, "Operating club (size = courts)", { x: 0.9, y: 6.24, w: 2.2, h: 0.22, fontSize: 10, color: C.text2 });
  s.addShape(pres.shapes.OVAL, { x: 3.2, y: 6.28, w: 0.14, h: 0.14, fill: { color: C.background1 }, line: { color: C.text1, width: 1.25 }, objectName: "Legend opening" });
  T(s, "Opening (2 outdoor)", { x: 3.4, y: 6.24, w: 1.8, h: 0.22, fontSize: 10, color: C.text2 });
  const hd = (t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.navy }, fontSize: 12, align: "left" } });
  const tc = (t, o) => ({ text: t, options: Object.assign({ fontSize: 13, color: HEX.navy }, o || {}) });
  s.addTable([
    [hd("Subregion"), hd("Operating courts"), hd("Per 100,000 residents"), hd("Indoor")],
    [tc("San Francisco"), tc("11 to 15"), tc("1.3 to 1.8"), tc("8")],
    [tc("Peninsula"), tc("6"), tc("0.8"), tc("6")],
    [tc("South Bay"), tc("10"), tc("0.5"), tc("4")],
    [tc("East Bay", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } })],
    [tc("Tri-Valley", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } }), tc("0", { bold: true, fill: { color: HEX.paleAqua } })],
  ], { x: 5.75, y: 1.7, w: 6.98, colW: [2.0, 1.66, 2.16, 1.16], rowH: 0.42, border: { type: "solid", pt: 0.5, color: HEX.line }, fontFace: THEME.bodyFontFace, valign: "middle", margin: [0.03, 0.08, 0.03, 0.1], objectName: "Subregion table" });
  T(s, "$160k to $214k", { x: 5.75, y: 4.45, w: 3.3, h: 0.6, fontSize: 30, bold: true, color: C.accent4, fontFace: THEME.headFontFace, valign: "bottom" });
  T(s, "median household income in Livermore, Pleasanton, San Ramon and Dublin, the highest band in the region", { x: 5.75, y: 5.1, w: 3.3, h: 0.85, fontSize: 13, color: C.text2 });
  card(s, 9.3, 4.45, 3.43, 1.6, C.background2, "Caveat card");
  T(s, [{ text: "An empty area is not proof of demand.", options: { bold: true, breakLine: true } }, { text: "No utilisation data exists for the East Bay. Diablo Padel has announced six indoor courts for 2027, with no site published." }], { x: 9.48, y: 4.55, w: 3.1, h: 1.4, fontSize: 12, color: C.text1, valign: "middle" });
  source(s, "Sources: operator sites and booking listings via search (15 Dec 2026); Census QuickFacts 2025. Club positions approximate. Court totals: about 35, or 31 on a conservative count.");
  s.addNotes("The map uses real county outlines; club positions are placed from street addresses and are approximate. Zero courts east of the Bay is a search-based finding. We state plainly that it is not evidence of demand, and we name the announced competitor.");

  // ============ 7. Competitors
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Bay Area" });
  s.addText("Two operators lead the market, and neither runs a junior academy", { placeholder: "title" });
  const row = (a, bold) => a.map((t, i) => ({ text: t, options: { fontSize: 12, color: HEX.navy, bold: !!bold && i === 0 } }));
  s.addTable([
    [hd("Operator"), hd("Sites"), hd("Courts"), hd("Indoor"), hd("Junior academy"), hd("Reported prices")],
    row(["Bay Padel", "4", "22", "12", "None found", "Per person; membership $49 to $319 a month (sources conflict)"], true),
    row(["Park Padel", "2", "9", "6", "Adult levels only", "About $30 member, $50 non-member per person"], true),
    row(["Flyte Racquet Club", "1", "4", "Not verified", "Beginner clinics", "Not found"], true),
    row(["Oakland Padel (opening)", "1", "2", "0", "None stated", "$75 per court-hour, no membership"], true),
    row(["Diablo Padel (announced, 2027)", "No site", "6", "6", "Not stated", "Not published"], true),
  ], { x: M, y: 1.8, w: 8.1, colW: [2.2, 0.75, 0.8, 1.05, 1.35, 1.95], rowH: [0.45, 0.85, 0.8, 0.75, 0.8, 0.8], border: { type: "solid", pt: 0.5, color: HEX.line }, fontFace: THEME.bodyFontFace, valign: "middle", margin: [0.03, 0.07, 0.03, 0.1], objectName: "Competitor table" });
  card(s, 9.0, 1.8, 3.73, 4.45, C.background2, "Competitor reading");
  T(s, [
    { text: "The one to respect", options: { bold: true, fontSize: 15, breakLine: true } },
    { text: "Bay Padel: four sites, one membership across them, ratings of 4.8 to 4.9, and stated interest in the East Bay.", options: { breakLine: true, paraSpaceAfter: 12 } },
    { text: "The gaps", options: { bold: true, fontSize: 15, breakLine: true } },
    { text: "No junior pathway anywhere in the region.", options: { bullet: true, breakLine: true } },
    { text: "No indoor court east of the Bay.", options: { bullet: true, breakLine: true } },
    { text: "Three sites sit on interim or uncertain land.", options: { bullet: true } },
  ], { x: 9.2, y: 1.98, w: 3.35, h: 4.1, fontSize: 13, color: C.text1, paraSpaceAfter: 5 });
  source(s, "Sources: operator websites, booking platforms and local press via search summaries (15 Dec 2026). Operator pages could not be opened, so prices are ranges and need confirmation.");
  s.addNotes("Bay Padel: Treasure Island, Dogpatch, Sunnyvale, San Jose. Park Padel: Embarcadero Plaza and Oyster Point. Prices conflict between sources for both, so we show ranges. Customer reviews could not be read; experience gaps are inferences.");

  // ============ 8. Differentiators
  pres.addSection({ title: "The club" });
  s = pres.addSlide({ masterName: "Content", sectionTitle: "The club" });
  s.addText("What SR Padel USA would offer that no Bay Area club offers today", { placeholder: "title" });
  const diffs = [
    [IC.home, "Indoor play east of the Bay", "All 18 indoor courts found are in San Francisco, South San Francisco and Sunnyvale.", "Weather-proof courts 20 to 40 minutes closer for East Bay players"],
    [IC.cap, "The region's first junior academy", "No junior programme was found at any Bay Area club.", "Your curriculum and coaches, from age eight to competition"],
    [IC.bot, "Service run by AI agents", "Booking, questions and match-filling by message, in English, Arabic and Spanish.", "Staff spend their time coaching and hosting"],
    [IC.globe, "One club in two countries", "A member in Cairo is a member in California; coaches rotate between them.", "A proposal for you to shape, not an existing programme"],
  ];
  diffs.forEach((d, i) => {
    const x = M + i * 3.07;
    card(s, x, 1.85, 2.9, 4.4, C.background2, "Differentiator card " + (i + 1));
    s.addShape(pres.shapes.OVAL, { x: x + 0.25, y: 2.1, w: 0.8, h: 0.8, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "Icon disc" });
    s.addImage({ data: d[0], x: x + 0.45, y: 2.3, w: 0.4, h: 0.4, altText: d[1] });
    T(s, d[1], { x: x + 0.25, y: 3.1, w: 2.45, h: 0.85, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
    T(s, d[2], { x: x + 0.25, y: 4.05, w: 2.45, h: 1.05, fontSize: 13, color: C.text2 });
    T(s, d[3], { x: x + 0.25, y: 5.2, w: 2.45, h: 0.85, fontSize: 12, bold: true, color: C.accent4, valign: "bottom" });
  });
  source(s, "Sources: project competitor map (15 Dec 2026). Diablo Padel has announced an indoor East Bay club for 2027, so 'first indoor' depends on timing. Drive-time saving is an estimate.");
  s.addNotes("Four differences. Two rest on research findings (indoor supply, no junior academy). Two are proposals (AI service layer, cross-border membership). The next slide explains the AI layer.");

  // ============ 9. AI
  s = pres.addSlide({ masterName: "Content", sectionTitle: "The club" });
  s.addText("Agents handle the routine so staff can coach and host", { placeholder: "title" });
  const colX = [M, 4.15, 8.95], colW = [3.0, 4.25, 3.78];
  ["A member sends a message", "An agent does the work", "What we measure"].forEach((h, i) => T(s, h.toUpperCase(), { x: colX[i], y: 1.75, w: colW[i], h: 0.3, fontSize: 11, bold: true, color: C.accent3, charSpacing: 2 }));
  card(s, colX[0], 2.15, colW[0], 3.0, C.text1, "Member panel");
  T(s, [
    { text: "“Any court free Thursday at 7?”", options: { italic: true, breakLine: true, paraSpaceAfter: 10 } },
    { text: "“We need a fourth, level C.”", options: { italic: true, breakLine: true, paraSpaceAfter: 10 } },
    { text: "“How do I join the academy?”", options: { italic: true, breakLine: true, paraSpaceAfter: 14 } },
    { text: "WhatsApp, SMS or web chat. English, Arabic, Spanish.", options: { fontSize: 12, color: C.accent1 } },
  ], { x: colX[0] + 0.22, y: 2.3, w: colW[0] - 0.44, h: 2.7, fontSize: 14, color: C.background1, valign: "middle" });
  const agents = [[IC.chat, "Booking and questions", "Share resolved without staff"], [IC.users, "Match filling", "Off-peak court utilisation"], [IC.reply, "Trial follow-up", "Trial-to-member conversion"], [IC.video, "Video highlights", "Views, shares and lesson bookings"]];
  agents.forEach((a, i) => {
    const y = 2.15 + i * 0.76;
    card(s, colX[1], y, colW[1], 0.66, C.background2, "Agent row");
    s.addImage({ data: a[0], x: colX[1] + 0.2, y: y + 0.17, w: 0.32, h: 0.32, altText: a[1] });
    T(s, a[1], { x: colX[1] + 0.7, y, w: colW[1] - 0.85, h: 0.66, fontSize: 15, bold: true, valign: "middle" });
    s.addShape(pres.shapes.LINE, { x: colX[1] + colW[1] + 0.08, y: y + 0.33, w: 0.39, h: 0, line: { color: C.accent3, width: 1, endArrowType: "triangle" }, objectName: "Arrow" });
    T(s, a[2], { x: colX[2], y, w: colW[2], h: 0.66, fontSize: 14, color: C.text1, valign: "middle" });
  });
  s.addShape(pres.shapes.LINE, { x: colX[0] + colW[0] + 0.08, y: 3.65, w: 0.99, h: 0, line: { color: C.accent3, width: 1, endArrowType: "triangle" }, objectName: "Arrow in" });
  card(s, M, 5.4, W - 2 * M, 0.95, C.accent5, "Pilot band");
  T(s, [{ text: "Step 0: we prove it in your clubs first. ", options: { bold: true } }, { text: "A 90-day pilot at one or two SR Padel clubs, measured against clubs that keep working as they do today. With 67 courts, you gain more from this than a new US club would." }], { x: M + 0.25, y: 5.4, w: W - 2 * M - 0.5, h: 0.95, fontSize: 14, color: C.text1, valign: "middle" });
  source(s, "Note: products exist for each task (for example replay cameras at about £25 per court per month), but we found no independent measurement of their effect in padel clubs. The pilot would produce the first.");
  s.addNotes("Be candid here: vendors claim results but nobody has published measured ones. That is why step 0 is a measured pilot. It is also a standalone service: if the US expansion never happens, the automation work for the Egyptian clubs still stands on its own. Pricing dynamic by algorithm is deliberately left out; evidence is weak and members dislike it.");

  // ============ 10. The numbers
  pres.addSection({ title: "Plan" });
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Plan" });
  s.addText("The numbers, stated plainly: a flagship first is hard to justify", { placeholder: "title" });
  s.addChart(pres.charts.BAR, [{ name: "EBITDA, $M", labels: ["20%", "30%", "40%", "50%", "60%", "70%"], values: [-0.53, -0.17, 0.2, 0.56, 0.93, 1.29] }], {
    x: M, y: 1.8, w: 6.3, h: 4.1, barDir: "col", chartColors: [HEX.navy], barGapWidthPct: 60,
    showTitle: true, title: "Six-court indoor club: yearly EBITDA by utilisation, $ millions", titleFontSize: 13, titleColor: HEX.navy, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0;-0.0", dataLabelFontSize: 13, dataLabelColor: HEX.navy, dataLabelFontFace: "+mn-lt",
    catAxisLabelColor: HEX.grey, valAxisLabelColor: HEX.grey, catAxisLabelFontSize: 13, valAxisLabelFontSize: 11, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", catAxisLabelPos: "low",
    valGridLine: { color: HEX.line, size: 0.5 }, catGridLine: { style: "none" }, showLegend: false, valAxisMinVal: -1, valAxisMaxVal: 1.5, valAxisMajorUnit: 0.5, valAxisLabelFormatCode: "0.0",
  });
  T(s, "Break-even at about 35% of all court-hours, before loan repayments. 70% is shown for completeness; nothing supports assuming it.", { x: M, y: 5.92, w: 6.3, h: 0.5, fontSize: 12, color: C.text2 });
  const cmpX = 7.3;
  s.addTable([
    [hd(""), hd("Six-court indoor flagship"), hd("Four hosted courts")],
    [tc("Capital needed"), tc("$3.5M"), tc("$0.75M", { bold: true })],
    [tc("Utilisation assumed"), tc("40%"), tc("35%")],
    [tc("Yearly EBITDA"), tc("$0.20M"), tc("$0.26M", { bold: true })],
    [tc("EBITDA as % of capital"), tc("6%"), tc("34%", { bold: true })],
    [tc("Years to repay capital"), tc("17+"), tc("About 3", { bold: true })],
  ], { x: cmpX, y: 1.85, w: 5.43, colW: [2.03, 1.8, 1.6], rowH: [0.62, 0.5, 0.5, 0.5, 0.5, 0.5], border: { type: "solid", pt: 0.5, color: HEX.line }, fontFace: THEME.bodyFontFace, valign: "middle", margin: [0.03, 0.07, 0.03, 0.1], objectName: "Concept comparison" });
  card(s, cmpX, 5.15, 5.43, 1.27, C.background2, "Reading card");
  T(s, "Rent, payroll and the warehouse conversion absorb most of a flagship's revenue. A hosted club swaps rent for a revenue share, which is how your sites in Egypt appear to work.", { x: cmpX + 0.2, y: 5.15, w: 5.03, h: 1.27, fontSize: 13, color: C.text1, valign: "middle" });
  source(s, "Source: SR_Padel_USA_Financial_Model.xlsx (illustrative; Base assumptions, Year-1 prices). No supplier, landlord or host quotation obtained; no host club identified. Not SR Padel results.");
  s.addNotes("This slide is here because you would run the same arithmetic yourselves. The flagship needs about 50% utilisation to earn a reasonable return. The hosted option looks far better on paper, but every one of its inputs is an assumption until a host club is found. EBITDA is before depreciation, interest and tax; the model shows net profit and cash flow separately.");

  // ============ 11. Staged plan
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Plan" });
  s.addText("Each step is funded only when the one before it has worked", { placeholder: "title" });
  const stg = [
    ["STEP 0", "Automation pilot", "Early 2027, Egypt", "One or two SR Padel clubs, 90 days, results measured", "Minimal", "Results both sides accept"],
    ["STEP 1", "Hosted club", "2027 to 2028, Tri-Valley", "Four covered courts and an academy on an existing club's land", "About $0.75M", "Above 40% utilisation for six months; paid waitlist"],
    ["STEP 2", "Indoor flagship", "From 2029, I-580 or I-880 corridor", "Six to eight indoor courts in a building with 26 ft or more clear height", "About $3.5M to $4.1M", "Funding in the US; permit path; contractor quote"],
    ["STEP 3", "More clubs", "Later", "Company-owned or franchised once a US club has audited results", "To be set", "Counsel-cleared structure"],
  ];
  s.addShape(pres.shapes.LINE, { x: M + 0.3, y: 2.12, w: W - 2 * M - 0.6, h: 0, line: { color: C.accent6, width: 2 }, objectName: "Timeline" });
  stg.forEach((g, i) => {
    const x = M + i * 3.07, w = 2.9;
    s.addShape(pres.shapes.OVAL, { x: x + 0.02, y: 1.97, w: 0.3, h: 0.3, fill: { color: i === 3 ? C.accent6 : C.text1 }, line: { color: C.background1, width: 2 }, objectName: "Timeline dot" });
    T(s, g[0], { x: x + 0.45, y: 1.78, w: 2, h: 0.26, fontSize: 11, bold: true, color: C.accent4, charSpacing: 2 });
    card(s, x, 2.5, w, 3.75, i === 1 ? C.accent5 : C.background2, "Stage card " + i);
    T(s, g[1], { x: x + 0.22, y: 2.65, w: w - 0.44, h: 0.42, fontSize: 20, bold: true, fontFace: THEME.headFontFace });
    T(s, g[2], { x: x + 0.22, y: 3.08, w: w - 0.44, h: 0.3, fontSize: 12, color: C.accent3 });
    T(s, g[3], { x: x + 0.22, y: 3.45, w: w - 0.44, h: 0.95, fontSize: 13, color: C.text1 });
    T(s, "CAPITAL", { x: x + 0.22, y: 4.45, w: w - 0.44, h: 0.22, fontSize: 10, bold: true, color: C.accent3, charSpacing: 2 });
    T(s, g[4], { x: x + 0.22, y: 4.67, w: w - 0.44, h: 0.35, fontSize: 16, bold: true, color: C.text1 });
    T(s, "GATE TO NEXT STEP", { x: x + 0.22, y: 5.12, w: w - 0.44, h: 0.22, fontSize: 10, bold: true, color: C.accent3, charSpacing: 2 });
    T(s, g[5], { x: x + 0.22, y: 5.34, w: w - 0.44, h: 0.8, fontSize: 12, color: C.text1 });
  });
  source(s, "Dates are indicative. Capital figures are estimates from the project model. Livermore and Dublin score highest in our site model; 20 building leads are in the site shortlist, none yet confirmed with a broker.");
  s.addNotes("Step 1 is highlighted because it is the first money at risk in the US. It needs a host club; none has been approached. Lease-to-opening for an indoor conversion is estimated at 9 to 15 months, and most cities need a conditional use permit. Dublin is the only city confirmed to allow indoor recreation in industrial zones without a full hearing.");

  // ============ 12. Partnership
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Plan" });
  s.addText("A partnership that puts both sides on the same profit line", { placeholder: "title" });
  card(s, M, 1.85, 3.6, 3.3, C.background2, "SR Padel brings");
  T(s, [{ text: "SR Padel brings", options: { bold: true, fontSize: 17, fontFace: THEME.headFontFace, breakLine: true, paraSpaceAfter: 8 } },
    { text: "Brand and identity", options: { bullet: true, breakLine: true } }, { text: "Academy curriculum and coaches", options: { bullet: true, breakLine: true } },
    { text: "Operating know-how from 19 locations", options: { bullet: true, breakLine: true } }, { text: "Capital, if and when you choose", options: { bullet: true } }],
    { x: M + 0.22, y: 2.0, w: 3.2, h: 3.0, fontSize: 14, paraSpaceAfter: 5 });
  card(s, 9.13, 1.85, 3.6, 3.3, C.background2, "US partner brings");
  T(s, [{ text: "The US partner brings", options: { bold: true, fontSize: 17, fontFace: THEME.headFontFace, breakLine: true, paraSpaceAfter: 8 } },
    { text: "Full-time execution in the Bay Area", options: { bullet: true, breakLine: true } }, { text: "Host, site, permits and launch", options: { bullet: true, breakLine: true } },
    { text: "The AI operating layer", options: { bullet: true, breakLine: true } }, { text: "US investors alongside you", options: { bullet: true } }],
    { x: 9.35, y: 2.0, w: 3.2, h: 3.0, fontSize: 14, paraSpaceAfter: 5 });
  card(s, 4.55, 1.85, 4.23, 3.3, C.text1, "JV card");
  T(s, "SR Padel USA", { x: 4.75, y: 2.05, w: 3.83, h: 0.5, fontSize: 24, bold: true, color: C.background1, fontFace: THEME.headFontFace, align: "center" });
  T(s, "A joint-venture operating company", { x: 4.75, y: 2.58, w: 3.83, h: 0.3, fontSize: 13, color: C.accent1, align: "center" });
  T(s, [{ text: "Brand licensed with no fee; your return is equity", options: { bullet: true, breakLine: true } }, { text: "Partner equity vests with milestones", options: { bullet: true, breakLine: true } }, { text: "Decision rights, deadlock and exit agreed up front", options: { bullet: true } }],
    { x: 4.8, y: 3.05, w: 3.75, h: 1.95, fontSize: 13, color: C.background1, paraSpaceAfter: 6 });
  s.addShape(pres.shapes.LINE, { x: 4.22, y: 3.5, w: 0.3, h: 0, line: { color: C.accent3, width: 1.25, endArrowType: "triangle" }, objectName: "Arrow left" });
  s.addShape(pres.shapes.LINE, { x: 8.81, y: 3.5, w: 0.3, h: 0, line: { color: C.accent3, width: 1.25, beginArrowType: "triangle" }, objectName: "Arrow right" });
  T(s, [
    { text: "Why this shape. ", options: { bold: true } }, { text: "A licence with fees would very likely count as a franchise in California. A master franchise is premature before a US club has results. The step 0 pilot is a separate contract at a normal price. ", options: {} },
    { text: "Every term here is open to negotiation.", options: { bold: true } },
  ], { x: M, y: 5.35, w: W - 2 * M, h: 1.0, fontSize: 13, color: C.text2 });
  source(s, "Not legal advice. Structure to be reviewed by US franchise, tax and immigration counsel. Alternative: a US company wholly owned by SR Padel, managed by the US partner for a fee and profit share.");
  s.addNotes("Six structures were compared in the research: joint venture, master franchise, area development, US subsidiary, licence, management agreement. The joint venture fits best for a first club where you bring brand and possibly capital and the US side brings execution. One constraint to know: US small-business loans are closed to any company with foreign ownership since March 2026, so debt cannot be assumed.");

  // ============ 13. Risks
  s = pres.addSlide({ masterName: "Content", sectionTitle: "Plan" });
  s.addText("What could go wrong, and what must be true before capital is committed", { placeholder: "title" });
  T(s, "LARGEST RISKS", { x: M, y: 1.75, w: 5.8, h: 0.3, fontSize: 11, bold: true, color: C.accent3, charSpacing: 2 });
  const risks = [["25", "Too little capital and no cheap debt"], ["16", "Fit-out overrun and permit delay"], ["16", "Funded local competitors, led by Bay Padel"], ["15", "Utilisation ramps slower than break-even"], ["12", "Moving capital out of Egypt"]];
  risks.forEach((r, i) => {
    const y = 2.15 + i * 0.82;
    card(s, M, y, 5.8, 0.7, C.background2, "Risk row");
    s.addShape(pres.shapes.OVAL, { x: M + 0.15, y: y + 0.1, w: 0.5, h: 0.5, fill: { color: C.text1 }, line: { type: "none" }, objectName: "Risk score disc" });
    T(s, r[0], { x: M + 0.15, y: y + 0.1, w: 0.5, h: 0.5, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle" });
    T(s, r[1], { x: M + 0.85, y, w: 4.8, h: 0.7, fontSize: 14, valign: "middle" });
  });
  T(s, "CONDITIONS BEFORE A FLAGSHIP IS FUNDED", { x: 6.9, y: 1.75, w: 5.8, h: 0.3, fontSize: 11, bold: true, color: C.accent3, charSpacing: 2 });
  const gates = ["Funding committed and held in a US account", "Structure cleared by franchise, tax and immigration counsel", "A building with 26 ft or more clear height and a permit path", "A contractor's estimate and three court quotes within budget", "A paid founding-member waitlist of 300 to 400"];
  gates.forEach((g, i) => {
    const y = 2.15 + i * 0.82;
    s.addShape(pres.shapes.OVAL, { x: 6.9, y: y + 0.15, w: 0.4, h: 0.4, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "Gate number disc" });
    T(s, String(i + 1), { x: 6.9, y: y + 0.15, w: 0.4, h: 0.4, fontSize: 13, bold: true, color: C.text1, align: "center", valign: "middle" });
    T(s, g, { x: 7.5, y, w: 5.2, h: 0.7, fontSize: 14, valign: "middle" });
  });
  source(s, "Risk score = impact x likelihood, each 1 to 5 (analyst judgement). The staged entry defers the lease and the conversion, which addresses risks one, two and four. Ten risks and ten conditions are in the market report.");
  s.addNotes("We lead with risk scores so you can see we have looked for reasons this fails. The waitlist threshold is an analyst starting point. The Egypt capital risk is not verified; we would need to hear from you how you would fund a US commitment, if at all.");

  // ============ 14. Close
  pres.addSection({ title: "Next step" });
  s = pres.addSlide({ masterName: "Dark", sectionTitle: "Next step" });
  s.addText("Who is proposing this, and what we ask of you", { placeholder: "title" });
  T(s, "Ali Moslli", { x: M, y: 1.85, w: 5.6, h: 0.6, fontSize: 30, bold: true, color: C.accent1, fontFace: THEME.headFontFace });
  T(s, [
    { text: "Based between San Francisco and Cairo; raised in Cairo, fluent in Arabic and English", options: { bullet: true, breakLine: true } },
    { text: "Finance student, transferring to UC Berkeley", options: { bullet: true, breakLine: true } },
    { text: "Three years playing padel, at intermediate level", options: { bullet: true, breakLine: true } },
    { text: "Builds with AI: agent workflows, apps and software products, and fine-tuned open-source models", options: { bullet: true, breakLine: true } },
    { text: "Premium retail at Ralph Lauren; operations in a family manufacturing business in Cairo", options: { bullet: true } },
  ], { x: M, y: 2.6, w: 5.6, h: 3.5, fontSize: 15, color: C.background1, paraSpaceAfter: 9 });
  card(s, 6.9, 1.85, 5.83, 4.4, C.background1, "Ask card");
  T(s, "THE ASK", { x: 7.2, y: 2.08, w: 5.2, h: 0.3, fontSize: 11, bold: true, color: C.accent4, charSpacing: 2 });
  T(s, "A 45-minute call in January", { x: 7.2, y: 2.4, w: 5.2, h: 0.6, fontSize: 26, bold: true, color: C.text1, fontFace: THEME.headFontFace });
  T(s, [
    { text: "Correct what we have wrong about SR Padel", options: { bullet: { type: "number" }, breakLine: true } },
    { text: "Choose one club for the 90-day automation pilot", options: { bullet: { type: "number" }, breakLine: true } },
    { text: "Agree what a good result would look like", options: { bullet: { type: "number" } } },
  ], { x: 7.2, y: 3.15, w: 5.2, h: 1.7, fontSize: 15, color: C.text1, paraSpaceAfter: 8 });
  T(s, "No commitment to the United States is asked for at this stage.", { x: 7.2, y: 4.95, w: 5.2, h: 0.4, fontSize: 13, bold: true, color: C.accent4 });
  T(s, "alimoslli5@gmail.com", { x: 7.2, y: 5.5, w: 5.2, h: 0.4, fontSize: 15, color: C.text1 });
  source(s, "Supporting files: financial model, market intelligence report, source register (286 sources) and Bay Area site shortlist. All projections are illustrative.", true);
  s.addNotes("Close on the small ask. The pilot stands on its own even if the US plan goes no further. Offer to send the supporting files after the call.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("written", OUT);
})();
