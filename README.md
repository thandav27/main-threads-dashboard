# Main Threads – managerial dashboard (review copy)

Read-only copy of the Part C dashboard for the MADS 2026 final assignment, published so the team can review it in a browser.

- Figures: the 12 validated months (Oct 2026 – Sep 2027) and the 4 calendar quarters (Q4 2026 – Q3 2027) from the last refresh of the KPI engine (part B) over the released accounting closes (part A). Use the **Month / Quarter** switch at the top.
- Read-only: **Refresh data** is switched off here, because the KPI engine runs only in the local dashboard (`start.bat`).
- Tabs and targets you create are saved in your own browser only; other reviewers won't see them.
- **Export this view (CSV)** works as in the local version.

No raw accounting files or engine code are in this repository, only the published results (`data/state.json`) and the page itself.

To update it: run the local dashboard, press Refresh data, then `python tools/build_static.py` and replace these files with the contents of `site/`.
