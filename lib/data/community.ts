export type ForumChannel = {
  id: string;
  slug: string;
  name: string;
  topic: string;
  createdAt: string;
  createdByName: string;
  postCount: number;
};

export type ForumPost = {
  id: string;
  channelId: string;
  parentId: string | null;
  at: string;
  authorName: string;
  title: string;
  text: string;
  replyCount: number;
};

export type CommunitySnapshot = {
  channels: ForumChannel[];
  posts: ForumPost[];
};

export const DEFAULT_CHANNELS: Array<{ slug: string; name: string; topic: string }> = [
  { slug: "general", name: "General", topic: "Anything about this company and its shareholders." },
  { slug: "business", name: "Business", topic: "Opportunities, partnerships, and deals." },
  { slug: "market", name: "Market", topic: "Prices, timing, and what people are seeing." },
  { slug: "ideas", name: "Ideas", topic: "Products, AI, and what comes next." },
];
