// Hourly job: refresh the penny list in Supabase from PennyCentral's public pages.
// Run by GitHub Actions (.github/workflows/penny-list.yml). Needs two secrets:
//   SUPABASE_URL               e.g. https://abcd1234.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  Supabase > Project Settings > API Keys > secret key (sb_secret_...) or legacy service_role key. Keep secret!
import { parseListPage, parseSkuPage } from "./parse.mjs";

const BASE = "https://www.pennycentral.com";
const SB_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MAX_PAGES = 10;          // the list is ~5 pages of 50
const MAX_DETAIL_FETCHES = 25; // per run, to fill in full state lists + UPCs
const KEEP_DAYS = 14;          // drop items not seen for this long
const UA = "PennyRadarBot/1.0 (+https://github.com/; hourly penny list refresh)";

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function getText(url, fetchImpl = fetch) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetchImpl(url, { headers: { "user-agent": UA, accept: "text/html" } });
      if (r.ok) return await r.text();
      if (r.status === 404) return "";
    } catch {}
    await sleep(1500 * attempt);
  }
  throw new Error("Could not load " + url);
}

async function sb(path, { method = "GET", body, prefer } = {}, fetchImpl = fetch) {
  const r = await fetchImpl(`${SB_URL}/rest/v1/${path}`, {
    method,
    headers: {
      // New Supabase secret keys (sb_secret_...) go in "apikey" only; older JWT keys (eyJ...) also need "authorization".
      apikey: SB_KEY, ...(SB_KEY.startsWith("eyJ") ? { authorization: `Bearer ${SB_KEY}` } : {}), "content-type": "application/json",
      ...(prefer ? { prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Supabase ${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

// Merge freshly scraped items with what's stored; keep the longer state list and any UPC.
export function merge(fresh, stored) {
  const old = new Map(stored.map(s => [s.sku, s]));
  return fresh.map(f => {
    const o = old.get(f.sku);
    const states = o && Array.isArray(o.states) && o.states.length > f.states.length && (o.reports || 0) <= f.reports
      ? o.states : f.states;
    return {
      sku: f.sku, name: f.name, brand: f.brand, cat: f.cat, last_seen: f.lastSeen,
      reports: f.reports, nstates: Math.max(f.nstates, states.length), states,
      orig: f.orig, upc: o?.upc || null, image: f.image, updated_at: new Date().toISOString(),
      _needsDetail: states.length < f.nstates || !o?.upc || (o && o.reports !== f.reports),
    };
  });
}

export async function run({ fetchImpl = fetch, log = console.log } = {}) {
  if (!SB_URL || !SB_KEY) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");

  // 1. read every page of the list
  const all = new Map();
  for (let p = 1; p <= MAX_PAGES; p++) {
    const html = await getText(`${BASE}/penny-list${p > 1 ? `?page=${p}` : ""}`, fetchImpl);
    const items = parseListPage(html);
    if (!items.length) break;
    let added = 0;
    for (const it of items) if (!all.has(it.sku)) { all.set(it.sku, it); added++; }
    log(`page ${p}: ${items.length} items (${added} new)`);
    if (!added) break;
    await sleep(800);
  }
  const fresh = [...all.values()];
  if (fresh.length < 5) throw new Error(`Only ${fresh.length} items found — the page may have changed. Not updating.`);

  // 2. merge with what's stored
  const stored = await sb("penny_items?select=sku,states,upc,reports", {}, fetchImpl) || [];
  const rows = merge(fresh, stored);

  // 3. fill in full state lists + UPCs for a few items each run (newest activity first)
  const todo = rows.filter(r => r._needsDetail).sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen))).slice(0, MAX_DETAIL_FETCHES);
  for (const r of todo) {
    try {
      const d = parseSkuPage(await getText(`${BASE}/sku/${r.sku}`, fetchImpl));
      if (d.states.length >= r.states.length) { r.states = d.states; r.nstates = Math.max(r.nstates, d.states.length); }
      if (d.upc) r.upc = d.upc;
    } catch (e) { log("detail failed for " + r.sku + ": " + e.message); }
    await sleep(800);
  }
  log(`filled details for ${todo.length} items`);

  // 4. save
  const clean = rows.map(({ _needsDetail, ...r }) => r);
  for (let i = 0; i < clean.length; i += 100) {
    await sb("penny_items?on_conflict=sku", { method: "POST", body: clean.slice(i, i + 100), prefer: "resolution=merge-duplicates,return=minimal" }, fetchImpl);
  }
  const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
  await sb(`penny_items?last_seen=lt.${encodeURIComponent(cutoff)}`, { method: "DELETE", prefer: "return=minimal" }, fetchImpl);
  await sb("meta?on_conflict=key", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
    body: [{ key: "list", value: { updatedAt: new Date().toISOString(), count: clean.length, source: "PennyCentral" } }],
  }, fetchImpl);
  log(`saved ${clean.length} items`);
  return clean;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch(e => { console.error(e.message); process.exit(1); });
}
