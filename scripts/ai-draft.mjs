// Manual writer. No CMS credentials, publishing methods or scheduler.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { draftInput } from "../src/lib/draft-input.mjs";

// Use only a key paired with its intended site. Explicit site overrides must
// supply their own credentials and cannot inherit the production key.
const file = new URL("../.env.writer", import.meta.url);
const writer =
  !process.env.ARCHIVE_SITE &&
  !process.env.ARCHIVE_DRAFT_KEY &&
  existsSync(file)
    ? parseEnv(readFileSync(file, "utf8"))
    : {};
const base = new URL(
  process.env.ARCHIVE_SITE ?? writer.ARCHIVE_SITE ?? "http://127.0.0.1:4396",
);
const local = base.origin === "http://127.0.0.1:4396";
if (!local && base.protocol !== "https:") throw Error("HTTPS required");
const key =
  process.env.ARCHIVE_DRAFT_KEY ??
  writer.ARCHIVE_DRAFT_KEY ??
  (local &&
    parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"))
      .ARCHIVE_DRAFT_KEY);
if (!key) throw Error("Missing ARCHIVE_DRAFT_KEY");

async function send(input) {
  const response = await fetch(new URL("/api/ai-draft", base), {
    method: input ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: input ? JSON.stringify(input) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw Error(
      response.status === 409
        ? "Topic changed or unavailable. Read the list again."
        : "Draft API error " + response.status,
    );
  const result = await response.json();
  if (input) result.reviewURL = new URL(result.reviewPath, base).href;
  return result;
}

async function run(input) {
  try {
    const result = await send(input);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error.message }] };
  }
}

if (process.argv[2] === "topics") {
  console.log(JSON.stringify(await send(), null, 2));
} else if (process.argv[2] === "write") {
  const input = draftInput.safeParse(JSON.parse(readFileSync(0, "utf8")));
  if (!input.success)
    throw Error("Expected id, revision, markdown, model and sources");
  console.log(JSON.stringify(await send(input.data), null, 2));
} else if (process.argv.length === 2) {
  const server = new McpServer({ name: "archive-ai-drafts", version: "1.0.0" });
  server.registerTool(
    "list_ai_topics",
    {
      description:
        "List empty AI Notes drafts explicitly selected by the owner. Use only the topic the owner chooses.",
      inputSchema: {},
    },
    () => run(),
  );
  server.registerTool(
    "create_ai_note_draft",
    {
      description:
        "Fill the selected empty draft once. Use its exact id and revision, Markdown body without a title, the writer model and verified HTTPS sources. The owner reviews and publishes.",
      inputSchema: draftInput,
    },
    run,
  );
  await server.connect(new StdioServerTransport());
} else throw Error("Use topics, write, or no argument for MCP");
