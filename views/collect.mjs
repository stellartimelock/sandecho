// Beacon + geo rollup for the Sand Echo dashboard worker.
// View totals for sites already on Cloudflare Web Analytics stay on that pull.
// This module records aggregate place counts and, for a site with no analytics
// hostname yet, the daily totals the dashboard already knows how to draw.

const ALWAYS = new Set(["casino-review"]);
let allowCache = { at: 0, ids: null };

export function cleanPath(value) {
  let path = String(value || "/").split("?")[0].split("#")[0];
  if (!path.startsWith("/")) path = "/" + path;
  path = path.replace(/[^a-zA-Z0-9/_\-.]/g, "").slice(0, 80);
  return path || "/";
}

export function cleanPlace(value, max) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

export function cleanCountry(value) {
  const country = String(value || "").toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : "";
}

export function shouldCount(ua, purpose) {
  if (!ua) return false;
  if (/prefetch/i.test(purpose || "")) return false;
  return !/bot|crawl|spider|slurp|facebookexternalhit|headless|wget|curl|python-requests|go-http-client/i.test(ua);
}

async function siteAllowed(env, site) {
  if (ALWAYS.has(site)) return true;
  if (!allowCache.ids || Date.now() - allowCache.at > 300000) {
    const data = env.KV ? await env.KV.get("data", "json") : null;
    allowCache = { at: Date.now(), ids: new Set((data?.sites || []).map((s) => s.id)) };
  }
  return allowCache.ids.has(site);
}

const GIF = Uint8Array.from([
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33, 249, 4, 1, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
]);

function gif(headers) {
  return new Response(GIF, { headers: { ...headers, "content-type": "image/gif" } });
}

export async function ccCollect(request, env) {
  const url = new URL(request.url);
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET" && request.method !== "POST") return new Response("method", { status: 405, headers });
  const site = (url.searchParams.get("s") || "").toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(site)) return gif(headers);
  if (!(await siteAllowed(env, site))) return gif(headers);
  const ua = request.headers.get("user-agent") || "";
  const purpose = request.headers.get("sec-purpose") || request.headers.get("purpose") || "";
  if (!shouldCount(ua, purpose)) return gif(headers);
  const cf = request.cf || {};
  const country = cleanCountry(cf.country);
  const region = cleanPlace(cf.region, 40);
  const city = cleanPlace(cf.city, 40);
  const path = cleanPath(url.searchParams.get("p"));
  const day = new Date().toISOString().slice(0, 10);
  if (env.VIEWS_DB) {
    try {
      await env.VIEWS_DB.prepare(
        "INSERT INTO geo (site, day, path, country, region, city, views) VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT (site, day, path, country, region, city) DO UPDATE SET views = views + 1"
      ).bind(site, day, path, country, region, city).run();
    } catch {
      // A counting failure should not break the page that requested the pixel.
    }
  }
  return gif(headers);
}

export async function addCountries(env, stats, end, start) {
  if (!env.CF_ANALYTICS_TOKEN) return stats;
  const account = env.CF_ACCOUNT_ID || "4ca2482beb5c5ecd67f52cbc47e27974";
  const query = "query($a:String!,$s:Date!,$e:Date!){viewer{accounts(filter:{accountTag:$a}){rumPageloadEventsAdaptiveGroups(limit:2000,filter:{date_geq:$s,date_leq:$e},orderBy:[count_DESC]){count dimensions{requestHost countryName}}}}}";
  const res = await (await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: "Bearer " + env.CF_ANALYTICS_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { a: account, s: start, e: end } }),
  })).json();
  if (res.errors?.length || !res.data) return stats;
  const groups = res.data.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups || [];
  for (const group of groups) {
    const host = String(group.dimensions?.requestHost || "").toLowerCase().replace(/^www\./, "");
    const country = cleanCountry(group.dimensions?.countryName);
    if (!host || !country) continue;
    const row = stats.hosts[host] || (stats.hosts[host] = { src: "rum", d: {} });
    row.countries = row.countries || {};
    row.countries[country] = (row.countries[country] || 0) + (group.count || 0);
  }
  return stats;
}

function hostRow(stats, site) {
  return stats.hosts[site] || (stats.hosts[site] = { src: "beacon", d: {} });
}

export async function attachGeo(env, stats) {
  const out = JSON.parse(JSON.stringify(stats || { hosts: {} }));
  out.hosts = out.hosts || {};
  if (!env.VIEWS_DB) return out;
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [days, places, pages] = await Promise.all([
    env.VIEWS_DB.prepare("SELECT site, day, SUM(views) AS views FROM geo WHERE day >= ? GROUP BY site, day").bind(since).all(),
    env.VIEWS_DB.prepare("SELECT site, country, region, city, SUM(views) AS views FROM geo WHERE day >= ? GROUP BY site, country, region, city ORDER BY views DESC LIMIT 2000").bind(since).all(),
    env.VIEWS_DB.prepare("SELECT site, path, SUM(views) AS views FROM geo WHERE day >= ? GROUP BY site, path ORDER BY views DESC LIMIT 800").bind(since).all(),
  ]);
  for (const row of days.results || []) {
    const host = hostRow(out, row.site);
    host.d = host.d || {};
    if (host.src === "beacon" || !Object.keys(host.d).length) {
      host.src = "beacon";
      host.d[row.day] = [Number(row.views) || 0, 0];
    }
    if (!host.since || row.day < host.since) host.since = row.day;
  }
  const seenPlace = {};
  for (const row of places.results || []) {
    const host = hostRow(out, row.site);
    const list = seenPlace[row.site] || (seenPlace[row.site] = []);
    if (list.length < 20) list.push({ country: row.country || "", region: row.region || "", city: row.city || "", views: Number(row.views) || 0 });
    host.places = list;
    if (host.src === "beacon") {
      host.countries = host.countries || {};
      if (row.country) host.countries[row.country] = (host.countries[row.country] || 0) + (Number(row.views) || 0);
    }
  }
  const seenPage = {};
  for (const row of pages.results || []) {
    const host = hostRow(out, row.site);
    const list = seenPage[row.site] || (seenPage[row.site] = []);
    if (list.length < 12) list.push({ path: row.path || "/", views: Number(row.views) || 0 });
    host.pages = list;
  }
  return out;
}
