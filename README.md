# Student Success Command Center (mock-up)

Static dashboard mock-up with sample data. Nothing in `data/` describes real students.

- `index.html`, `app.js`, `app.css` – the report (seven tabs)
- `dash-shim.js` – small stand-in for the Claude artifact runtime (calcs, params, redraw)
- `data/learners.json`, `data/cohorts.json` – sample data; the live product feed should replace these

Run locally: `python3 -m http.server` and open http://localhost:8000

## Put it on GitHub and Vercel

1. Create a private repo (for example `student-success-command-center`) under github.com/marioquinteros and push this folder to it.
2. In Vercel choose Add New Project, import that repo, leave every setting at its default (no build step, static site), and deploy.
3. Share the Vercel URL. The page is marked noindex. For leadership-only access turn on Vercel Authentication in the project settings.

## Notes

- Sample data only. To go live, replace `data/learners.pack.json` and `data/cohorts.json` with a feed from the product (see the "What the live product must send" section on the page).
- `dash-shim.js` lets the page run outside Claude. It is not needed if the page is rebuilt as an app.
