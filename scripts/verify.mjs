// Read-only integration checks for the migrated Archive posts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import moves from "../src/data/moved-posts.json" with { type: "json" };

const preview = process.argv.includes("--preview");
const site = "https://www.leejss.im";
const cloudflare = process.argv.includes("--cloudflare");
const live = cloudflare || process.argv.includes("--live");
const baseURL = live
  ? site
  : preview
    ? "http://127.0.0.1:4397"
    : "http://127.0.0.1:4396";
const samples = JSON.parse(readFileSync(".emdash/local-content.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 1360, height: 920 },
  });
  const paths = [];
  const request = async (url, status = 200, tags = []) => {
    const res = await page.request.get(url, { maxRedirects: 0 });
    assert.equal(res.status(), status, url);
    if (cloudflare) {
      // The old reverse proxy also returned cf-ray, so check the final edge too.
      const headers = res.headers();
      assert.equal(headers.server, "cloudflare", url);
      assert.ok(headers["cf-ray"], url);
      assert.equal(headers["x-vercel-id"], undefined, url);
    }
    if (preview) {
      const headers = res.headers();
      for (const tag of tags)
        assert.ok(
          headers["cache-tag"]?.split(",").includes(tag),
          url + " " + tag,
        );
      if (status === 404)
        assert.equal(headers["cloudflare-cdn-cache-control"], "no-store", url);
    }
    return res;
  };
  if (cloudflare) {
    const path = "/notes/weakmap?from=archive&path=a%2Fb";
    for (const [origin, status] of [
      ["https://leejss.im", 307],
      ["http://leejss.im", 307],
      ["http://www.leejss.im", 308],
    ]) {
      const redirect = await request(origin + path, status);
      assert.equal(redirect.headers().location, site + path, origin);
    }
    console.log("Cloudflare redirects preserve paths and query strings");
  }
  const routes = { notes: "/", ai_notes: "/ai", problems: "/problems" };
  for (const [key, rows] of Object.entries(samples)) {
    const channel = key === "ai_notes" ? "ai" : key;
    const route = routes[key];
    await request(route, 200, key === "problems" ? [key, "ai_notes"] : [key]);
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await page.locator(".post-list").waitFor();
    const urls = await page
      .locator(".post-list a")
      .evaluateAll((links) => links.map((l) => l.pathname));
    assert.equal(
      await page
        .locator('nav.archive-menu [aria-current="page"]')
        .getAttribute("href"),
      route,
    );
    const days = await page.locator(".post-date").allTextContents();
    assert.deepEqual(days, [...days].sort().reverse());
    for (const { slug, status, publishedAt } of rows) {
      const path = "/" + channel + "/" + slug;
      const visible = status === "published";
      assert.equal(urls.includes(path), visible, path);
      const res = await request(path, visible ? 200 : 404);
      if (!visible) continue;
      paths.push(path);
      const html = await res.text();
      assert.ok(
        html.includes('rel="canonical" href="' + site + path + '"'),
        path,
      );
      assert.ok(
        html.includes('property="og:url" content="' + site + path + '"'),
        path,
      );
      assert.ok(html.includes('datetime="' + publishedAt + '"'), path);
      if (Object.hasOwn(moves, slug)) {
        const old = "/" + moves[slug] + "/" + slug;
        const redirect = await request(old + "/?from=archive", 301);
        assert.equal(redirect.headers().location, path + "?from=archive");
      }
    }
    if (key === "problems")
      assert.ok(urls.includes("/ai/longest-common-prefix"));
    console.log(key, urls.length, "links");
  }
  const all = Object.keys(samples);
  for (const [url, tags] of [
    ["/rss.xml", all],
    ["/notes/rss.xml", ["notes"]],
    ["/ai/rss.xml", ["ai_notes"]],
  ]) {
    const xml = await (await request(url, 200, tags)).text();
    const items = await page.evaluate(
      (text) =>
        [
          ...new DOMParser()
            .parseFromString(text, "application/xml")
            .querySelectorAll("item"),
        ].map((item) =>
          ["link", "guid", "pubDate"].map(
            (key) => item.querySelector(key)?.textContent,
          ),
        ),
      xml,
    );
    assert.equal(new Set(items.map(([, id]) => id)).size, items.length);
    const expected = paths.filter(
      (path) => url === "/rss.xml" || path.split("/")[1] === url.split("/")[1],
    );
    assert.deepEqual(
      items
        .map(([link]) => link)
        .filter((link) => paths.some((path) => link === site + path + "/"))
        .sort(),
      expected.map((path) => site + path + "/").sort(),
    );
    for (const [link, guid, date] of items) {
      const [channel, slug] = new URL(link).pathname.split("/").filter(Boolean);
      const orig =
        channel === "ai" && Object.hasOwn(moves, slug) ? moves[slug] : channel;
      assert.equal(guid, site + "/" + orig + "/" + slug + "/");
      const row = samples[channel === "ai" ? "ai_notes" : channel]?.find(
        (row) => row.slug === slug,
      );
      if (row) assert.equal(Date.parse(date), Date.parse(row.publishedAt));
    }
    console.log(url, items.length, "items");
  }
  for (const name of ["/sitemap.xml", "/sitemap-index.xml"])
    assert.ok(
      (await (await request(name)).text()).includes(site + "/sitemap-0.xml"),
    );
  const sitemap = await (await request("/sitemap-0.xml", 200, all)).text();
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  );
  assert.equal(new Set(locations).size, locations.length);
  for (const path of [...paths, "/", "/ai", "/problems", "/projects"])
    assert.ok(locations.includes(site + path), path);
  for (const { slug } of samples.notes.filter((row) => row.status === "draft"))
    assert.ok(!sitemap.includes("/" + slug + "<"));
  for (const [slug, folder] of Object.entries(moves))
    assert.ok(!sitemap.includes("/" + folder + "/" + slug + "<"));
  console.log(
    "sitemap",
    locations.length,
    "URLs",
    Object.keys(moves).length,
    "redirects",
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const path of [
    "/notes/understanding-steer-force",
    "/ai/tanstack-query-internals",
    "/problems/merge-two-sorted-lists",
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page
      .locator("pre.astro-code")
      .first()
      .waitFor({ state: "attached", timeout: 15000 });
    if (path.startsWith("/ai/"))
      await page.locator(".mermaid svg").first().waitFor();
    if (path.startsWith("/notes/"))
      assert.equal(await page.locator(".katex").count(), 17);
    if (path.startsWith("/problems/"))
      assert.equal(
        await page.locator(".markdown-content th,.markdown-content td").count(),
        30,
      );
    assert.equal(
      await page
        .locator(".table-of-contents a")
        .evaluateAll(
          (links) =>
            links.filter(
              (a) =>
                !document.getElementById(decodeURIComponent(a.hash.slice(1))),
            ).length,
        ),
      0,
    );
    assert.equal(
      await page.locator(".katex-error,.mermaid .error-icon").count(),
      0,
    );
  }
  assert.deepEqual(errors, []);
  if (preview) await request("/_emdash/api/auth/dev-bypass", 404);
  if (live) {
    // Cloudflare can reject this dev-only URL before the Worker handles it.
    const bypass = await page.request.get("/_emdash/api/auth/dev-bypass", {
      maxRedirects: 0,
    });
    assert.ok(
      [403, 404].includes(bypass.status()),
      "Dev login must be unavailable",
    );
    assert.equal(bypass.headers()["set-cookie"], undefined);
    await request("/api/ai-draft", 401);
    const admin = await request("/_emdash/admin", 302);
    assert.equal(
      new URL(admin.headers().location, site).pathname,
      "/_emdash/admin/login",
    );
  }
  console.log("Verified", paths.length, "published entries on", baseURL);
} finally {
  await browser.close();
}
