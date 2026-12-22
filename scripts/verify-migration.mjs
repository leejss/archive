// Compare the isolated local database with the converted Markdown and original Astro build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { chromium, request } from "playwright";
import moves from "../src/data/moved-posts.json" with { type: "json" };

const baseURL = "http://127.0.0.1:4396";
const baseline = process.argv[2] || ".poc/baseline";
const entries = JSON.parse(readFileSync(".emdash/local-content.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
const admin = await request.newContext({
  baseURL: baseURL + "/_emdash/api/",
  extraHTTPHeaders: { "X-EmDash-Request": "1" },
  maxRedirects: 0,
});
async function api(path, data) {
  const response = data
    ? await admin.post(path, { data })
    : await admin.get(path);
  assert.ok(response.ok(), path + " " + response.status());
  return (await response.json()).data;
}
function snapshot(root) {
  const all = (selector) => [...root.querySelectorAll(selector)];
  const text = (el) => el.textContent.trim().replace(/\s+/g, " ");
  // Astro smartypants changes quotes in prose. Compare code without that normalization.
  const prose = (el) => text(el).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const codes = all("pre").map((el) => el.textContent.trimEnd());
  for (const el of all(".katex"))
    el.replaceWith("$" + el.querySelector("annotation").textContent + "$");
  for (const el of all("pre, style, script")) el.remove();
  return {
    codes,
    text: prose(root).replace(/\s+/g, ""),
    headings: all("h2,h3").map((el) => el.id),
    links: all("a").map((el) => el.getAttribute("href")),
    tables: all("td,th").map(text),
    inlineCode: all("code").map(text),
    strong: all("strong").map(prose),
    lists: all("li").length,
    separators: all("hr").length,
  };
}
try {
  await admin.get("auth/dev-bypass");
  const guest = await browser.newPage({ baseURL, javaScriptEnabled: false });
  const counts = { published: 0, draft: 0, codes: 0, tags: 0 };
  const mismatches = [];
  for (const [collection, rows] of Object.entries(entries)) {
    const root = "content/" + collection;
    const { total } = await api(root + "?limit=100");
    assert.equal(total, rows.length, collection);
    for (const { slug, status, data, publishedAt, taxonomies } of rows) {
      const { item } = await api(root + "/" + slug);
      assert.equal(item.slug, slug);
      assert.equal(item.type, collection);
      assert.equal(item.status, status, slug);
      assert.equal(item.locale, "ko", slug);
      assert.equal(item.createdAt, publishedAt, slug);
      const visible = status === "published";
      assert.equal(item.publishedAt, visible ? publishedAt : null, slug);
      assert.ok(
        isDeepStrictEqual(item.data, data),
        slug + " stored content differs",
      );
      const { terms, unresolved } = await api(
        root + "/" + item.id + "/terms/tag",
      );
      assert.deepEqual(unresolved, [], slug);
      assert.deepEqual(
        terms.map((t) => t.slug).sort(),
        taxonomies.tag.sort(),
        slug,
      );
      counts.tags += terms.length;
      counts[status]++;
      const path =
        "/" + (collection === "ai_notes" ? "ai" : collection) + "/" + slug;
      let response = await guest.request.get(path, { maxRedirects: 0 });
      assert.equal(response.status(), visible ? 200 : 404, slug);
      if (!visible) {
        const { url } = await api(root + "/" + item.id + "/preview-url", {
          expiresIn: "1m",
        });
        const preview = new URL(url, baseURL);
        assert.equal(preview.pathname, path);
        response = await guest.request.get(path + preview.search, {
          maxRedirects: 0,
        });
        assert.equal(response.status(), 200, slug + " signed preview");
        assert.match(response.headers()["cache-control"], /no-store/);
        assert.equal(response.headers()["x-robots-tag"], "noindex");
      }
      const folder = collection === "ai_notes" ? moves[slug] : collection;
      const original = readFileSync(
        baseline +
          "/" +
          (visible ? "dist" : "with-drafts") +
          "/" +
          folder +
          "/" +
          slug +
          "/index.html",
        "utf8",
      );
      const snapshots = [];
      for (const html of [original, await response.text()]) {
        await guest.setContent(html, { waitUntil: "domcontentloaded" });
        snapshots.push(
          await guest.locator(".markdown-content").evaluate(snapshot),
        );
      }
      counts.codes += snapshots[1].codes.length;
      for (const key of Object.keys(snapshots[0])) {
        if (!isDeepStrictEqual(snapshots[0][key], snapshots[1][key]))
          mismatches.push(slug + " " + key);
      }
    }
  }
  console.log(counts);
  assert.deepEqual(mismatches, []);
  assert.deepEqual(counts, { published: 55, draft: 2, codes: 336, tags: 115 });
} finally {
  await admin.dispose();
  await browser.close();
}
