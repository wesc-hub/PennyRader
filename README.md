# Penny Radar

Find Home Depot penny items and clearance deals near you.

- `site/` – the website (one page, no build step). Settings in `site/config.js`.
- `supabase/` – database tables and security rules (`schema.sql`), starting deals (`seed.sql`).
- `scripts/` – the hourly penny-list refresh (`update-penny-list.mjs`) and page reader (`parse.mjs`).
- `.github/workflows/penny-list.yml` – runs the refresh every hour on GitHub Actions.
- `netlify.toml` – tells Netlify to publish the `site` folder.

Setup: see **LAUNCH.md**.
