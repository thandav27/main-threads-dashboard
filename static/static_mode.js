/* Static review mode (GitHub Pages): answers the dashboard's /api calls in the
   browser. Figures come from data/state.json, saved tabs live in this browser
   only, and Refresh is switched off because the KPI engine cannot run here. */
(function () {
  const KEY = "mainthreads.views.v1";
  const realFetch = window.fetch.bind(window);
  let base = null;

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fail = (status, detail) => json({ detail }, status);
  async function baseState() {
    if (!base) base = await (await realFetch("data/state.json", { cache: "no-store" })).json();
    return base;
  }
  function own() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function saveOwn(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } }
  async function allViews() { return [...(await baseState()).views, ...own()]; }

  window.MT_STATIC = true;
  window.fetch = async function (url, opts = {}) {
    const u = typeof url === "string" ? url : url.url;
    if (!u.startsWith("/api/")) return realFetch(url, opts);
    const method = (opts.method || "GET").toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : {};
    const st = await baseState();

    if (u === "/api/state") return json({ ...st, views: await allViews() });
    if (u === "/api/refresh") return fail(400, "this review copy is read-only. Refresh runs in the local dashboard (start.bat)");
    if (u === "/api/views" && method === "POST") {
      const name = (body.name || "").trim();
      if (!name) return fail(400, "Please enter a name for the tab.");
      if ((await allViews()).some(v => v.name.toLowerCase() === name.toLowerCase())) return fail(400, `A tab called '${name}' already exists.`);
      const v = { id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) + "-" + Math.random().toString(16).slice(2, 6),
        name, builtin: false, kpis: body.kpis || [], targets: {} };
      saveOwn([...own(), v]);
      return json(v);
    }
    const m = u.match(/^\/api\/views\/([^/?]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]), mine = own(), v = mine.find(x => x.id === id);
      if (!v) return fail(400, "Built-in tabs cannot be changed in this review copy.");
      if (method === "DELETE") { saveOwn(mine.filter(x => x.id !== id)); return json({ ok: true }); }
      if ("name" in body) v.name = (body.name || "").trim() || v.name;
      if ("kpis" in body) v.kpis = body.kpis;
      if ("targets" in body) v.targets = body.targets;
      saveOwn(mine);
      return json(v);
    }
    return fail(404, "Not available in this review copy.");
  };

  /* CSV export, same columns as the local server */
  window.MT_exportCSV = async function (period, viewId) {
    const st = await baseState(), res = st.results, cat = Object.fromEntries((st.catalogue || []).map(c => [c.id, c]));
    let ids = Object.keys(cat), targets = {};
    const v = (await allViews()).find(x => x.id === viewId);
    if (v) { ids = v.kpis; targets = v.targets || {}; }
    const periods = Object.keys(res.months || {}).sort().filter(p => p <= period).slice(-6);
    const q = x => { const s = x == null ? "" : String(x); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [["kpi_id", "kpi", "group", "unit", "period", "status", "value", "reason", "target", "month_status"]];
    for (const id of ids) {
      if (!cat[id]) continue;
      for (const p of periods) {
        const mo = res.months[p], k = (mo.kpis || {})[id] || {};
        rows.push([id, cat[id].name, cat[id].group, cat[id].unit, p, k.status || "missing", k.value, k.reason || "", (targets[id] || {}).value ?? "", mo.status]);
      }
    }
    const blob = new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `main_threads_${viewId || "all"}_${period}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
})();
