import aiRequest from "./ai-field.json" with { type: "json" };
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import moves from "../src/data/moved-posts.json" with { type: "json" };
import { load } from "js-yaml";
import { markdownToPortableText } from "emdash/client";

// EmDash 1.8 maps a Markdown thematic break to a plain "---" paragraph.
function convert(body) {
  // Preserve the blank bullet in the original list. The Markdown converter
  // drops it if no span is present. Never change fenced code or inline code.
  const emptyBullet = "\uE000archive-empty-item";
  if (body.includes(emptyBullet)) throw Error("Reserved list placeholder");
  let fence = null;
  const input = body
    .split("\n")
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker && !fence) fence = marker;
      else if (fence && marker?.startsWith(fence) && line.trim() === marker)
        fence = null;
      return !fence && line.trim() === "-"
        ? line.trimEnd() + " " + emptyBullet
        : line;
    })
    .join("\n");
  return markdownToPortableText(input).map((block) => {
    const spans = block.children;
    if (block._type === "block") {
      for (const span of spans) {
        if (span._type !== "span" || span.marks?.includes("code")) continue;
        if (block.listItem && span.text === emptyBullet) span.text = "";
        // Match Astro's original smart punctuation for ellipses in prose.
        span.text = span.text.replaceAll("...", "…");
      }
    }
    if (
      block.style === "normal" &&
      !block.listItem &&
      spans?.length === 1 &&
      spans[0].text === "---" &&
      !spans[0].marks?.length
    ) {
      return { _type: "break", _key: block._key, style: "line" };
    }
    return block;
  });
}

const routes = [
  ["notes", "Notes", "notes"],
  ["ai_notes", "AI Notes", "ai"],
  ["problems", "Problems", "problems"],
];
const collections = routes.map(([slug, label, path]) => ({
  slug,
  label,
  labelSingular: label.slice(0, -1),
  dateField: "publishedAt",
  urlPattern: "/" + path + "/{slug}",
  supports: ["drafts", "revisions", "preview", "search"],
  fields: [
    {
      slug: "title",
      type: "string",
      label: "Title",
      required: true,
      searchable: true,
    },
    { slug: "description", type: "text", label: "Description" },
    {
      slug: "content",
      type: "portableText",
      label: "Content",
      searchable: true,
    },
    ...(slug === "ai_notes"
      ? [
          aiRequest,
          {
            slug: "sources",
            type: "repeater",
            label: "Sources",
            validation: {
              subFields: [
                {
                  slug: "title",
                  type: "string",
                  label: "Title",
                  required: true,
                },
                { slug: "url", type: "url", label: "URL", required: true },
              ],
            },
          },
          { slug: "model", type: "string", label: "Model" },
          { slug: "researched_at", type: "datetime", label: "Researched at" },
        ]
      : []),
    ...(slug === "problems" || slug === "ai_notes"
      ? [
          { slug: "source", type: "string", label: "Source" },
          { slug: "url", type: "url", label: "Problem URL" },
        ]
      : []),
  ],
}));
const terms = new Map();
const content = { notes: [], ai_notes: [], problems: [] };
// Keep all article bodies out of the Worker bundle.
const local = process.argv.includes("--local");
if (local)
  for (const folder of ["notes", "problems"]) {
    for (const file of readdirSync("src/content/" + folder)
      .filter((name) => name.endsWith(".md"))
      .sort()) {
      const slug = file.slice(0, -3);
      const raw = readFileSync(
        "src/content/" + folder + "/" + slug + ".md",
        "utf8",
      );
      if (!raw.trim()) {
        console.warn("Skipping empty Markdown file", folder + "/" + file);
        continue;
      }
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
      if (!match) throw Error("Missing frontmatter in " + folder + "/" + file);
      const [, meta, body] = match;
      const {
        title,
        description,
        publishedAt,
        draft,
        tags = [],
        source,
        url,
        aiGenerated,
      } = load(meta);
      const isAI = aiGenerated === true || tags.includes("ai-generated");
      if (
        isAI !== Object.hasOwn(moves, slug) ||
        (isAI && moves[slug] !== folder)
      )
        throw Error("Authorship and redirect map disagree for " + file);
      const collection = isAI ? "ai_notes" : folder;
      if (content[collection].some((item) => item.slug === slug))
        throw Error("Duplicate " + slug);
      const tag = tags
        .filter((label) => label !== "ai-generated")
        .map((label) => {
          const key = label.toLowerCase().replaceAll(" ", "-");
          terms.set(key, { slug: key, label });
          return key;
        });
      content[collection].push({
        publishedAt: publishedAt.toISOString(),
        slug,
        status: draft ? "draft" : "published",
        data: {
          title,
          description,
          source,
          url,
          content: convert(body),
        },
        taxonomies: { tag },
      });
    }
  }
if (local && content.ai_notes.length !== Object.keys(moves).length)
  throw Error("Missing source articles for legacy AI redirects");
const schema = {
  defaultLocale: "ko",
  version: "1",
  settings: { title: "leejss" },
  collections,
  taxonomies: [
    {
      name: "tag",
      label: "Tags",
      labelSingular: "Tag",
      hierarchical: false,
      collections: Object.keys(content),
      terms: [...terms.values()],
    },
  ],
};
mkdirSync(".emdash", { recursive: true });
writeFileSync(".emdash/seed.json", JSON.stringify(schema));

if (local) writeFileSync(".emdash/local-content.json", JSON.stringify(content));
