"use strict";
/* Main Threads – formatting and hand-drawn SVG charts (no external libraries). */
const MT = (() => {
  const C = { ink: "#1B2140", ink2: "#414A6B", ink3: "#5A6384", cyan: "#0089C7", cyanText: "#00699A", magenta: "#D41872",
    magentaText: "#B0105E", yellow: "#FFC629", rule: "#DADDE8", grid: "#E8EAF2", paper: "#F5F6FA" };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const CAT_COLORS = { "Financial": "#1B2140", "Cash": "#0089C7", "Sales": "#D41872", "Unit economics": "#E0A500",
    "Variable costs": "#7B3FA0", "Fixed costs": "#5A6384", "Marketing": "#E8247F", "Customers": "#00A39A",
    "Inventory": "#C96A00", "Operations": "#2E6FD8", "Controls": "#6B7280" };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = d => new Intl.NumberFormat("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
  const monthName = p => p ? `${MONTHS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}` : "";
  const longMonth = p => p ? `${LONG[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}` : "";
  const shortMonth = p => MONTHS[+p.slice(5, 7) - 1];

  function fmtAbs(a, unit, precise) {
    switch (unit) {
      case "%": return nf(1).format(a * 100) + " %";
      case "x": return nf(2).format(a) + "×";
      case "count": case "units": return nf(0).format(a);
      case "days": case "months": case "minutes/unit": return nf(1).format(a);
      case "EUR": return "€ " + nf(a >= 1000 && !precise ? 0 : 2).format(a);
      default: return unit.startsWith("EUR") ? "€ " + nf(2).format(a) : nf(2).format(a);
    }
  }
  function fmt(v, unit, opts = {}) {
    if (v === null || v === undefined || Number.isNaN(v)) return "–";
    const neg = v < 0 && fmtAbs(Math.abs(v), unit, opts.precise).replace(/[^1-9]/g, "") !== "";
    return (neg ? "−" : "") + fmtAbs(Math.abs(v), unit, opts.precise);
  }
  function compactEUR(v) {
    const a = Math.abs(v), s = v < 0 ? "−" : "";
    return a >= 1000 ? `${s}€${nf(a >= 10000 ? 0 : 1).format(a / 1000)}k` : `${s}€${nf(0).format(a)}`;
  }
  function diffText(d, unit) {
    const a = Math.abs(d);
    const places = unit === "%" ? 3 : (unit === "count" || unit === "units") ? 0 : (["days", "months", "minutes/unit"].includes(unit)) ? 1 : 2;
    const zero = Math.round(a * 10 ** places) === 0;
    const shown = unit === "%" ? nf(1).format(a * 100) + " pp" : fmt(a, unit, { precise: true });
    return (zero ? "±" : d > 0 ? "+" : "−") + shown;
  }

  /* ---------- small trend for a tag (≤ 6 months) ---------- */
  function spark(points, target, unit, name) {
    const W = 300, H = 100, L = 54, R = 10, T = 8, B = 20;
    const vals = points.filter(p => p.v !== null).map(p => p.v);
    if (!vals.length) return `<p class="hint">No available values to draw a trend.</p>`;
    const all = target === null ? vals : vals.concat([target]);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi === lo) { const pad = Math.abs(hi) * .1 || 1; hi += pad; lo -= pad; }
    const x = i => points.length === 1 ? (L + W - R) / 2 : L + 8 + i * (W - L - R - 16) / (points.length - 1);
    const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let path = "", pen = false;
    points.forEach((p, i) => { if (p.v === null) { pen = false; return; } path += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1) + " "; pen = true; });
    const line = (v, attrs) => `<line x1="${L}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" ${attrs}/>`;
    const grid = line(hi, `stroke="${C.grid}"`) + line(lo, `stroke="${C.grid}"`);
    const zero = lo < 0 && hi > 0 ? line(0, `stroke="#8C93AD"`) : "";
    const tl = target === null ? "" : line(target, `stroke="${C.magenta}" stroke-width="1.6" stroke-dasharray="6 4"`);
    const dots = points.map((p, i) => p.v === null
      ? `<text x="${x(i).toFixed(1)}" y="${H - B - 4}" font-size="10" text-anchor="middle" fill="${C.magentaText}">n/a</text>`
      : `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === points.length - 1 ? 4.5 : 3}" fill="${i === points.length - 1 ? C.ink : "#fff"}" stroke="${C.ink}" stroke-width="2"/>`).join("");
    const labels = points.map((p, i) => `<text x="${x(i).toFixed(1)}" y="${H - 4}" font-size="10" text-anchor="middle" fill="${C.ink3}">${shortMonth(p.p)}</text>`).join("");
    const scale = `<text x="${L - 6}" y="${(y(hi) + 3.5).toFixed(1)}" font-size="10" text-anchor="end" fill="${C.ink3}">${esc(fmt(hi, unit))}</text>` +
      `<text x="${L - 6}" y="${(y(lo) + 3.5).toFixed(1)}" font-size="10" text-anchor="end" fill="${C.ink3}">${esc(fmt(lo, unit))}</text>`;
    const label = `Trend of ${name}: ` + points.map(p => `${monthName(p.p)} ${p.v === null ? "not available" : fmt(p.v, unit)}`).join(", ") + (target === null ? "." : `. Target ${fmt(target, unit)}.`);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${zero}${tl}<path d="${path}" fill="none" stroke="${C.ink}" stroke-width="2.2" stroke-linejoin="round"/>${dots}${labels}${scale}</svg>`;
  }

  /* ---------- 12-month micro trend for table rows ---------- */
  function micro(values, selIdx) {
    const W = 96, H = 24, vals = values.filter(v => v !== null);
    if (vals.length < 2) return "";
    let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi += 1; lo -= 1; }
    const x = i => 2 + i * (W - 4) / (values.length - 1), y = v => 3 + (hi - v) / (hi - lo) * (H - 6);
    let d = "", pen = false;
    values.forEach((v, i) => { if (v === null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; });
    const s = values[selIdx];
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="${C.ink2}" stroke-width="1.5"/>${s === null || s === undefined ? "" : `<circle cx="${x(selIdx)}" cy="${y(s)}" r="3" fill="${C.magenta}"/>`}</svg>`;
  }

  /* ---------- year chart: revenue & advertising bars, CM2 line ---------- */
  function yearChart(rows, sel, o = {}) {
    const lab = o.label || shortMonth, nm = o.name || monthName, hit = o.hit || "month";
    const W = 660, H = 270, L = 56, R = 12, T = 14, B = 34;
    const vals = rows.flatMap(r => [r.revenue, r.ads, r.cm2]).filter(v => v !== null);
    let hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    const step = niceStep((hi - lo) / 4); hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
    const n = rows.length, band = (W - L - R) / n, bw = Math.min(16, band * .28);
    const xc = i => L + band * (i + .5), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let g = "";
    for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? "#8C93AD" : C.grid}"/><text x="${L - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="${C.ink3}">${compactEUR(v)}</text>`;
    let bars = "", hits = "", labels = "", line = "", dots = "";
    rows.forEach((r, i) => {
      if (r.p === sel) g += `<rect x="${xc(i) - band / 2 + 2}" y="${T - 6}" width="${band - 4}" height="${H - T - B + 10}" rx="6" fill="#FFF1C2"/>`;
      if (r.revenue !== null) bars += `<rect x="${xc(i) - bw - 1}" y="${y(Math.max(r.revenue, 0))}" width="${bw}" height="${Math.abs(y(r.revenue) - y(0))}" rx="2" fill="${C.cyan}"/>`;
      if (r.ads !== null) bars += `<rect x="${xc(i) + 1}" y="${y(Math.max(r.ads, 0))}" width="${bw}" height="${Math.abs(y(r.ads) - y(0))}" rx="2" fill="${C.magenta}"/>`;
      labels += `<text x="${xc(i)}" y="${H - 14}" font-size="11" text-anchor="middle" fill="${r.p === sel ? C.ink : C.ink3}" font-weight="${r.p === sel ? 700 : 400}">${lab(r.p)}</text>`;
      if (o.sub) labels += `<text x="${xc(i)}" y="${H - 1}" font-size="10" text-anchor="middle" fill="${C.ink3}">${o.sub(r.p)}</text>`;
      else if (r.p.endsWith("-01") || i === 0) labels += `<text x="${xc(i)}" y="${H - 1}" font-size="10" text-anchor="middle" fill="${C.ink3}">${r.p.slice(0, 4)}</text>`;
      hits += `<rect class="${hit}-hit" data-${hit}="${r.p}" x="${xc(i) - band / 2}" y="${T}" width="${band}" height="${H - T - B}" fill="transparent"><title>Show ${nm(r.p)}</title></rect>`;
    });
    let pen = false;
    rows.forEach((r, i) => { if (r.cm2 === null) { pen = false; return; } line += (pen ? "L" : "M") + xc(i) + " " + y(r.cm2); pen = true;
      dots += `<circle cx="${xc(i)}" cy="${y(r.cm2)}" r="${r.p === sel ? 5 : 3.5}" fill="${r.cm2 < 0 ? C.magenta : "#fff"}" stroke="${C.ink}" stroke-width="2"/>`; });
    const label = `Net revenue, advertising expense and contribution after advertising by ${hit}: ` + rows.map(r => `${nm(r.p)}: revenue ${fmt(r.revenue, "EUR")}, advertising ${fmt(r.ads, "EUR")}, CM2 ${fmt(r.cm2, "EUR")}`).join("; ");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${g}${bars}<path d="${line}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>${dots}${labels}${hits}</svg>`;
  }

  /* ---------- cash chart: closing cash area ---------- */
  function cashChart(rows, sel) {
    const W = 1240, H = 230, L = 60, R = 16, T = 16, B = 30;
    const vals = rows.map(r => r.cash).filter(v => v !== null);
    let hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    const step = niceStep((hi - lo) / 3); hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
    const n = rows.length, band = (W - L - R) / n, xc = i => L + band * (i + .5), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let g = "", labels = "", hits = "";
    for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}"/><text x="${L - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="${C.ink3}">${compactEUR(v)}</text>`;
    const pts = rows.map((r, i) => [xc(i), y(r.cash ?? 0)]);
    const area = `M${pts[0][0]} ${y(0)} ` + pts.map(p => `L${p[0]} ${p[1]}`).join(" ") + ` L${pts[pts.length - 1][0]} ${y(0)} Z`;
    const line = "M" + pts.map(p => `${p[0]} ${p[1]}`).join(" L");
    rows.forEach((r, i) => {
      labels += `<text x="${xc(i)}" y="${H - 10}" font-size="11" text-anchor="middle" fill="${r.p === sel ? C.ink : C.ink3}" font-weight="${r.p === sel ? 700 : 400}">${shortMonth(r.p)}</text>`;
      hits += `<rect class="month-hit" data-month="${r.p}" x="${xc(i) - band / 2}" y="${T}" width="${band}" height="${H - T - B}" fill="transparent"><title>Show ${monthName(r.p)}</title></rect>`;
    });
    const si = rows.findIndex(r => r.p === sel);
    const selMark = si < 0 ? "" : `<line x1="${xc(si)}" x2="${xc(si)}" y1="${T}" y2="${H - B}" stroke="${C.yellow}" stroke-width="3"/><circle cx="${xc(si)}" cy="${pts[si][1]}" r="6" fill="${C.ink}" stroke="#fff" stroke-width="2"/>` +
      `<text x="${Math.min(xc(si) + 10, W - 70)}" y="${pts[si][1] - 10}" font-size="12" font-weight="700" fill="${C.ink}">${esc(fmt(rows[si].cash, "EUR"))}</text>`;
    const label = "Closing bank cash by month: " + rows.map(r => `${monthName(r.p)} ${fmt(r.cash, "EUR")}`).join(", ");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.6" fill="${C.cyan}" opacity=".45"/></pattern></defs>${g}<path d="${area}" fill="url(#dots)"/><path d="${line}" fill="none" stroke="${C.cyan}" stroke-width="2.6"/>${selMark}${labels}${hits}</svg>`;
  }

  /* ---------- horizontal waterfall: where the revenue went ---------- */
  function waterfall(rows) {
    const W = 640, rowH = 30, L = 210, R = 96, T = 8;
    const H = T + rows.length * rowH + 8;
    let run = 0, lo = 0, hi = 0;
    const segs = rows.map(r => {
      let a, b;
      if (r.type === "total" || r.type === "subtotal") { a = 0; b = r.amount; run = r.amount; }
      else { a = run; b = run + r.amount; run = b; }
      lo = Math.min(lo, a, b); hi = Math.max(hi, a, b);
      return { ...r, a, b };
    });
    const x = v => L + (v - lo) / (hi - lo || 1) * (W - L - R);
    let out = `<line x1="${x(0)}" x2="${x(0)}" y1="${T - 4}" y2="${H - 4}" stroke="#8C93AD"/>`;
    segs.forEach((s, i) => {
      const yy = T + i * rowH, x1 = x(Math.min(s.a, s.b)), w = Math.max(2, Math.abs(x(s.b) - x(s.a)));
      const isTot = s.type !== "step";
      const fill = isTot ? (s.amount < 0 ? C.magenta : (s.type === "total" ? C.cyan : C.ink)) : (s.highlight ? C.magenta : "#F2A9CA");
      out += `<text x="0" y="${yy + 19}" font-size="12.5" fill="${C.ink}" font-weight="${isTot ? 700 : 400}">${esc(s.label)}</text>`;
      out += `<rect x="${x1}" y="${yy + 5}" width="${w}" height="${rowH - 11}" rx="3" fill="${fill}"/>`;
      if (i < segs.length - 1 && !isTot) out += `<line x1="${x(s.b)}" x2="${x(s.b)}" y1="${yy + rowH - 6}" y2="${yy + rowH + 5}" stroke="${C.ink3}" stroke-dasharray="2 2"/>`;
      out += `<text x="${W}" y="${yy + 19}" font-size="12.5" text-anchor="end" font-weight="${isTot ? 700 : 400}" fill="${s.amount < 0 && isTot ? C.magentaText : C.ink}">${esc(fmt(s.amount, "EUR", { precise: false }))}</text>`;
    });
    const label = "Income statement waterfall: " + rows.map(r => `${r.label} ${fmt(r.amount, "EUR")}`).join("; ");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out}</svg>`;
  }

  /* ---------- campaign scoreboard: revenue per € of spend vs break-even ---------- */
  function campaignChart(rows, breakEven) {
    const W = 1240, rowH = 40, L = 300, R = 90, T = 30;
    const H = T + rows.length * rowH + 10;
    const max = Math.max(1, breakEven || 0, ...rows.map(r => r.value || 0)) * 1.1;
    const x = v => L + v / max * (W - L - R);
    let out = "";
    rows.forEach((r, i) => {
      const yy = T + i * rowH, good = breakEven ? r.value >= breakEven : true;
      out += `<text x="0" y="${yy + 15}" font-size="12.5" font-weight="600" fill="${C.ink}">${esc(r.name)}</text><text x="0" y="${yy + 29}" font-size="11" fill="${C.ink3}">${esc(r.sub)}</text>`;
      out += `<rect x="${L}" y="${yy + 6}" width="${Math.max(2, x(r.value) - L)}" height="${rowH - 14}" rx="3" fill="${good ? C.cyan : C.magenta}"/>`;
      out += `<text x="${x(r.value) + 6}" y="${yy + 22}" font-size="12.5" font-weight="700" fill="${good ? C.cyanText : C.magentaText}">${esc(fmt(r.value, "x"))}</text>`;
    });
    if (breakEven) out += `<line x1="${x(breakEven)}" x2="${x(breakEven)}" y1="${T - 6}" y2="${H - 4}" stroke="${C.ink}" stroke-width="2" stroke-dasharray="5 4"/>` +
      `<text x="${x(breakEven)}" y="${T - 12}" font-size="11.5" text-anchor="middle" font-weight="700" fill="${C.ink}">break-even ${esc(fmt(breakEven, "x"))}</text>`;
    const label = "Revenue per euro of advertising by paid campaign: " + rows.map(r => `${r.name} ${fmt(r.value, "x")}`).join(", ") + (breakEven ? `. Break-even ${fmt(breakEven, "x")}.` : "");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out}</svg>`;
  }

  /* ---------- where each € of a product goes ---------- */
  function productBar(p) {
    const W = 300, H = 44, parts = [["Garment cost", p.garment_cogs, "#1B2140"], ["Print, pack, ship, fees", p.other_variable, "#7C86AA"], ["Advertising", p.advertising, C.magenta]];
    const costs = parts.reduce((s, q) => s + Math.max(0, q[1]), 0), rev = Math.max(0, p.net_revenue);
    const scale = Math.max(costs, rev) || 1, x = v => v / scale * W;
    let at = 0, out = "";
    parts.forEach(([n, v, c]) => { const w = x(Math.max(0, v)); out += `<rect x="${at}" y="6" width="${w}" height="18" fill="${c}"><title>${esc(n)} ${esc(fmt(v, "EUR", { precise: true }))}</title></rect>`; at += w; });
    if (p.cm2 > 0) out += `<rect x="${at}" y="6" width="${x(p.cm2)}" height="18" fill="${C.cyan}"><title>Contribution ${esc(fmt(p.cm2, "EUR", { precise: true }))}</title></rect>`;
    out += `<line x1="${x(rev)}" x2="${x(rev)}" y1="0" y2="30" stroke="${C.ink}" stroke-width="2.5"/><text x="${Math.min(x(rev), W - 2)}" y="42" font-size="11" text-anchor="${x(rev) > W - 60 ? "end" : "middle"}" fill="${C.ink}">revenue</text>`;
    const label = `${p.product}: net revenue ${fmt(p.net_revenue, "EUR")}; garment cost ${fmt(p.garment_cogs, "EUR")}, printing, packaging, shipping and fees ${fmt(p.other_variable, "EUR")}, advertising ${fmt(p.advertising, "EUR")}, contribution after advertising ${fmt(p.cm2, "EUR")}.`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out}</svg>`;
  }

  /* ---------- illustrations ---------- */
  function garment(kind, color) {
    const ink = C.ink, half = `<pattern id="ht-${kind}" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.4" fill="${ink}" opacity=".18"/></pattern>`;
    const shapes = {
      "T-shirt": `<path d="M34 14l14-8c4 6 8 8 12 8s8-2 12-8l14 8 20 20-14 12-8-7v67H36V39l-8 7-14-12z"/>`,
      "Hoodie": `<path d="M40 22c4-14 36-14 40 0l16 8 18 44-14 6-8-24v62H28V56l-8 24-14-6 18-44z"/><path d="M44 22c4 14 28 14 32 0" fill="none"/><path d="M44 84h32v16H44z" fill="none"/><path d="M56 34v14M64 34v14" fill="none"/>`,
      "Cap": `<path d="M18 78c0-34 18-50 42-50s42 16 42 50z"/><path d="M60 28v50" fill="none"/><path d="M14 78h92c8 0 8 12-2 12H18c-10 0-10-12-4-12z"/><circle cx="60" cy="27" r="4"/>`,
    };
    const body = shapes[kind] || shapes["T-shirt"];
    return `<svg viewBox="0 0 120 120" width="88" height="88" aria-hidden="true" focusable="false"><defs>${half}</defs>
      <g transform="translate(3 3)" fill="${color}" opacity=".9">${body}</g>
      <g fill="url(#ht-${kind})" stroke="${ink}" stroke-width="3" stroke-linejoin="round">${body}</g></svg>`;
  }
  function groupIcon(g) {
    const icons = {
      A: `<rect x="3" y="3" width="18" height="22" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>`,
      B: `<path d="M14 3v22M6 25h16M4 9h20M4 9l-3 7h6zM24 9l-3 7h6z"/>`,
      C: `<path d="M3 11v6l4 1 9 5V5L7 10z"/><path d="M19 9c2 2 2 8 0 10M22 6c4 4 4 12 0 16"/>`,
    };
    return `<svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true" focusable="false" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[g] || ""}</svg>`;
  }
  const reg = cls => `<svg class="reg ${cls}" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6" fill="none" stroke="${C.ink}" stroke-width="1.2"/><path d="M11 0v22M0 11h22" stroke="${C.ink}" stroke-width="1.2"/></svg>`;

  function niceStep(raw) {
    const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9))), n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  return { C, CAT_COLORS, esc, fmt, compactEUR, diffText, monthName, longMonth, shortMonth, spark, micro, yearChart, cashChart, waterfall, campaignChart, productBar, garment, groupIcon, reg };
})();
