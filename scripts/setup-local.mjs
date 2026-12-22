// One response per article keeps D1 indexing within a request's query budget.
// This script only runs against the local EmDash development server.
import { readFileSync } from "node:fs";
import { request } from "playwright";

const articles = JSON.parse(readFileSync(".emdash/local-content.json", "utf8"));
const api = await request.newContext({
  baseURL: "http://127.0.0.1:4396/_emdash/api/",
  extraHTTPHeaders: { "X-EmDash-Request": "1" },
  maxRedirects: 0,
});
async function send(path, data) {
  const res = data ? await api.post(path, { data }) : await api.get(path);
  const body = await res.json();
  if (!res.ok() || !body.success)
    throw Error(path + " " + JSON.stringify(body.error));
  return body.data;
}
try {
  await send("setup/dev-bypass");
  for (const [key, entries] of Object.entries(articles)) {
    const path = "content/" + key;
    let added = 0;
    for (const { slug, status, data, publishedAt, taxonomies } of entries) {
      // Never overwrite an existing entry or publish a draft from a prior session.
      const check = await api.get(path + "/" + slug);
      if (check.ok()) continue;
      if (check.status() !== 404)
        throw Error(slug + " lookup failed: " + check.status());
      const { item } = await send(path, {
        slug,
        data,
        locale: "ko",
        createdAt: publishedAt,
        taxonomies,
      });
      if (status === "published")
        await send(path + "/" + item.id + "/publish", { publishedAt });
      added++;
    }
    console.log(key, added, "created");
  }
} finally {
  await api.dispose();
}
