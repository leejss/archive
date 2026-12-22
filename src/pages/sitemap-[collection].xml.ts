import type { APIRoute } from "astro";
import { SITE } from "@/config";
import { published } from "@/lib/content";
import { GET as index } from "./sitemap.xml";

export const GET: APIRoute = async ({ params }) => {
  if (params.collection === "index") return index();
  if (params.collection !== "0") return new Response(null, { status: 404 });
  const articles = await published();
  const paths = [
    "/",
    "/ai",
    "/problems",
    "/projects",
    ...articles.map((item) => item.path),
  ];
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      paths
        .map((path) => "<url><loc>" + SITE.baseURL + path + "</loc></url>")
        .join("") +
      "</urlset>",
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
