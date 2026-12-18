"use strict";
/* Main Threads – shop dashboard client. All figures come from the local server (KPI engine + accounting closes). */
const S = { cat: [], byId: {}, views: [], results: {}, log: [], folders: {}, month: null, quarter: null, mode: "month", tab: "overview",
  openRows: new Set(), allFilter: { q: "", cat: "", group: "", status: "" }, dataFilter: { level: "", period: "" }, printed: null };
const $ = (sel, el = document) => el.querySelector(sel);
const { esc, fmt, diffText, monthName, longMonth } = MT;
const FIXED_TABS = [
  { id: "all", name: "All 67 KPIs" },
  { id: "products", name: "Products & campaigns" },
  { id: "data", name: "Data & validation" },
];
const when = iso => iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "–";

/* ---------- data helpers ---------- */
const monthsAvail = () => Object.keys(S.results.months || {}).filter(p => ["published", "retained"].includes(S.results.months[p].status)).sort();
const kpiAt = (id, p) => (S.results.months?.[p]?.kpis || {})[id];
const val = (id, p) => { const k = kpiAt(id, p); return k && k.status === "ok" ? k.value : null; };
const prevOf = p => { const d = new Date(+p.slice(0, 4), +p.slice(5, 7) - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const trendPeriods = p => monthsAvail().filter(x => x <= p).slice(-6);
/* quarters: values come only from the engine's quarterly results, never added up here */
const QS = () => S.results.quarters || {};
const quartersAvail = () => Object.keys(QS()).filter(q => ["published", "retained"].includes(QS()[q].status)).sort();
const qName = q => q ? `Q${q.slice(-1)} ${q.slice(0, 4)}` : "";
const qSpan = q => { const ms = QS()[q]?.months || []; return ms.length ? `${MT.longMonth(ms[0]).split(" ")[0]} to ${MT.longMonth(ms[ms.length - 1])}` : ""; };
const qLong = q => q ? `${qName(q)}, ${qSpan(q)}` : "";
const prevQ = q => { let y = +q.slice(0, 4), n = +q.slice(-1) - 1; if (!n) { n = 4; y--; } return `${y}-Q${n}`; };
const quarterOfMonth = p => p ? `${p.slice(0, 4)}-Q${Math.ceil(+p.slice(5, 7) / 3)}` : null;
const qKpi = (id, q) => (QS()[q]?.kpis || {})[id];
const isQ = () => S.mode === "quarter";
const cur = () => isQ() ? S.quarter : S.month;
const kAt = (id, p) => isQ() ? qKpi(id, p) : kpiAt(id, p);
const vAt = (id, p) => { const k = kAt(id, p); return k && k.status === "ok" ? k.value : null; };
const prevP = p => isQ() ? prevQ(p) : prevOf(p);
const pName = p => isQ() ? qName(p) : monthName(p);
const pLong = p => isQ() ? qLong(p) : longMonth(p);
const unitWord = () => isQ() ? "quarter" : "month";
const tKey = id => isQ() ? `${id}|quarter` : id;
const lastMonthOf = q => { const ms = QS()[q]?.months || []; return ms[ms.length - 1]; };
const catColor = c => MT.CAT_COLORS[c] || MT.C.ink;
function gapInfo(v, t, dir) {
  if (v === null || v === undefined || t === null || t === undefined) return null;
  const d = v - t, word = Math.abs(d) < 1e-12 ? "on target" : d > 0 ? "above target" : "below target";
  const cls = dir === "neutral" ? "neutral" : (dir === "higher" ? d >= 0 : d <= 0) ? "good" : "bad";
  return { d, cls, word };
}
function changeChip(id, p) {
  const c = S.byId[id], now = vAt(id, p), before = vAt(id, prevP(p));
  if (now === null || before === null) return `<span class="delta neutral">no previous ${unitWord()}</span>`;
  const d = now - before, dir = c.direction;
  const cls = Math.abs(d) < 1e-9 || dir === "neutral" ? "neutral" : (dir === "higher" ? d > 0 : d < 0) ? "good" : "bad";
  const arrow = d > 0 ? "▲" : d < 0 ? "▼" : "■";
  const relOk = c.unit !== "%" && Math.abs(before) > 1e-9 && Math.sign(now) === Math.sign(before) && Math.abs(d / before) <= 1;
  const rel = relOk ? ` (${d > 0 ? "+" : "−"}${Math.abs(d / Math.abs(before) * 100).toFixed(1)} %)` : "";
  return `<span class="delta ${cls}"><span aria-hidden="true">${arrow}</span> ${esc(diffText(d, c.unit))}${rel} <span class="sr">compared with ${pName(prevP(p))}</span></span>`;
}

/* ---------- server ---------- */
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch (e) { } throw new Error(m); }
  return r.json();
}
async function load(keepMonth = true) {
  const st = await api("/api/state");
  S.cat = st.catalogue || []; S.byId = Object.fromEntries(S.cat.map(c => [c.id, c]));
  S.views = st.views; S.results = st.results || {}; S.log = st.log || []; S.folders = st.folders;
  const avail = monthsAvail();
  if (!keepMonth || !avail.includes(S.month)) S.month = S.results.latest_valid || avail[avail.length - 1] || null;
  const qa = quartersAvail();
  if (!keepMonth || !qa.includes(S.quarter)) S.quarter = qa.includes(quarterOfMonth(S.month)) ? quarterOfMonth(S.month) : (S.results.latest_valid_quarter || qa[qa.length - 1] || null);
  if (!qa.length) S.mode = "month";
  if (!S.views.find(v => v.id === S.tab) && !FIXED_TABS.find(t => t.id === S.tab)) S.tab = "overview";
  render();
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 3600); }

/* ---------- chrome ---------- */
function render() { renderMode(); renderStatus(); renderMonth(); renderTabs(); renderBanners(); renderView(); }
function renderStatus() {
  const r = S.results, pill = $("#data-pill"), st = $("#status-text"), dots = $("#month-dots");
  if (!r.refreshed_at) { pill.textContent = "No data yet"; st.textContent = "Click Refresh data to read the monthly files."; dots.innerHTML = ""; return; }
  const s = r.summary, total = (r.periods || []).length;
  dots.innerHTML = (r.periods || []).map(p => `<i class="${r.months[p].status}" title="${monthName(p)}: ${r.months[p].status}"></i>`).join("");
  pill.textContent = s.errors ? `${s.errors} validation error${s.errors > 1 ? "s" : ""}, ${s.published} of ${total} months validated` : `${s.published} of ${total} months validated`;
  const qa = quartersAvail(), qt = Object.keys(QS()).length;
  if (qt) pill.textContent += `, ${Object.values(QS()).filter(q => q.status === "published").length} of ${qt} quarters`;
  st.textContent = isQ() ? `Last refresh ${when(r.refreshed_at)}. Latest validated quarter: ${qName(r.latest_valid_quarter) || "none"}.`
    : `Last refresh ${when(r.refreshed_at)}. Latest validated month: ${monthName(r.latest_valid) || "none"}.`;
  if (window.MT_STATIC) {
    $("#refresh").hidden = true;
    st.textContent = `Review copy (read-only): figures from the refresh of ${when(r.refreshed_at)}. Tabs you create are saved in this browser only.`;
  }
}
function renderMode() {
  const has = quartersAvail().length > 0;
  document.querySelectorAll(".mode-switch button").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)); if (b.dataset.mode === "quarter") b.disabled = !has; });
}
function setMode(m) {
  if (m === S.mode || (m === "quarter" && !quartersAvail().length)) return;
  if (m === "quarter") { const q = quarterOfMonth(S.month); if (quartersAvail().includes(q)) S.quarter = q; }
  else { const lm = lastMonthOf(S.quarter); if (monthsAvail().includes(lm) && quarterOfMonth(S.month) !== S.quarter) S.month = lm; }
  S.mode = m; S.printed = null; render();
}
function renderMonth() {
  const sel = $("#month");
  $("#period-label").textContent = isQ() ? "Reporting quarter" : "Reporting month";
  $("#prev-month").setAttribute("aria-label", `Previous ${unitWord()}`); $("#next-month").setAttribute("aria-label", `Next ${unitWord()}`);
  if (isQ()) {
    const qa = quartersAvail();
    sel.innerHTML = qa.slice().reverse().map(q => { const tag = q === S.results.latest_valid_quarter ? " · latest" : QS()[q].status === "retained" ? " · previous result" : "";
      return `<option value="${q}" ${q === S.quarter ? "selected" : ""}>${qName(q)} · ${esc(QS()[q].label || "")}${tag}</option>`; }).join("");
    sel.disabled = !qa.length; const i = qa.indexOf(S.quarter);
    $("#prev-month").disabled = i <= 0; $("#next-month").disabled = i < 0 || i >= qa.length - 1; return;
  }
  const avail = monthsAvail();
  sel.innerHTML = avail.length ? avail.slice().reverse().map(p => {
    const m = S.results.months[p];
    const tag = p === S.results.latest_valid ? " · latest" : m.status === "retained" ? " · previous result" : "";
    return `<option value="${p}" ${p === S.month ? "selected" : ""}>${longMonth(p)}${tag}</option>`;
  }).join("") : `<option>No validated month</option>`;
  sel.disabled = !avail.length;
  const i = avail.indexOf(S.month);
  $("#prev-month").disabled = i <= 0; $("#next-month").disabled = i < 0 || i >= avail.length - 1;
}
function allTabs() { return [...S.views.map(v => ({ id: v.id, name: v.name, view: v })), ...FIXED_TABS]; }
function renderTabs() {
  const nav = $("#tabs");
  nav.innerHTML = S.views.map(v => tabBtn(v.id, v.name)).join("") + FIXED_TABS.map(t => tabBtn(t.id, t.name)).join("");
  nav.querySelector(`[data-id="${FIXED_TABS[0].id}"]`).classList.add("first-fixed");
  nav.querySelectorAll("[role=tab]").forEach(b => b.onclick = () => { S.tab = b.dataset.id; renderTabs(); renderBanners(); renderView(); });
  nav.onkeydown = e => {
    const tabs = [...nav.querySelectorAll("[role=tab]")], i = tabs.indexOf(document.activeElement);
    if (i < 0 || !["ArrowRight", "ArrowLeft"].includes(e.key)) return;
    const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); n.click();
  };
}
const tabBtn = (id, name) => { const s = id === S.tab; return `<button role="tab" type="button" class="tab" id="tab-${esc(id)}" data-id="${esc(id)}" aria-selected="${s}" aria-controls="view" tabindex="${s ? 0 : -1}">${esc(name)}</button>`; };
function retainedText(m) {
  const cause = m.retained_cause === "not supplied" ? "could not find this month's files" : "found an error in this month's files";
  return `The refresh on ${when(m.last_checked_at)} ${cause}. The figures shown were accepted on ${when(m.published_at)} and have not been refreshed.`;
}
function renderBanners() {
  const b = [], r = S.results;
  if (!r.refreshed_at) b.push(["info", "<p><b>Start here.</b> Put the released accounting folders and the monthly Management workbooks into the data folders, then click <b>Refresh data</b>.</p>"]);
  else {
    const errs = (r.issues || []).filter(i => i.level === "ERROR");
    if (errs.length) {
      const months = [...new Set(errs.map(e => e.period).filter(Boolean))].sort().map(monthName).join(", ");
      b.push(["err", `<p><b>Misprint: ${errs.length} validation error${errs.length > 1 ? "s" : ""} in ${months || "the files"}.</b> Those figures were not published; invalid numbers are never shown as new results.</p><p><button class="linkish" type="button" data-goto="data">See exactly what to fix</button></p>`]);
    }
    const qq = isQ() ? QS()[S.quarter] : null;
    if (qq?.status === "retained") b.push(["warn", `<p><b>${qName(S.quarter)} shows a previous result.</b> A month in this quarter did not pass the latest refresh, so the quarter figures accepted on ${when(qq.published_at)} are shown and have not been refreshed.</p>`]);
    const m = isQ() ? null : r.months?.[S.month];
    if (m?.status === "retained") b.push(["warn", `<p><b>${longMonth(S.month)} shows a previous result.</b> ${esc(retainedText(m))}</p>`]);
    else if (m?.unchanged_since_previous_refresh && S.tab === "data") b.push(["info", `<p>${longMonth(S.month)}: the input files have not changed, so these are the same figures first published on ${when(m.published_at)}.</p>`]);
  }
  $("#banners").innerHTML = b.map(([c, h]) => `<div class="banner ${c}">${h}</div>`).join("");
  $("#banners").querySelectorAll("[data-goto]").forEach(x => x.onclick = () => { S.tab = x.dataset.goto; render(); });
}
function renderView() {
  const t = allTabs().find(t => t.id === S.tab) || allTabs()[0];
  $("#export").hidden = S.tab === "data" || S.tab === "products";
  document.title = `${t.name} – Main Threads`;
  const el = $("#view");
  el.setAttribute("aria-labelledby", "tab-" + t.id);
  if (!cur() && S.tab !== "data") { el.innerHTML = `<div class="empty"><h1>Nothing on the press yet</h1><p>Click <b>Refresh data</b>. If a month fails validation, open <b>Data &amp; validation</b> to see which file and row to fix.</p></div>`; return; }
  if (t.view && t.view.id === "overview") (isQ() ? renderOverviewQ : renderOverview)(el, t.view);
  else if (t.view) renderSaved(el, t.view);
  else if (t.id === "all") renderAll(el);
  else if (t.id === "products") (isQ() ? renderProductsQ : renderProducts)(el);
  else renderData(el);
  el.querySelectorAll(".month-hit").forEach(h => h.addEventListener("click", () => openMonth(h.dataset.month)));
  el.querySelectorAll(".quarter-hit").forEach(h => h.addEventListener("click", () => setPeriod(h.dataset.quarter)));
  el.querySelectorAll("[data-open-month]").forEach(h => h.addEventListener("click", () => openMonth(h.dataset.openMonth)));
}
function setMonth(p) { if (!monthsAvail().includes(p)) return; S.month = p; renderMonth(); renderBanners(); renderView(); }
function setQuarter(q) { if (!quartersAvail().includes(q)) return; S.quarter = q; renderMonth(); renderBanners(); renderView(); }
const setPeriod = p => isQ() ? setQuarter(p) : setMonth(p);
function openMonth(p) { if (!monthsAvail().includes(p)) return; S.month = p; if (isQ()) { S.mode = "month"; S.printed = null; render(); toast(`Showing ${longMonth(p)}. Switch back with Quarter at the top.`); } else setMonth(p); }

/* ---------- overview ---------- */
function insights(p) {
  const ids = ["net_revenue", "orders", "ad_spend", "roas", "cm2", "cash", "new_customers", "aov", "refund_rate", "inventory_days", "cac", "operating_cashflow"];
  const prev = prevP(p), out = [];
  ids.forEach(id => {
    const c = S.byId[id]; if (!c) return;
    const a = vAt(id, p), b = vAt(id, prev);
    if (a === null || b === null || Math.abs(b) < 1e-9) return;
    const rel = (a - b) / Math.abs(b);
    out.push({ id, c, a, b, rel, score: Math.abs(rel) });
  });
  out.sort((x, y) => y.score - x.score);
  return out.slice(0, 3).map(o => {
    const up = o.a > o.b, dir = o.c.direction;
    const cls = dir === "neutral" ? "neutral" : (dir === "higher" ? up : !up) ? "good" : "bad";
    const verb = up ? "rose" : "fell";
    const crossed = Math.sign(o.a) !== Math.sign(o.b) || Math.abs(o.rel) > 1;
    const how = o.c.unit === "%" ? `by ${Math.abs((o.a - o.b) * 100).toFixed(1)} percentage points`
      : crossed ? `by ${fmt(Math.abs(o.a - o.b), o.c.unit)}` : `${Math.abs(o.rel * 100).toFixed(0)} %`;
    return `<li><b>${esc(o.c.name)}</b> ${verb} ${esc(how)} to <b>${esc(fmt(o.a, o.c.unit))}</b>. <span class="delta ${cls}">${cls === "good" ? "good news" : cls === "bad" ? "watch this" : "for information"}</span></li>`;
  });
}
function waterfallRows(stmt) {
  const by = Object.fromEntries((stmt || []).map(s => [s.id, s.amount || 0]));
  const sum = ids => ids.reduce((s, i) => s + (by[i] || 0), 0);
  const rows = [
    { label: "Net revenue", amount: by.NET_REVENUE, type: "total" },
    { label: "Garments (cost of goods)", amount: by["5000"], type: "step" },
    { label: "Printing, packaging, freight", amount: by["5100"], type: "step" },
    { label: "Carrier shipping", amount: by["5200"], type: "step" },
    { label: "Stock losses", amount: by["5300"], type: "step" },
    { label: "Gross profit", amount: by.GROSS_PROFIT, type: "subtotal" },
    { label: "Salary", amount: by["6000"], type: "step" },
    { label: "Advertising", amount: by["6120"], type: "step", highlight: true },
    { label: "Payment fees", amount: by["6100"], type: "step" },
    { label: "Rent, software, other", amount: sum(["6110", "6130", "6140", "6150", "6160", "6170", "6180"]), type: "step" },
    { label: "Depreciation", amount: by["6200"], type: "step" },
    { label: "Operating profit", amount: by.OPERATING_PROFIT, type: "subtotal" },
    { label: "Interest and tax", amount: sum(["7000", "8000"]), type: "step" },
    { label: "Net profit", amount: by.NET_PROFIT, type: "subtotal" },
  ];
  return rows.filter(r => r.amount !== undefined && (r.type !== "step" || Math.abs(r.amount) >= 0.005));
}
function renderOverview(el, view) {
  const p = S.month, m = S.results.months[p], months = monthsAvail();
  const big = (id, color) => { const c = S.byId[id]; const k = kpiAt(id, p);
    return `<div class="big ${color}"><div class="label">${esc(c.name)}</div><div class="figure">${k?.status === "ok" ? esc(fmt(k.value, c.unit)) : "not available"}</div>${changeChip(id, p)}</div>`; };
  const notes = insights(p);
  const yr = months.map(q => ({ p: q, revenue: val("net_revenue", q), ads: val("ad_spend", q), cm2: val("cm2", q) }));
  const cash = months.map(q => ({ p: q, cash: val("cash", q) }));
  const wf = waterfallRows(m.statement);
  const idx = months.indexOf(p) + 1;
  const printed = S.printed !== p; S.printed = p;
  el.innerHTML = `
  <div class="sheet">${MT.reg("tl")}${MT.reg("tr")}${MT.reg("bl")}${MT.reg("br")}<div class="halftone"></div>
    <div class="hero">
      <div>
        <h1 class="hero-title ${printed ? "print" : ""}">${longMonth(p)}</h1>
        <p class="hero-sub">Month ${idx} of ${months.length} validated months${m.status === "retained" ? ", previous result (not refreshed)" : ""}. The three numbers Max asked about first: what came in, what was left after variable costs and advertising, and the cash in the bank.</p>
        <div class="big3">${big("net_revenue", "cyan")}${big("cm2", "magenta")}${big("cash", "yellow")}</div>
      </div>
      <aside class="notes" aria-labelledby="notes-h"><h2 id="notes-h">Notes from the press</h2>
        ${notes.length ? `<ol>${notes.join("")}</ol><p class="hint" style="margin-top:8px">Largest changes against ${monthName(prevOf(p))} among the headline KPIs.</p>` : `<p>First month of trading, so there is nothing to compare with yet.</p>`}
      </aside>
    </div>
  </div>
  <div class="grid2">
    <section class="panel chart" aria-labelledby="wf-h"><h2 id="wf-h">Where ${MT.monthName(p)}'s revenue went</h2>
      <p class="hint">From the released Income Statement. Pink bars are costs; advertising is highlighted.</p>${MT.waterfall(wf)}
      ${tableDetails("Show the statement lines", ["Line", "Amount"], wf.map(r => [r.label, fmt(r.amount, "EUR", { precise: true })]))}</section>
    <section class="panel chart" aria-labelledby="yr-h"><h2 id="yr-h">The first year, month by month</h2>
      <p class="hint">Click a month to open it. The yellow band is the month you are viewing.</p>${MT.yearChart(yr, p)}
      <ul class="legend"><li><i style="background:${MT.C.cyan}"></i>Net revenue</li><li><i style="background:${MT.C.magenta}"></i>Advertising</li><li><i class="line" style="background:${MT.C.ink}"></i>Contribution after advertising (CM2)</li></ul>
      ${tableDetails("Show the numbers", ["Month", "Net revenue", "Advertising", "CM2"], yr.map(r => [monthName(r.p), fmt(r.revenue, "EUR"), fmt(r.ads, "EUR"), fmt(r.cm2, "EUR")]))}</section>
  </div>
  <section class="panel chart" aria-labelledby="cash-h"><h2 id="cash-h">Cash in the bank</h2>
    <p class="hint">Closing balance of the bank account at each month end. Payments still with Shopify are not counted as cash.</p>${MT.cashChart(cash, p)}
    ${tableDetails("Show the numbers", ["Month", "Closing cash"], cash.map(r => [monthName(r.p), fmt(r.cash, "EUR")]))}</section>
  <div class="section-head"><h2>Headline KPIs</h2><p class="hint">Each tag shows the month, unit and evidence group; open the care label for the definition.</p></div>
  ${managePanel(view)}
  ${rack(view)}`;
  wireManage(el, view);
}
function renderOverviewQ(el, view) {
  const q = S.quarter, qq = QS()[q], qa = quartersAvail(), idx = qa.indexOf(q) + 1;
  const big = (id, color) => { const c = S.byId[id], k = qKpi(id, q);
    return `<div class="big ${color}"><div class="label">${esc(c.name)}</div><div class="figure">${k?.status === "ok" ? esc(fmt(k.value, c.unit)) : "not available"}</div>${changeChip(id, q)}<p class="method">${esc(k?.method || "")}</p></div>`; };
  const notes = insights(q);
  const four = qa.map(x => ({ p: x, revenue: vAt("net_revenue", x), ads: vAt("ad_spend", x), cm2: vAt("cm2", x) }));
  const ms = (qq.months || []).filter(m => monthsAvail().includes(m));
  const inside = ms.map(m => ({ p: m, revenue: val("net_revenue", m), ads: val("ad_spend", m), cm2: val("cm2", m) }));
  const cash = monthsAvail().map(m => ({ p: m, cash: val("cash", m) }));
  const printed = S.printed !== q; S.printed = q;
  const qopt = { label: qName, name: qName, hit: "quarter", sub: x => QS()[x]?.label || "" };
  el.innerHTML = `
  <div class="sheet">${MT.reg("tl")}${MT.reg("tr")}${MT.reg("bl")}${MT.reg("br")}<div class="halftone"></div>
    <div class="hero">
      <div>
        <h1 class="hero-title ${printed ? "print" : ""}">${qName(q)}</h1>
        <p class="hero-sub">${esc(qSpan(q))}: quarter ${idx} of ${qa.length} validated quarters${qq.status === "retained" ? ", previous result (not refreshed)" : ""}. Quarter figures come straight from the KPI engine's quarterly results. Amounts are the three months added up, ratios are recalculated from the quarter's totals, and cash is the balance at quarter end.</p>
        <div class="big3">${big("net_revenue", "cyan")}${big("cm2", "magenta")}${big("cash", "yellow")}</div>
      </div>
      <aside class="notes" aria-labelledby="notes-h"><h2 id="notes-h">Notes from the press</h2>
        ${notes.length ? `<ol>${notes.join("")}</ol><p class="hint" style="margin-top:8px">Largest changes against ${qName(prevQ(q))} among the headline KPIs.</p>` : `<p>First quarter of trading, so there is nothing to compare with yet.</p>`}
      </aside>
    </div>
  </div>
  <div class="grid2">
    <section class="panel chart" aria-labelledby="q4-h"><h2 id="q4-h">The year, quarter by quarter</h2>
      <p class="hint">Click a quarter to open it. The yellow band is the quarter you are viewing.</p>${MT.yearChart(four, q, qopt)}
      <ul class="legend"><li><i style="background:${MT.C.cyan}"></i>Net revenue</li><li><i style="background:${MT.C.magenta}"></i>Advertising</li><li><i class="line" style="background:${MT.C.ink}"></i>Contribution after advertising (CM2)</li></ul>
      ${tableDetails("Show the numbers", ["Quarter", "Net revenue", "Advertising", "CM2"], four.map(r => [qName(r.p), fmt(r.revenue, "EUR"), fmt(r.ads, "EUR"), fmt(r.cm2, "EUR")]))}</section>
    <section class="panel chart" aria-labelledby="in-h"><h2 id="in-h">Inside ${qName(q)}, month by month</h2>
      <p class="hint">The three monthly closes behind the quarter. Click a month to open it in the month view.</p>${MT.yearChart(inside, null)}
      <ul class="legend"><li><i style="background:${MT.C.cyan}"></i>Net revenue</li><li><i style="background:${MT.C.magenta}"></i>Advertising</li><li><i class="line" style="background:${MT.C.ink}"></i>CM2</li></ul>
      ${tableDetails("Show the numbers", ["Month", "Net revenue", "Advertising", "CM2"], inside.map(r => [monthName(r.p), fmt(r.revenue, "EUR"), fmt(r.ads, "EUR"), fmt(r.cm2, "EUR")]))}</section>
  </div>
  <section class="panel chart" aria-labelledby="cash-h"><h2 id="cash-h">Cash in the bank</h2>
    <p class="hint">Closing balance at each month end. The highlighted month is the end of ${qName(q)}, which is the quarter's cash figure.</p>${MT.cashChart(cash, lastMonthOf(q))}
    ${tableDetails("Show the numbers", ["Month", "Closing cash"], cash.map(r => [monthName(r.p), fmt(r.cash, "EUR")]))}</section>
  <div class="section-head"><h2>Headline KPIs for ${qName(q)}</h2><p class="hint">Quarter values with the change from the previous quarter. The small trend line stays monthly; open a tag for the three months behind the quarter.</p></div>
  ${managePanel(view)}
  ${rack(view)}`;
  wireManage(el, view);
}
function tableDetails(summary, head, rows) {
  return `<details class="data-table"><summary>${esc(summary)}</summary><div class="table-wrap"><table class="grid"><thead><tr>${head.map((h, i) => `<th scope="col" class="${i ? "r" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => i ? `<td class="r">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
}

/* ---------- saved tabs ---------- */
function renderSaved(el, view) {
  el.innerHTML = `<div class="section-head" style="margin-top:6px"><h1>${esc(view.name)}</h1><p class="hint">${esc(pLong(cur()))}. Targets are Max's plans, not historical facts${isQ() ? "; quarterly targets are kept separate from monthly ones" : ""}.</p></div>${managePanel(view)}${rack(view)}`;
  wireManage(el, view);
}
function rack(view) {
  const kpis = view.kpis.filter(k => S.byId[k]);
  if (!kpis.length) return `<div class="empty"><h2>No tags on this rack yet</h2><p>Open <b>Edit KPIs and targets</b> above and tick the KPIs you want to follow.</p></div>`;
  return `<h2 class="sr">KPIs for ${esc(pLong(cur()))}</h2><div class="rack">${kpis.map(k => tag(k, view)).join("")}</div>`;
}
function tag(id, view) {
  const c = S.byId[id], p = cur(), k = kAt(id, p) || { status: "na", reason: `No result for this ${unitWord()}.` };
  const t = view.targets?.[tKey(id)] || {}, tv = (t.value === undefined || t.value === null) ? null : t.value;
  const pk = kAt(id, prevP(p)), g = k.status === "ok" ? gapInfo(k.value, tv, c.direction) : null;
  const periods = trendPeriods(isQ() ? lastMonthOf(p) : p), pts = periods.map(q => ({ p: q, v: val(id, q) }));
  const lineTarget = isQ() ? null : tv;
  let seam = "";
  if (g && k.value !== null && tv) {
    const ratio = Math.max(0, Math.min(1.25, k.value / tv)), mark = 1 / 1.25 * 100;
    seam = `<div class="seam" aria-hidden="true"><span class="${g.cls === "bad" ? "bad" : ""}" style="width:${(ratio / 1.25 * 100).toFixed(1)}%"></span><b style="left:${mark}%"></b></div>`;
  }
  const trendRows = isQ() ? (QS()[p]?.months || []).map(m => { const x = kpiAt(id, m);
    return `<tr><td>${monthName(m)}</td><td>${x?.status === "ok" ? esc(fmt(x.value, c.unit)) : "not available"}</td></tr>`; }).join("") : periods.map(q => { const x = kpiAt(id, q), gg = x?.status === "ok" ? gapInfo(x.value, tv, c.direction) : null;
    return `<tr><td>${monthName(q)}</td><td>${x?.status === "ok" ? esc(fmt(x.value, c.unit)) : "not available"}</td><td>${tv === null ? "–" : esc(fmt(tv, c.unit))}</td><td>${gg ? esc(diffText(gg.d, c.unit)) : "–"}</td></tr>`; }).join("");
  return `<article class="tag" style="--c:${catColor(c.category)}" aria-labelledby="h-${id}"><span class="stripe" aria-hidden="true"></span>
    <h3 id="h-${id}">${esc(c.name)}</h3>
    <p class="meta">${esc(pName(p))} | ${esc(c.unit)} | ${esc(c.category)} | group ${c.group}</p>
    ${k.status === "ok" ? `<p class="price">${esc(fmt(k.value, c.unit))}</p>` : `<p class="price na">KPI not available</p><p class="na-reason">${esc(k.reason)}</p>`}
    ${isQ() && k.method ? `<p class="method"><b>Quarter:</b> ${esc(k.method)}</p>` : ""}
    <dl><dt>Previous ${unitWord()}</dt><dd>${pk ? (pk.status === "ok" ? esc(fmt(pk.value, c.unit)) : "not available") : "none yet"}</dd>
      <dt>Target${t.deadline ? ` by ${esc(t.deadline)}` : ""}</dt><dd>${tv === null ? "not set" : esc(fmt(tv, c.unit))}</dd>
      ${g ? `<dt>Gap to target</dt><dd class="gap ${g.cls}">${esc(diffText(g.d, c.unit))} ${g.word}</dd>` : ""}
      ${t.owner ? `<dt>Owner</dt><dd>${esc(t.owner)}</dd>` : ""}</dl>
    ${seam}
    <p class="spark-key">Last ${periods.length} month${periods.length > 1 ? "s" : ""}${isQ() ? ", monthly values" : lineTarget === null ? "" : ", dashed line = target"}</p>
    <div class="chart">${MT.spark(pts, lineTarget, c.unit, c.name)}</div>
    ${isQ() ? `<details><summary>Months in this quarter</summary><table><thead><tr><th scope="col">Month</th><th scope="col">Monthly value</th></tr></thead><tbody>${trendRows}</tbody></table></details>`
      : `<details><summary>Trend values</summary><table><thead><tr><th scope="col">Month</th><th scope="col">Actual</th><th scope="col">Target</th><th scope="col">Gap</th></tr></thead><tbody>${trendRows}</tbody></table></details>`}
    <details><summary>Care label: definition</summary>${careLabel(id, k, t)}</details>
  </article>`;
}
function careLabel(id, k, t = {}) {
  const c = S.byId[id];
  return `<div class="care"><p class="group">${MT.groupIcon(c.group)}<span><span class="k">Evidence group ${c.group}</span>${esc(c.group_meaning)}</span></p>
    <p><span class="k">Definition</span>${esc(c.definition)}</p>
    <p><span class="k">Calculation</span>${esc(c.formula)}</p>
    ${k?.method ? `<p><span class="k">How the quarter is calculated</span>${esc(k.method)}</p>` : ""}
    ${k?.status === "na" ? `<p><span class="k">Why it is not available</span>${esc(k.reason)}</p>` : ""}
    ${t.guardrail ? `<p><span class="k">Guardrail</span>${esc(t.guardrail)}</p>` : ""}</div>`;
}
function groupedChecks(selected) {
  const groups = {}; S.cat.forEach(c => (groups[c.category] ||= []).push(c));
  return Object.entries(groups).map(([g, list]) => `<p class="cg"><span class="ink-dot" style="--c:${catColor(g)}"></span>${esc(g)}</p>` + list.map(c =>
    `<label data-name="${esc(c.name.toLowerCase())}"><input type="checkbox" value="${c.id}" ${selected.includes(c.id) ? "checked" : ""}> ${esc(c.name)}</label>`).join("")).join("");
}
function managePanel(view) {
  const rows = view.kpis.filter(k => S.byId[k]).map(k => { const c = S.byId[k], t = view.targets?.[tKey(k)] || {};
    const disp = (t.value === undefined || t.value === null) ? "" : (c.unit === "%" ? +(t.value * 100).toFixed(4) : t.value);
    return `<tr data-id="${k}"><th scope="row">${esc(c.name)}</th><td>${esc(c.unit)}</td>
      <td><input type="number" step="any" data-f="value" value="${esc(disp)}" placeholder="Target" aria-label="Target for ${esc(c.name)} (${esc(c.unit)})"></td>
      <td><input type="date" data-f="deadline" value="${esc(t.deadline || "")}" aria-label="Deadline for ${esc(c.name)}"></td>
      <td><input type="text" data-f="owner" value="${esc(t.owner || "")}" placeholder="Owner" aria-label="Owner for ${esc(c.name)}"></td>
      <td><input type="text" data-f="guardrail" value="${esc(t.guardrail || "")}" placeholder="Guardrail (optional)" aria-label="Guardrail for ${esc(c.name)}"></td></tr>`; }).join("");
  return `<details class="manage" ${view.kpis.length ? "" : "open"}><summary>Edit KPIs and targets</summary><div class="manage-body">
    ${view.builtin ? "" : `<div class="row"><label for="tab-name" class="hint">Tab name</label><input id="tab-name" value="${esc(view.name)}" maxlength="40"></div>`}
    <div><p class="hint">Tick the KPIs to show on this tab.</p><input id="kpi-filter" type="search" placeholder="Filter KPIs by name" aria-label="Filter KPIs by name">
      <div class="check-grid" id="kpi-checks">${groupedChecks(view.kpis)}</div></div>
    <div><p class="hint">${isQ() ? "<b>Quarterly targets</b>, kept separate from monthly ones (switch to Month to edit those). " : "<b>Monthly targets</b>. "}Targets in the unit shown; type percent as 40 for 40 %. Leave blank for no target.</p>
      ${rows ? `<div class="table-wrap"><table class="targets"><thead><tr><th scope="col">KPI</th><th scope="col">Unit</th><th scope="col">Target</th><th scope="col">Deadline</th><th scope="col">Owner</th><th scope="col">Guardrail</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="hint">Select KPIs and save to add targets.</p>`}</div>
    <p class="form-error" id="manage-error" role="alert"></p>
    <div class="row"><button class="btn primary" type="button" id="save-tab">Save tab</button>${view.builtin ? "" : `<button class="btn danger" type="button" id="delete-tab">Delete tab</button>`}</div>
  </div></details>`;
}
function wireManage(el, view) {
  const f = $("#kpi-filter", el);
  f.oninput = () => el.querySelectorAll("#kpi-checks label").forEach(l => l.hidden = !l.dataset.name.includes(f.value.toLowerCase()));
  $("#save-tab", el).onclick = async () => {
    const err = $("#manage-error", el); err.textContent = "";
    const picked = [...el.querySelectorAll("#kpi-checks input:checked")].map(i => i.value);
    const kpis = [...view.kpis.filter(k => picked.includes(k)), ...picked.filter(k => !view.kpis.includes(k))];
    const targets = {};
    Object.entries(view.targets || {}).forEach(([key, t]) => { if (kpis.includes(key.split("|")[0])) targets[key] = t; });
    for (const tr of el.querySelectorAll("table.targets tbody tr")) {
      const id = tr.dataset.id; if (!kpis.includes(id)) continue; delete targets[tKey(id)];
      const g = n => $(`[data-f=${n}]`, tr).value.trim(), raw = g("value");
      let v = null;
      if (raw !== "") { v = Number(raw.replace(",", ".")); if (!Number.isFinite(v)) { err.textContent = `The target for ${S.byId[id].name} is not a number.`; $("[data-f=value]", tr).focus(); return; } if (S.byId[id].unit === "%") v /= 100; }
      if (v !== null || g("deadline") || g("owner") || g("guardrail")) targets[tKey(id)] = { value: v, deadline: g("deadline"), owner: g("owner"), guardrail: g("guardrail") };
    }
    const body = { kpis, targets }; const nm = $("#tab-name", el); if (nm) body.name = nm.value;
    try { await api(`/api/views/${view.id}`, { method: "PUT", body: JSON.stringify(body) }); await load(); toast(`Saved “${body.name || view.name}”.`); } catch (e) { err.textContent = e.message; }
  };
  const del = $("#delete-tab", el);
  if (del) del.onclick = async () => { if (!confirm(`Delete the tab “${view.name}”? Its KPIs and targets will be removed.`)) return;
    await api(`/api/views/${view.id}`, { method: "DELETE" }); S.tab = "overview"; await load(); toast(`Deleted “${view.name}”.`); };
}

/* ---------- new tab ---------- */
function openNewTab() {
  $("#nt-name").value = ""; $("#nt-error").textContent = ""; $("#nt-filter").value = "";
  const list = $("#nt-list"); list.innerHTML = groupedChecks([]);
  $("#nt-filter").oninput = e => list.querySelectorAll("label").forEach(l => l.hidden = !l.dataset.name.includes(e.target.value.toLowerCase()));
  $("#new-tab-dialog").showModal(); $("#nt-name").focus();
}
$("#new-tab-form").onsubmit = async e => {
  if (e.submitter?.value !== "create") return;
  e.preventDefault();
  const name = $("#nt-name").value.trim(), kpis = [...$("#nt-list").querySelectorAll("input:checked")].map(i => i.value);
  if (!name) { $("#nt-error").textContent = "Enter a name for the tab."; $("#nt-name").focus(); return; }
  if (!kpis.length) { $("#nt-error").textContent = "Tick at least one KPI."; return; }
  try { const v = await api("/api/views", { method: "POST", body: JSON.stringify({ name, kpis }) }); $("#new-tab-dialog").close(); S.tab = v.id; await load(); toast(`Created “${name}”. Add targets under Edit KPIs and targets.`); }
  catch (err) { $("#nt-error").textContent = err.message; }
};

/* ---------- all 67 KPIs ---------- */
function renderAll(el) {
  const f = S.allFilter, p = cur(), prev = prevP(p), months = isQ() ? quartersAvail() : monthsAvail(), si = months.indexOf(p);
  const cats = [...new Set(S.cat.map(c => c.category))];
  let rows = "", shown = 0, na = 0;
  cats.forEach(cat => {
    const list = S.cat.filter(c => c.category === cat && (!f.cat || f.cat === cat) && (!f.group || c.group === f.group)
      && (!f.q || c.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.status || (kAt(c.id, p)?.status || "na") === f.status));
    if (!list.length) return;
    rows += `<tr class="group"><td colspan="9"><span class="ink-dot" style="--c:${catColor(cat)}"></span>${esc(cat)}</td></tr>`;
    list.forEach(c => {
      shown++; const k = kAt(c.id, p) || { status: "na", reason: "No result." }, pk = kAt(c.id, prev); if (k.status === "na") na++;
      const ch = k.status === "ok" && pk?.status === "ok" ? diffText(k.value - pk.value, c.unit) : "–", open = S.openRows.has(c.id);
      rows += `<tr><td><input type="checkbox" class="pick" value="${c.id}" aria-label="Select ${esc(c.name)}"></td><td class="r">${c.number}</td>
        <td><button class="linkish" type="button" data-row="${c.id}" aria-expanded="${open}">${esc(c.name)}</button></td><td><span class="grp" title="${esc(c.group_meaning)}">${c.group}</span></td>
        <td class="r">${k.status === "ok" ? esc(fmt(k.value, c.unit)) : `<span class="status na">KPI not available</span>`}</td><td>${esc(c.unit)}</td>
        <td class="r">${pk ? (pk.status === "ok" ? esc(fmt(pk.value, c.unit)) : "n/a") : "–"}</td><td class="r">${esc(ch)}</td><td>${MT.micro(months.map(q => vAt(c.id, q)), si)}</td></tr>`;
      if (open) rows += `<tr class="detail"><td></td><td colspan="8">${careLabel(c.id, k)}${isQ() ? `<p class="hint"><b>Months in ${qName(p)}:</b> ${(QS()[p]?.months || []).map(m => { const x = kpiAt(c.id, m); return `${monthName(m)} ${x?.status === "ok" ? esc(fmt(x.value, c.unit)) : "not available"}`; }).join(", ")}</p>` : ""}</td></tr>`;
    });
  });
  const chips = [`<button class="chip" type="button" data-cat="" aria-pressed="${!f.cat}">All categories</button>`]
    .concat(cats.map(c => `<button class="chip" type="button" data-cat="${esc(c)}" style="--c:${catColor(c)}" aria-pressed="${f.cat === c}">${esc(c)}</button>`)).join("");
  el.innerHTML = `<div class="section-head" style="margin-top:6px"><h1>All 67 KPIs</h1><p class="hint">${esc(pLong(p))}: ${shown} shown, ${na} not available. Click a KPI name for its care label${isQ() ? " and the three months behind the quarter" : ""}.</p></div>
  <div class="panel"><div class="chips" role="group" aria-label="Filter by category">${chips}</div>
    <div class="filters"><label>Search<input type="search" id="f-q" value="${esc(f.q)}" placeholder="KPI name"></label>
      <label>Evidence group<select id="f-g"><option value="">All groups</option>${["A", "B", "C"].map(g => `<option value="${g}" ${f.group === g ? "selected" : ""}>Group ${g}</option>`).join("")}</select></label>
      <label>Availability<select id="f-s"><option value="">All</option><option value="ok" ${f.status === "ok" ? "selected" : ""}>Available</option><option value="na" ${f.status === "na" ? "selected" : ""}>Not available</option></select></label>
      <span style="margin-left:auto" class="row"><label>Add ticked KPIs to<select id="add-to">${S.views.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></label><button class="btn ghost" type="button" id="add-btn">Add to tab</button></span></div>
    <div class="table-wrap"><table class="grid"><caption class="sr">All KPIs for ${esc(pLong(p))}</caption>
      <thead><tr><th scope="col"><span class="sr">Select</span></th><th scope="col" class="r">#</th><th scope="col">KPI</th><th scope="col">Group</th><th scope="col" class="r">${esc(pName(p))}</th><th scope="col">Unit</th><th scope="col" class="r">${esc(pName(prev))}</th><th scope="col" class="r">Change</th><th scope="col">${isQ() ? `${months.length}-quarter trend` : "12-month trend"}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="9">No KPI matches these filters.</td></tr>`}</tbody></table></div></div>`;
  el.querySelectorAll(".chip").forEach(b => b.onclick = () => { f.cat = b.dataset.cat; renderAll(el); });
  $("#f-q", el).oninput = e => { f.q = e.target.value; renderAll(el); const q = $("#f-q", el); q.focus(); q.setSelectionRange(q.value.length, q.value.length); };
  $("#f-g", el).onchange = e => { f.group = e.target.value; renderAll(el); };
  $("#f-s", el).onchange = e => { f.status = e.target.value; renderAll(el); };
  el.querySelectorAll("[data-row]").forEach(b => b.onclick = () => { const id = b.dataset.row; S.openRows.has(id) ? S.openRows.delete(id) : S.openRows.add(id); renderAll(el); el.querySelector(`[data-row="${id}"]`).focus(); });
  $("#add-btn", el).onclick = async () => {
    const ids = [...el.querySelectorAll(".pick:checked")].map(i => i.value), vid = $("#add-to", el).value;
    if (!ids.length) { toast("Tick one or more KPIs first."); return; }
    const v = S.views.find(x => x.id === vid);
    await api(`/api/views/${vid}`, { method: "PUT", body: JSON.stringify({ kpis: [...v.kpis, ...ids.filter(i => !v.kpis.includes(i))] }) });
    await load(); toast(`Added ${ids.length} KPI${ids.length > 1 ? "s" : ""} to “${v.name}”.`);
  };
}

/* ---------- products & campaigns ---------- */
function renderProducts(el) {
  const p = S.month, b = S.results.months[p].breakdown || {}, eur = v => fmt(v, "EUR", { precise: true });
  const colors = { "T-shirt": MT.C.cyan, "Hoodie": MT.C.magenta, "Cap": MT.C.yellow };
  const garments = (b.products || []).map(r => `<article class="garment" aria-labelledby="g-${esc(r.product)}">
      <div class="garment-top">${MT.garment(r.product, colors[r.product] || MT.C.cyan)}<div><h2 id="g-${esc(r.product)}">${esc(r.product)}</h2>
        <p class="hint">${fmt(r.orders, "count")} orders, ${fmt(r.units, "count")} units shipped</p></div></div>
      <div class="facts"><div><b>${esc(fmt(r.net_revenue, "EUR"))}</b><span>net revenue</span></div><div><b class="${r.cm2 < 0 ? "lvl-ERROR" : ""}">${esc(fmt(r.cm2, "EUR"))}</b><span>CM2 after ads</span></div><div><b>${r.cm2_margin === null ? "–" : esc(fmt(r.cm2_margin, "%"))}</b><span>CM2 margin</span></div></div>
      <div class="chart">${MT.productBar(r)}</div>
      <ul class="legend"><li><i style="background:#1B2140"></i>Garment</li><li><i style="background:#7C86AA"></i>Print, pack, ship, fees</li><li><i style="background:${MT.C.magenta}"></i>Advertising</li><li><i style="background:${MT.C.cyan}"></i>Contribution</li></ul>
    </article>`).join("");
  const paid = (b.campaigns || []).filter(c => c.paid && c.spend > 0).map(c => ({ name: c.name, sub: `${c.channel}, spend ${eur(c.spend)}, ${c.fulfilled_orders} orders`, value: c.revenue_per_spend || 0 }));
  const be = val("break_even_roas", p);
  const camp = (b.campaigns || []).map(r => `<tr><th scope="row">${esc(r.name)}<br><span class="hint">${esc(r.campaign)}, ${esc(r.channel)}${r.paid ? "" : ", unpaid"}</span></th><td class="r">${eur(r.spend)}</td><td class="r">${fmt(r.clicks, "count")}</td><td class="r">${fmt(r.fulfilled_orders, "count")}</td><td class="r">${eur(r.net_revenue)}</td><td class="r">${r.revenue_per_spend === null ? "–" : fmt(r.revenue_per_spend, "x")}</td><td class="r"><b>${eur(r.cm2_after_ads)}</b></td></tr>`).join("");
  el.innerHTML = `<div class="section-head" style="margin-top:6px"><h1>Products and campaigns, ${longMonth(p)}</h1><p class="hint">Orders shipped this month. Order-level figures come from the KPI engine and add up to the ledger (see the bridge below).</p></div>
  ${garments ? `<div class="garments">${garments}</div>` : `<div class="empty">No product detail for this month.</div>`}
  <section class="panel chart" aria-labelledby="camp-h"><h2 id="camp-h">Campaign scoreboard</h2>
    <p class="hint">Revenue of the orders each paid campaign is credited with, per € of its spend. Campaigns left of the dashed line do not cover their own variable costs and advertising. Attribution shows which campaign was credited, not what it caused.</p>
    ${paid.length ? MT.campaignChart(paid, be) : `<p>No paid campaign spend this month.</p>`}
    <div class="table-wrap"><table class="grid" style="margin-top:12px"><thead><tr><th scope="col">Campaign</th><th class="r" scope="col">Spend</th><th class="r" scope="col">Clicks</th><th class="r" scope="col">Orders shipped</th><th class="r" scope="col">Net revenue</th><th class="r" scope="col">Revenue per € spend</th><th class="r" scope="col">CM2 after ads</th></tr></thead><tbody>${camp}</tbody></table></div></section>
  <section class="panel" aria-labelledby="br-h"><h2 id="br-h">Bridge to the ledger</h2><p class="hint">Amounts that belong to no current shipment (older orders' refunds, gift cards, unspent campaigns) stay here instead of being forced onto products.</p>
    <div class="table-wrap"><table class="grid"><tbody>${(b.bridge || []).map(r => `<tr><th scope="row">${esc(r.item)}</th><td class="r">${eur(r.amount)}</td></tr>`).join("")}</tbody></table></div></section>`;
}

function renderProductsQ(el) {
  const q = S.quarter, ms = (QS()[q]?.months || []).filter(m => monthsAvail().includes(m));
  const view = { kpis: ["ad_spend", "roas", "break_even_roas", "cm2", "cm2_margin", "cac"].filter(k => S.byId[k]), targets: {} };
  el.innerHTML = `<div class="section-head" style="margin-top:6px"><h1>Products and campaigns, ${qName(q)}</h1><p class="hint">Product and campaign detail comes from the KPI engine month by month. The dashboard does not add months together, so open a month for the full breakdown.</p></div>
  <section class="panel"><h2>Open a month of ${qName(q)}</h2><p class="hint">Each month shows the product cards, the campaign scoreboard and the bridge to the ledger.</p>
    <div class="qnote">${ms.map(m => `<button class="btn ghost" type="button" data-open-month="${m}">${longMonth(m)}</button>`).join("")}</div></section>
  <div class="section-head"><h2>Advertising and contribution for the quarter</h2><p class="hint">Quarter KPIs from the KPI engine, with the change from the previous quarter.</p></div>
  <div class="rack">${view.kpis.map(k => tag(k, view)).join("")}</div>`;
}

/* ---------- data & validation ---------- */
/* reconciliation checks compare euros, except the order-count check, which compares counts */
const recFmt = (x, v) => /ORDERS/.test(x.check) ? fmt(v, "count") : fmt(v, "EUR", { precise: true });
const RL = { NET_REVENUE_JOURNAL_vs_IS: "Net revenue: journal = Income Statement", NET_PROFIT_JOURNAL_vs_IS: "Net profit: journal = Income Statement",
  OPERATING_CF_BRIDGE_vs_DIRECT: "Operating cash flow: cash bridge = direct cash-flow statement", CASH_TB_vs_BS: "Bank cash: trial balance = balance sheet",
  PAID_SPEND_vs_6120: "Paid campaign spend (ad_daily) = advertising expense 6120",
  REVENUE_DETAIL_vs_LEDGER: "Revenue work paper = revenue accounts in the ledger", FULFILLED_ORDERS_vs_REVENUE_DETAIL: "Shipped orders = orders recognised as revenue" };
function renderData(el) {
  const r = S.results, s = r.summary || {}, df = S.dataFilter;
  const strip = (r.periods || []).map(p => { const m = r.months[p], lab = { published: "✓ published", retained: "↺ previous result", blocked: "! not published" }[m.status];
    return `<button type="button" class="run ${m.status}" data-month="${p}" ${p === S.month ? 'aria-current="true"' : ""}><b>${monthName(p)}</b><span>${lab}</span></button>`; }).join("");
  const issues = (r.issues || []).filter(i => (!df.level || i.level === df.level) && (!df.period || i.period === df.period));
  const iss = issues.map(i => `<tr><td class="lvl-${i.level}">${i.level === "ERROR" ? "Error" : i.level === "WARNING" ? "Warning" : "Note"}</td><td>${esc(monthName(i.period) || "–")}</td>
    <td>${esc(i.file)}${i.sheet ? `<br><span class="hint">sheet ${esc(i.sheet)}</span>` : ""}</td><td>${i.row ?? "–"}</td><td>${esc(i.key || "–")}</td><td>${esc(i.field || "–")}</td><td>${esc(i.message)}</td><td>${esc(i.action)}</td></tr>`).join("");
  const rec = (r.months?.[S.month]?.reconciliation || []).map(x => `<tr><th scope="row">${esc(RL[x.check] || x.check.replace(/_/g, " "))}</th><td class="r">${recFmt(x, x.engine)}</td><td class="r">${recFmt(x, x.accounting)}</td><td>${esc(x.source || "")}</td><td><span class="status ${x.passed ? "ok" : "na"}">${x.passed ? "Agrees" : "Differs"}</span></td></tr>`).join("");
  const qd = QS()[S.quarter] || QS()[quarterOfMonth(S.month)], qdn = S.quarter && QS()[S.quarter] ? S.quarter : quarterOfMonth(S.month);
  const qchk = (qd?.checks || []).map(x => `<tr><th scope="row">${esc(S.byId[x.kpi_id]?.name || x.kpi_id)}</th><td>${esc(x.rule)}</td><td class="r">${fmt(x.quarter, S.byId[x.kpi_id]?.unit || "EUR")}</td><td class="r">${fmt(x.months, S.byId[x.kpi_id]?.unit || "EUR")}</td><td><span class="status ${x.passed ? "ok" : "na"}">${x.passed ? "Agrees" : "Differs"}</span></td></tr>`).join("");
  const qstrip = Object.keys(QS()).sort().map(x => { const qq = QS()[x], lab = { published: "✓ published", retained: "↺ previous result", blocked: "! not published" }[qq.status];
    return `<button type="button" class="run ${qq.status}" data-quarter-tile="${x}" ${x === qdn ? 'aria-current="true"' : ""}><b>${qName(x)}</b><span>${lab}</span></button>`; }).join("");
  const nas = []; Object.keys(QS()).sort().forEach(x => Object.entries(QS()[x].kpis || {}).forEach(([id, k]) => { if (k.status === "na") nas.push(`<tr><th scope="row">${qName(x)}</th><td>${esc(S.byId[id]?.name || id)}</td><td>${esc(k.reason)}</td></tr>`); }));
  monthsAvail().forEach(p => Object.entries(r.months[p].kpis || {}).forEach(([id, k]) => { if (k.status === "na") nas.push(`<tr><th scope="row">${monthName(p)}</th><td>${esc(S.byId[id]?.name || id)}</td><td>${esc(k.reason)}</td></tr>`); }));
  const periodsOpt = [...new Set((r.issues || []).map(i => i.period).filter(Boolean))].sort();
  const months = (r.periods || []).map(p => { const m = r.months[p]; return `<tr><th scope="row">${monthName(p)}</th><td>${esc(m.accounting_run || "–")}</td><td>${esc(m.additional_file || "missing")}</td><td>${when(m.published_at)}${m.unchanged_since_previous_refresh ? `<br><span class="hint">inputs unchanged since then</span>` : ""}</td><td>${when(m.last_checked_at)}</td></tr>`; }).join("");
  el.innerHTML = `<div class="section-head" style="margin-top:6px"><h1>Data and validation</h1><p class="hint">Every refresh checks the files before anything is published.</p></div>
  <section class="panel" aria-labelledby="run-h"><h2 id="run-h">The print run</h2><p class="hint">One tile per month. A month is published only if all its checks pass; click a tile to open that month.</p><div class="run-strip">${strip}</div></section>
  <div class="stats"><div class="stat"><b>${s.published ?? 0} / ${(r.periods || []).length}</b><span>months published</span></div>
    <div class="stat"><b>${s.kpi_results ?? 0}</b><span>KPI results (months × 67)</span></div>
    ${Object.keys(QS()).length ? `<div class="stat"><b>${Object.values(QS()).filter(q => q.status === "published").length} / ${Object.keys(QS()).length}</b><span>quarters published, ${Object.keys(QS()).length * 67} quarterly results</span></div>` : ""}
    <div class="stat"><b>${s.kpi_unavailable ?? 0}</b><span>shown as “KPI not available”, with a reason</span></div>
    <div class="stat"><b class="${s.errors ? "lvl-ERROR" : ""}">${s.errors ?? 0}</b><span>errors (stop publication)</span></div>
    <div class="stat"><b class="${s.warnings ? "lvl-WARNING" : ""}">${s.warnings ?? 0}</b><span>warnings (shown, not blocking)</span></div></div>
  <section class="panel" aria-labelledby="iss-h"><h2 id="iss-h">Validation messages</h2><p class="hint">Each message names the file, sheet, row, key and field, and says what to investigate. Fix the file, then click Refresh data again.</p>
    <div class="filters"><label>Severity<select id="d-l"><option value="">All</option><option value="ERROR" ${df.level === "ERROR" ? "selected" : ""}>Errors</option><option value="WARNING" ${df.level === "WARNING" ? "selected" : ""}>Warnings</option></select></label>
      <label>Month<select id="d-p"><option value="">All months</option>${periodsOpt.map(p => `<option value="${p}" ${df.period === p ? "selected" : ""}>${monthName(p)}</option>`).join("")}</select></label></div>
    ${iss ? `<div class="table-wrap"><table class="grid"><thead><tr><th scope="col">Severity</th><th scope="col">Month</th><th scope="col">File</th><th scope="col">Row</th><th scope="col">Key</th><th scope="col">Field</th><th scope="col">What is wrong</th><th scope="col">What to do</th></tr></thead><tbody>${iss}</tbody></table></div>`
      : `<p><span class="status ok">✓ All checks passed.</span> The files agree with each other; this does not independently prove the underlying records.</p>`}</section>
  <section class="panel" aria-labelledby="rec-h"><h2 id="rec-h">Reconciliation, ${longMonth(S.month)}</h2><p class="hint">The KPI engine re-adds the ledger and compares it with the released statements and source data.${r.months?.[S.month]?.status === "retained" ? " These checks belong to the previously accepted figures." : ""}</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th scope="col">Check</th><th class="r" scope="col">KPI engine</th><th class="r" scope="col">Accounting / source</th><th scope="col">Source</th><th scope="col">Result</th></tr></thead><tbody>${rec || "<tr><td colspan=5>No reconciliation for this month.</td></tr>"}</tbody></table></div></section>
  ${qstrip ? `<section class="panel" aria-labelledby="qc-h"><h2 id="qc-h">Quarter checks, ${qName(qdn)}</h2><p class="hint">The KPI engine checks that each quarter amount equals the sum of its three months, and each quarter balance equals the last month. Ratios and customer counts are recalculated for the quarter, so they are not expected to match an average of the months.</p>
    <div class="run-strip">${qstrip}</div>
    <div class="table-wrap"><table class="grid" style="margin-top:12px"><thead><tr><th scope="col">KPI</th><th scope="col">Rule</th><th class="r" scope="col">Quarter</th><th class="r" scope="col">From the months</th><th scope="col">Result</th></tr></thead><tbody>${qchk || "<tr><td colspan=5>No checks for this quarter.</td></tr>"}</tbody></table></div></section>` : ""}
  <section class="panel" aria-labelledby="na-h"><h2 id="na-h">KPIs not available</h2><p class="hint">Shown as “KPI not available” instead of zero, with the reason.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th scope="col">Month</th><th scope="col">KPI</th><th scope="col">Reason</th></tr></thead><tbody>${nas.join("") || "<tr><td colspan=3>None.</td></tr>"}</tbody></table></div></section>
  <section class="panel" aria-labelledby="src-h"><h2 id="src-h">Sources and refresh history</h2>
    <p>Released accounting runs (whole folders, unchanged): <code>${esc(S.folders.accounting_outputs || "")}</code></p>
    <p>Additional data, one <code>Management_YYYY-MM.xlsx</code> per month: <code>${esc(S.folders.additional_data || "")}</code></p>
    <p class="hint">Calculated by ${esc(r.engine || "the KPI engine")}.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th scope="col">Month</th><th scope="col">Accounting run</th><th scope="col">Additional data</th><th scope="col">Figures accepted</th><th scope="col">Last checked</th></tr></thead><tbody>${months}</tbody></table></div>
    <h3 style="margin-top:16px">Recent refreshes</h3>
    <div class="table-wrap"><table class="grid"><thead><tr><th scope="col">Time</th><th class="r" scope="col">Published</th><th class="r" scope="col">Errors</th><th class="r" scope="col">Warnings</th></tr></thead><tbody>${S.log.slice().reverse().map(l => `<tr><td>${new Date(l.refreshed_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium" })}</td><td class="r">${l.summary.published}</td><td class="r">${l.summary.errors}</td><td class="r">${l.summary.warnings}</td></tr>`).join("")}</tbody></table></div></section>`;
  el.querySelectorAll(".run").forEach(b => b.onclick = () => { if (monthsAvail().includes(b.dataset.month)) setMonth(b.dataset.month); else { S.dataFilter.period = b.dataset.month; renderData(el); } });
  el.querySelectorAll("[data-quarter-tile]").forEach(b => b.onclick = () => { if (quartersAvail().includes(b.dataset.quarterTile)) { S.quarter = b.dataset.quarterTile; if (isQ()) renderMonth(); renderData(el); } });
  $("#d-l", el).onchange = e => { df.level = e.target.value; renderData(el); };
  $("#d-p", el).onchange = e => { df.period = e.target.value; renderData(el); };
}

/* ---------- global wiring ---------- */
$("#add-tab").onclick = openNewTab;
$("#month").onchange = e => setPeriod(e.target.value);
const periodsNow = () => isQ() ? quartersAvail() : monthsAvail();
$("#prev-month").onclick = () => { const a = periodsNow(), i = a.indexOf(cur()); if (i > 0) setPeriod(a[i - 1]); };
$("#next-month").onclick = () => { const a = periodsNow(), i = a.indexOf(cur()); if (i < a.length - 1) setPeriod(a[i + 1]); };
document.querySelectorAll(".mode-switch button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
$("#refresh").onclick = async () => {
  const b = $("#refresh"); b.disabled = true; b.innerHTML = `<span aria-hidden="true">⟳</span> Refreshing…`; $("#status-text").textContent = "Running the files through the press: checking, calculating, reconciling…";
  try { const r = await api("/api/refresh", { method: "POST" }); S.printed = null; await load();
    toast(r.summary.errors ? `Misprint: ${r.summary.errors} validation error(s). Open Data & validation.` : `Fresh print: ${r.summary.published} months validated.`); }
  catch (e) { $("#status-text").textContent = "Refresh failed: " + e.message; }
  finally { b.disabled = false; b.innerHTML = `<span aria-hidden="true">⟳</span> Refresh data`; }
};
$("#export").onclick = () => { const v = S.views.find(x => x.id === S.tab);
  if (window.MT_STATIC) return window.MT_exportCSV(cur(), v ? v.id : null, S.mode);
  location.href = `/api/export.csv?period=${cur()}&mode=${S.mode}` + (v ? `&view=${encodeURIComponent(v.id)}` : ""); };
load(false).catch(e => { $("#view").innerHTML = `<div class="banner err"><p>Cannot reach the dashboard server: ${esc(e.message)}. Start it with start.bat or start.sh.</p></div>`; });
