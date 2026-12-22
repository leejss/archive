// Upgrade an existing local Phase 3 database. Fresh sites get this field from the seed.
import { request } from "playwright";
import field from "./ai-field.json" with { type: "json" };
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const api = await request.newContext({
  baseURL: "http://127.0.0.1:4396/_emdash/api/",
  extraHTTPHeaders: { "X-EmDash-Request": "1" },
  maxRedirects: 0,
});
try {
  await api.get("auth/dev-bypass");
  const path = "schema/collections/ai_notes/fields";
  const res = await api.get(path);
  if (!res.ok()) throw Error("Cannot read AI Notes schema: " + res.status());
  const { data } = await res.json();
  const existing = data.items.find((f) => f.slug === field.slug);
  if (existing && existing.type !== field.type)
    throw Error("Existing AI request field type mismatch");
  if (!existing) {
    const added = await api.post(path, { data: field });
    if (!added.ok()) throw Error("AI request field: " + (await added.text()));
  }
  console.log("AI Notes request field ready.");
} finally {
  await api.dispose();
}

const local = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
if (!local.ARCHIVE_DRAFT_KEY) {
  appendFileSync(
    ".env",
    "\nARCHIVE_DRAFT_KEY=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600 },
  );
  console.log("Local writer key created. Restart the dev server.");
}
