import { SITE } from "@/config";
export const GET = () =>
  new Response(
    "User-agent: *\nAllow: /\nDisallow: /_emdash/\n\nSitemap: " +
      SITE.baseURL +
      "/sitemap-index.xml\n",
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
