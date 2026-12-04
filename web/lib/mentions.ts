export type Mention = {
  platform: "tiktok" | "facebook" | "web";
  url: string;
  author: string | null;
  purposes: string[];
  posted_at: string;
};

export const PLATFORM = { tiktok: "TikTok", facebook: "Facebook", web: "Web" } as const;

const who = (m: Mention) => (m.author ?? m.url).toLowerCase();

/** Đếm theo người đăng: một kênh đăng nhiều bài chỉ tính một nguồn. */
export const countSources = (mentions: Mention[]) =>
  new Set(mentions.map(who)).size;

/** Tiêu chí được gợi ý, nhiều nguồn nhất đứng trước. */
export function purposeCounts(
  mentions: Mention[],
): { key: string; sources: number }[] {
  const keys = new Set(mentions.flatMap((m) => m.purposes));
  return [...keys]
    .map((key) => ({
      key,
      sources: countSources(mentions.filter((m) => m.purposes.includes(key))),
    }))
    .sort((a, b) => b.sources - a.sources || a.key.localeCompare(b.key));
}
