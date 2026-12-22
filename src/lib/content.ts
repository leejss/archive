import { getEmDashCollection } from "emdash";
import movedPosts from "@/data/moved-posts.json";

export const channels = {
  notes: { collection: "notes", label: "Notes", href: "/" },
  ai: { collection: "ai_notes", label: "AI Notes", href: "/ai" },
  problems: { collection: "problems", label: "Problems", href: "/problems" },
} as const;

export type Channel = keyof typeof channels;
export const channelKeys = Object.keys(channels) as Channel[];

export function previousChannel(slug: string) {
  return Object.hasOwn(movedPosts, slug)
    ? movedPosts[slug as keyof typeof movedPosts]
    : undefined;
}

export function articleURL(channel: Channel, slug: string) {
  return "/" + channel + "/" + encodeURIComponent(slug);
}

export interface Summary {
  title: string;
  description?: string;
  date: Date;
  path: string;
  previousPath?: string;
  source?: string;
  tags: string[];
}

async function readChannel(channel: Channel) {
  const articles: Summary[] = [];
  let cursor: string | undefined;
  do {
    const page = await getEmDashCollection(channels[channel].collection, {
      status: "published",
      limit: 50,
      cursor,
    });
    if (page.error) throw page.error;
    for (const { data } of page.entries) {
      const { slug, publishedAt } = data;
      if (!slug || !publishedAt || data.status !== "published") continue;
      const old = previousChannel(slug);
      if (old === channel) continue; // Reserved legacy paths always redirect to AI Notes.
      articles.push({
        title: data.title,
        description: data.description,
        date: publishedAt,
        path: articleURL(channel, slug),
        previousPath:
          channel === "ai" && old ? "/" + old + "/" + slug : undefined,
        source: "source" in data ? data.source : undefined,
        tags: data.terms?.tag?.map((term) => term.label) ?? [],
      });
    }
    cursor = page.nextCursor;
  } while (cursor);
  return articles;
}

export async function published(channel?: Channel) {
  // AI-authored solutions have one canonical article, also linked from Problems.
  const groups = !channel
    ? channelKeys
    : channel === "problems"
      ? ([channel, "ai"] as const)
      : [channel];
  const entries = (await Promise.all(groups.map(readChannel))).flat();
  return entries
    .filter(
      (entry) =>
        channel !== "problems" ||
        entry.path.startsWith("/problems/") ||
        entry.source,
    )
    .sort(
      (a, b) =>
        b.date.getTime() - a.date.getTime() || a.path.localeCompare(b.path),
    );
}
