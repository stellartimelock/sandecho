import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ccCollect, cleanCountry, cleanPath, cleanPlace, shouldCount } from "./collect.mjs";

test("path keeps a short pathname and drops queries", () => {
  assert.equal(cleanPath("/reviews/desert-inn?utm=1"), "/reviews/desert-inn");
  assert.equal(cleanPath("reviews"), "/reviews");
  assert.equal(cleanPath(""), "/");
  assert.equal(cleanPath("/a".repeat(100)).length, 80);
});

test("place and country stay aggregate labels", () => {
  assert.equal(cleanCountry("us"), "US");
  assert.equal(cleanCountry("USA"), "");
  assert.equal(cleanCountry(""), "");
  assert.equal(cleanPlace("  Phoenix \n", 40), "Phoenix");
});

test("bots and prefetches are not counted", () => {
  assert.equal(shouldCount("Mozilla/5.0", ""), true);
  assert.equal(shouldCount("Mozilla/5.0 (compatible; Googlebot/2.1)", ""), false);
  assert.equal(shouldCount("curl/8.0", ""), false);
  assert.equal(shouldCount("", ""), false);
  assert.equal(shouldCount("Mozilla/5.0", "prefetch"), false);
});

test("beacon stores country, region, and city without a raw IP", async () => {
  const writes = [];
  const env = {
    KV: { async get() { return { sites: [{ id: "sandecho" }] }; } },
    VIEWS_DB: { prepare() { return { bind(...args) { return { async run() { writes.push(args); } }; } }; } },
  };
  const call = (ua, site, cf) => ccCollect({
    method: "GET",
    url: `https://app.sandecho.com/c?s=${site}&p=/reviews/desert-inn?utm=1`,
    headers: new Headers({ "user-agent": ua }),
    cf,
  }, env);
  const ok = await call("Mozilla/5.0", "casino-review", { country: "us", region: "Arizona", city: "Phoenix" });
  assert.equal(ok.headers.get("content-type"), "image/gif");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].slice(0, 1), ["casino-review"]);
  assert.equal(writes[0][2], "/reviews/desert-inn");
  assert.equal(writes[0][3], "US");
  assert.equal(writes[0][4], "Arizona");
  assert.equal(writes[0][5], "Phoenix");
  assert.equal(writes[0].some((v) => String(v).includes(".")), false);
  await call("Mozilla/5.0 (compatible; Googlebot/2.1)", "casino-review", { country: "US", city: "Phoenix" });
  await call("Mozilla/5.0", "not-a-site", { country: "US", city: "Phoenix" });
  assert.equal(writes.length, 1);
  await call("Mozilla/5.0", "sandecho", { country: "MX", region: "Jalisco", city: "Guadalajara" });
  assert.equal(writes.length, 2);
  assert.equal(writes[1][3], "MX");
});

test("dashboard snippet can sit inside the worker template literal", () => {
  const src = readFileSync(new URL("./dashboard-geo.js", import.meta.url), "utf8");
  assert.equal(src.includes("`"), false);
  assert.equal(src.includes("${"), false);
  const esc = (s) => String(s);
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const url = (s) => s.links?.[0] || "";
  const S = { hosts: {
    "sandecho.com": { src: "rum", d: { "2026-12-14": [4, 2] }, countries: { US: 9, MX: 2 } },
    "casino-review": { src: "beacon", d: { "2026-12-14": [3, 0] }, since: "2026-12-14", countries: { US: 3 }, places: [{ country: "US", region: "Arizona", city: "Phoenix", views: 3 }], pages: [{ path: "/", views: 3 }] },
  } };
  const D = { sites: [
    { id: "sandecho", links: ["https://sandecho.com/"] },
    { id: "casino-review", links: [] },
  ] };
  const fn = new Function("esc", "hostOf", "url", "S", "D", src + "\nreturn { pack, geo, geoOverview };");
  const api = fn(esc, hostOf, url, S, D);
  const sand = api.pack(D.sites[0]);
  assert.equal(sand.countries.US, 9);
  assert.equal(sand.d["2026-12-14"][0], 4);
  const casino = api.pack(D.sites[1]);
  assert.equal(casino.places[0].city, "Phoenix");
  assert.match(api.geo(D.sites[1]), /Phoenix/);
  assert.match(api.geo(D.sites[0]), /United States/);
  assert.match(api.geoOverview(), /Mexico/);
});
