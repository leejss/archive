import rss from "@astrojs/rss";
import { SITE } from "@/config";
import { channels, published } from "./content";

export async function feed(channel?: "notes" | "ai") {
  const articles = await published(channel);
  return rss({
    site: SITE.baseURL,
    title: channel ? SITE.title + " · " + channels[channel].label : SITE.title,
    description: SITE.description,
    customData: "<language>" + SITE.defaultLanguage + "</language>",
    items: articles.map((article) => ({
      title: article.title,
      description:
        article.description ??
        (article.source ? article.source + " 문제 풀이" : SITE.description),
      link: article.path,
      pubDate: article.date,
      categories: article.tags,
      // Subscribers should not receive moved posts as new entries.
      customData: article.previousPath
        ? '<guid isPermaLink="true">' +
          SITE.baseURL +
          article.previousPath +
          "/</guid>"
        : undefined,
    })),
  });
}
