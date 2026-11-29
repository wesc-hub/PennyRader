// Reads PennyCentral's public penny list pages into plain data.
// Works in Node 18+ and in a browser (no dependencies).

const decode = s => String(s || "")
  .replace(/<!-- -->/g, "")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();

const CATS = [
  ["Lighting", /light|lamp|sconce|chandelier|bulb|lantern|fixture|lumen/i],
  ["Bath & Plumbing", /toilet|faucet|vanity|sink|shower|bath|plumb|tub|drain/i],
  ["Smart Home", /ring |camera|doorbell|smart |blink|wi-?fi|alarm|sensor/i],
  ["Electrical", /outlet|switch|surge|extension cord|battery|batteries|wire|breaker|usb/i],
  ["Flooring", /floor|plank|tile|vinyl|laminate|carpet|rug/i],
  ["Doors & Railing", /door|railing|baluster|post kit|bracket kit|storm door|gate/i],
  ["Storage", /shelving|shelf|storage|bin|tote|cabinet|rack|packout|hand truck|dolly/i],
  ["Outdoor", /mower|grill|garden|sprinkler|hose|patio|outdoor|lawn|plant|snow|leaf|trimmer|fuel/i],
  ["Hardware", /knob|pull|hinge|screw|bolt|nail|hook|anchor|closet|pole/i],
  ["Tools", /drill|saw|wrench|blade|bit|tool|vacuum|stripper|plier|nailer|driver|sander|grinder|hammer/i],
];
export function category(name) { for (const [c, re] of CATS) if (re.test(name)) return c; return "Other"; }

// One page of the list -> items
export function parseListPage(html) {
  const items = [];
  // each card's name element: id="item-<sku>-name" (the "hot-item-" copies are duplicates)
  const re = /id="item-(\d{6,10})-name"/g;
  const starts = [...html.matchAll(re)].map(m => ({ sku: m[1], at: m.index }));
  for (let i = 0; i < starts.length; i++) {
    const { sku, at } = starts[i];
    const from = Math.max(0, html.lastIndexOf('data-testid="penny-card-brand"', at));
    const to = i + 1 < starts.length ? starts[i + 1].at : at + 20000;
    const head = html.slice(from, at);      // this card's brand (just before its name)
    const c = html.slice(at, to);           // everything after this card's name, up to the next card
    const brand = decode((head.match(/data-testid="penny-card-brand"[^>]*>([^<]*)</) || [])[1]);
    // full name is in the "Report Find for <name>" screen-reader text; the heading is truncated
    let name = decode((c.match(/Report Find<span class="sr-only">\s*for\s*(?:<!-- -->)?([^<]+)</) || [])[1]);
    if (!name) name = decode((c.match(/href="\/sku\/\d+">([^<]+)</) || [])[1]);
    const lastSeen = (c.match(/<time[^>]*dateTime="([^"]+)"/i) || [])[1] || null;
    const reports = +((decode((c.match(/>([\d,]+)(?:<!-- -->| )*\s*reports?</) || [])[1]) || "0").replace(/,/g, ""));
    const nstates = +((c.match(/>(\d+) states?</) || [])[1] || 0);
    const states = [...c.matchAll(/data-pc-state="([A-Z]{2})"[\s\S]*?font-mono[^>]*>(\d+)</g)].map(m => ({ st: m[1], n: +m[2] }));
    const orig = +((c.match(/line-through">\$([\d,.]+)</) || [])[1] || "0").replace(/,/g, "") || null;
    // the photo sits just before the brand; only accept a photo whose label matches this card's name,
    // so a card without a photo never borrows a neighbor's
    const title = (html.slice(at, at + 600).match(/title="([^"]*)"/) || [])[1] || "";
    let img = "";
    if (title) {
      const region = html.slice(Math.max(0, from - 4000), at);
      for (const m of region.matchAll(/<img alt="([^"]*)"[^>]*?url=(https%3A%2F%2Fimages\.thdstatic\.com[^&"]+)/g)) {
        if (m[1] === title) img = decode(m[2]);
      }
    }
    items.push({
      sku, name, brand: brand || "—", lastSeen, reports, nstates: Math.max(nstates, states.length),
      states, cat: category(name), orig, image: img ? decodeURIComponent(img) : null,
    });
  }
  // de-duplicate (a SKU can appear in "hot" and in the main list)
  const seen = new Map();
  for (const it of items) if (!seen.has(it.sku)) seen.set(it.sku, it);
  return [...seen.values()];
}

// One SKU page -> full state list + UPC
export function parseSkuPage(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/<!-- -->/g, "").replace(/\s+/g, " ");
  const k = text.indexOf("Where it was found");
  const states = [];
  if (k >= 0) {
    const part = text.slice(k, k + 4000);
    for (const m of part.matchAll(/\b([A-Z]{2}) (\d+) reports?\b/g)) states.push({ st: m[1], n: +m[2] });
  }
  const upc = (html.match(/"gtin13":"(\d{8,14})"/) || [])[1] || null;
  return { states, upc };
}
