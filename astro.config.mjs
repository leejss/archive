// @ts-check
import { defineConfig, memoryCache } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import emdash from "emdash/astro";
import mermaid from "astro-mermaid";
import { SITE } from "./src/config";

const notes = { maxAge: 300, tags: ["notes"] };
const ai = { maxAge: 300, tags: ["ai_notes"] };
const problems = { maxAge: 300, tags: ["problems", "ai_notes"] };
const all = { maxAge: 300, tags: ["notes", "ai_notes", "problems"] };

export default defineConfig({
  site: SITE.baseURL,
  output: "server",
  adapter: cloudflare(),
  i18n: { defaultLocale: "ko", locales: ["ko"] },
  devToolbar: { enabled: false },
  vite: { resolve: { alias: { "@": "/src" } } },
  // Local workerd does not implement Workers Cache purge. Exercise tag invalidation
  // with Astro's memory provider only in the isolated cache integration test.
  cache: {
    provider:
      process.env.ARCHIVE_TEST_CACHE === "memory"
        ? memoryCache()
        : cacheCloudflare(),
  },
  routeRules: {
    "/": notes,
    "/ai": ai,
    "/problems": problems,
    "/rss.xml": all,
    "/notes/rss.xml": notes,
    "/ai/rss.xml": ai,
    "/sitemap-0.xml": all,
  },
  integrations: [
    react(),
    emdash({
      database: d1({ binding: "DB", session: "auto", coalesce: true }),
      storage: r2({ binding: "MEDIA" }),
    }),
    mermaid({ theme: "forest", autoTheme: true }),
  ],
});
