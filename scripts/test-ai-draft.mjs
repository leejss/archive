// Integration test for a disposable local database. Never run against production.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
import { request } from "playwright";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const baseURL = "http://127.0.0.1:4396";
const path = "/api/ai-draft";
const { ARCHIVE_DRAFT_KEY: key } = parseEnv(readFileSync(".env", "utf8"));
const api = await request.newContext({
  baseURL: baseURL + "/_emdash/api/",
  extraHTTPHeaders: { "X-EmDash-Request": "1" },
});
const guest = await request.newContext({ baseURL });
const client = new Client({ name: "archive-test", version: "1" });
const root = "content/ai_notes";
const call = (name, args = {}) => client.callTool({ name, arguments: args });
const topics = async () =>
  JSON.parse((await call("list_ai_topics")).content[0].text).topics;
const write = "create_ai_note_draft";
const post = (data) =>
  guest.post(path, { data, headers: { Authorization: "Bearer " + key } });
async function read(id) {
  const res = await api.get(root + "/" + id);
  assert.ok(res.ok());
  return (await res.json()).data;
}
const prefix = "test-" + Date.now();
async function create(suffix, data, collection = root) {
  const slug = prefix + "-" + suffix;
  const r = await api.post(collection, {
    data: { locale: "ko", slug, data: { title: slug, ...data } },
  });
  assert.ok(r.ok(), await r.text());
  return (await r.json()).data;
}
try {
  await api.get("auth/dev-bypass");
  const current = await api.get(root + "?limit=1");
  assert.equal(
    (await current.json()).data.total,
    0,
    "Run only in an empty test DB",
  );
  assert.equal((await guest.get(path)).status(), 401);
  assert.equal((await guest.post(path, { data: {} })).status(), 401);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["scripts/ai-draft.mjs"],
      env: { ARCHIVE_DRAFT_KEY: key, ARCHIVE_SITE: baseURL },
    }),
  );
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
    write,
    "list_ai_topics",
  ]);
  const regular = await create("personal", {}, "content/notes");
  const unselected = await create("unselected", {});
  const occupied = await create("occupied", {
    ai_requested: true,
    content: [
      {
        _type: "block",
        style: "normal",
        children: [{ _type: "span", text: "Owner text", marks: [] }],
      },
    ],
  });
  const changed = await create("changed", { ai_requested: true });
  const selected = await create("selected", {
    ai_requested: true,
    description: "Keep this",
  });
  const queue = (await topics()).filter((t) => t.title.startsWith(prefix));
  assert.equal(queue.length, 2);
  const { id, revision } = queue.find((t) => t.id === selected.item.id);
  const input = {
    id,
    revision,
    markdown:
      "## 테스트\n\n여기는 비공개 본문입니다.\n\n```js\nconst count = 1;\n```",
    model: "Local test",
    sources: [{ title: "Example", url: "https://example.org/" }],
  };
  for (const extra of [
    { collection: "notes" },
    { status: "published" },
    { slug: "other" },
    { title: "other" },
    { sources: [] },
    { sources: [{ title: "invalid", url: "not a url" }] },
  ]) {
    assert.equal((await post({ ...input, ...extra })).status(), 400);
    assert.equal((await call(write, { ...input, ...extra })).isError, true);
  }
  assert.equal((await call("content_publish", input)).isError, true);
  for (const target of [regular, unselected, occupied]) {
    const r = await post({
      ...input,
      id: target.item.id,
      revision: target._rev,
    });
    assert.equal(r.status(), 409);
  }
  const previous = queue.find((t) => t.id === changed.item.id);
  const edit = await api.put(root + "/" + previous.id, {
    data: {
      _rev: previous.revision,
      data: { title: "Owner changed this", ai_requested: true },
    },
  });
  assert.ok(edit.ok(), await edit.text());
  assert.equal(
    (
      await post({ ...input, id: previous.id, revision: previous.revision })
    ).status(),
    409,
  );
  const refreshed = (await topics()).find((t) => t.id === previous.id);
  assert.notEqual(refreshed.revision, previous.revision);
  const concurrent = {
    ...input,
    id: refreshed.id,
    revision: refreshed.revision,
  };
  const attempts = await Promise.all([post(concurrent), post(concurrent)]);
  assert.deepEqual(attempts.map((r) => r.status()).sort(), [200, 409]);
  const created = await call(write, input);
  assert.ok(!created.isError, created.content[0].text);
  const result = JSON.parse(created.content[0].text);
  assert.equal(
    result.reviewURL,
    baseURL + "/_emdash/admin/content/ai_notes/" + id,
  );
  assert.equal((await post(input)).status(), 409);
  assert.ok(!(await topics()).some((t) => t.id === id));
  const { item } = await read(id);
  assert.equal(item.status, "draft");
  assert.equal(item.publishedAt, null);
  assert.equal(item.data.title, selected.item.data.title);
  assert.equal(item.data.description, "Keep this");
  assert.ok(!item.data.ai_requested);
  assert.deepEqual(item.data.sources, input.sources);
  assert.equal(item.data.model, input.model);
  assert.ok(Date.parse(item.data.researched_at));
  assert.equal(item.data.content[2].code, "const count = 1;");
  assert.equal((await guest.get("/ai/" + item.slug)).status(), 404);
  for (const url of ["/", "/ai", "/rss.xml", "/ai/rss.xml", "/sitemap-0.xml"]) {
    const r = await guest.get(url);
    assert.equal(r.status(), 200);
    assert.ok(!(await r.text()).includes(prefix), url);
  }
  console.log(
    "MCP and server checks passed. Only opted-in topics were filled. They remain private.",
  );
} finally {
  await client.close();
  await guest.dispose();
  await api.dispose();
}
