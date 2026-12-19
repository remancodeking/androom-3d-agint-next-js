import type { PlatformName, PlatformPostMode, PlaylistPrivacy, UploadJobStatus, VideoLanguage, VideoStatus } from "@/models";

export interface MockVideoItem {
  id: string;
  title: string;
  subtitle?: string;
  slug: string;
  description: string;
  tags: string[];
  language: VideoLanguage;
  durationSec: number;
  aspectRatio: "9:16" | "16:9";
  cloudinaryUrl: string;
  status: VideoStatus;
  privacy: PlaylistPrivacy;
  updatedAt: string;
  platforms: {
    youtube: UploadJobStatus | "none";
    tiktok: UploadJobStatus | "none";
    facebook: UploadJobStatus | "none";
  };
}

export interface MockUploadJob {
  id: string;
  videoId: string;
  videoTitle: string;
  language: VideoLanguage;
  platform: PlatformName;
  format: "Short" | "Video" | "Reel" | "Draft";
  status: UploadJobStatus;
  scheduledFor?: string;
  updatedAt: string;
  externalUrl?: string;
  errorMessage?: string;
  caption?: string;
  hashtags?: string[];
}

export interface MockPlaylist {
  id: string;
  title: string;
  description: string;
  videoCount: number;
  privacy: PlaylistPrivacy;
  externalPlaylistId: string;
  updatedAt: string;
}

export interface MockPlatformAccount {
  platform: PlatformName;
  accountName: string;
  handle: string;
  connected: boolean;
  mode: PlatformPostMode;
  followersLabel: string;
  lastSyncedAt: string;
}

export const MOCK_PLATFORM_ACCOUNTS: Record<PlatformName, MockPlatformAccount> = {
  youtube: {
    platform: "youtube",
    accountName: "Tech & Systems Urdu",
    handle: "@techsystemsurdu",
    connected: false,
    mode: "direct_post",
    followersLabel: "—",
    lastSyncedAt: "2026-12-19T08:15:00Z",
  },
  tiktok: {
    platform: "tiktok",
    accountName: "Tech Systems Studio",
    handle: "@techsystems.studio",
    connected: false,
    mode: "draft_inbox",
    followersLabel: "—",
    lastSyncedAt: "2026-12-19T08:10:00Z",
  },
  facebook: {
    platform: "facebook",
    accountName: "Tech & Systems Official Page",
    handle: "fb.com/techsystemsofficial",
    connected: false,
    mode: "direct_post",
    followersLabel: "—",
    lastSyncedAt: "2026-12-19T07:55:00Z",
  },
};

export const MOCK_VIDEOS: MockVideoItem[] = [
  {
    id: "vid-01",
    title: "ایئر لائن ٹکٹ کی قیمت ہر گھنٹے کیوں بدلتی ہے؟",
    subtitle: "Why Airline Ticket Prices Keep Changing (Dynamic Pricing & Fare Buckets)",
    slug: "airline-pricing-urdu",
    description:
      "A 1-minute vertical 3D breakdown explaining airline fare buckets, live demand algorithms, and why browser cookies are mostly a myth.",
    tags: ["airline pricing", "urdu explainer", "shorts", "dynamic pricing", "travel"],
    language: "ur",
    durationSec: 58,
    aspectRatio: "9:16",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/airline-pricing-urdu.mp4",
    status: "published",
    privacy: "public",
    updatedAt: "2026-12-19T07:05:00Z",
    platforms: { youtube: "uploaded", tiktok: "pending", facebook: "scheduled" },
  },
  {
    id: "vid-02",
    title: "سمندر کے نیچے انٹرنیٹ کیبلز کیسے کام کرتی ہیں؟",
    subtitle: "How Undersea Internet Cables Work — 3D + Global Map Documentary",
    slug: "undersea-cables-urdu",
    description:
      "3-minute calm documentary covering submarine fiber optic layers, optical repeaters, cable-laying ships, and coastal landing stations.",
    tags: ["internet", "undersea cables", "fiber optics", "urdu documentary", "technology"],
    language: "ur",
    durationSec: 184,
    aspectRatio: "9:16",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/undersea-cables-urdu.mp4",
    status: "scheduled",
    privacy: "public",
    updatedAt: "2026-12-19T06:20:00Z",
    platforms: { youtube: "scheduled", tiktok: "pending", facebook: "uploaded" },
  },
  {
    id: "vid-03",
    title: "How APIs Power Every Modern App in 60 Seconds",
    subtitle: "Client → API Server → Database Visual Loop",
    slug: "api-explainer-en",
    description:
      "Fast 3D visual breakdown of HTTP requests, authentication checks, database queries, and 200 OK JSON responses.",
    tags: ["api", "webdev", "programming", "software engineering", "shorts"],
    language: "en",
    durationSec: 60,
    aspectRatio: "9:16",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/api-explainer-en.mp4",
    status: "published",
    privacy: "public",
    updatedAt: "2026-12-18T16:40:00Z",
    platforms: { youtube: "uploaded", tiktok: "uploaded", facebook: "uploaded" },
  },
  {
    id: "vid-04",
    title: "كيف تعمل بطاقات الدفع البنكية في ثوانٍ معدودة؟",
    subtitle: "How Credit Card Networks Authorize Payments in Milliseconds",
    slug: "card-payments-ar",
    description:
      "Arabic MSA animated explainer showing card terminals, payment gateways, acquiring banks, and fraud scoring in under 90 seconds.",
    tags: ["fintech", "arabic explainer", "payments", "banking", "reels"],
    language: "ar",
    durationSec: 76,
    aspectRatio: "9:16",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/card-payments-ar.mp4",
    status: "pending",
    privacy: "unlisted",
    updatedAt: "2026-12-18T12:15:00Z",
    platforms: { youtube: "pending", tiktok: "pending", facebook: "none" },
  },
  {
    id: "vid-05",
    title: "Why GPS Satellites Need Einstein's Relativity",
    subtitle: "Atomic Clocks & Orbital Time Dilation Explained",
    slug: "gps-relativity-en",
    description:
      "Map + 3D orbital explainer demonstrating why GPS accuracy drifts by 10km/day without relativistic clock correction.",
    tags: ["gps", "physics", "satellites", "science", "explainer"],
    language: "en",
    durationSec: 142,
    aspectRatio: "16:9",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/gps-relativity-en.mp4",
    status: "draft",
    privacy: "private",
    updatedAt: "2026-12-17T19:00:00Z",
    platforms: { youtube: "none", tiktok: "none", facebook: "none" },
  },
  {
    id: "vid-06",
    title: "اے آئی ایجنٹس نوکریوں کا مستقبل کیسے بدل رہے ہیں؟",
    subtitle: "How AI Agents Are Reshaping Repetitive Work",
    slug: "ai-agents-work-urdu",
    description:
      "Vertical 3D Short exploring human + AI workflows across research, coding, and customer support.",
    tags: ["ai agents", "future of work", "urdu tech", "automation", "shorts"],
    language: "ur",
    durationSec: 61,
    aspectRatio: "9:16",
    cloudinaryUrl: "https://res.cloudinary.com/demo/video/upload/ai-agents-work-urdu.mp4",
    status: "failed",
    privacy: "unlisted",
    updatedAt: "2026-12-17T10:30:00Z",
    platforms: { youtube: "uploaded", tiktok: "failed", facebook: "pending" },
  },
];

export const MOCK_UPLOAD_JOBS: MockUploadJob[] = [
  {
    id: "job-101",
    videoId: "vid-01",
    videoTitle: "ایئر لائن ٹکٹ کی قیمت ہر گھنٹے کیوں بدلتی ہے؟",
    language: "ur",
    platform: "youtube",
    format: "Short",
    status: "uploaded",
    updatedAt: "2026-12-19T07:05:00Z",
    externalUrl: "https://youtube.com/shorts/demo-airline-ur",
    caption: "صبح فلائٹ کی ٹکٹ سستی اور شام کو مہنگی کیوں؟ #Shorts #UrduTech",
    hashtags: ["Shorts", "UrduTech", "AirlinePricing", "TravelTips"],
  },
  {
    id: "job-102",
    videoId: "vid-01",
    videoTitle: "ایئر لائن ٹکٹ کی قیمت ہر گھنٹے کیوں بدلتی ہے؟",
    language: "ur",
    platform: "tiktok",
    format: "Draft",
    status: "pending",
    updatedAt: "2026-12-19T07:10:00Z",
    caption: "فلائٹ کی ٹکٹ مہنگی ہونے کے پیچھے اصل سسٹم کیا ہے؟",
    hashtags: ["urduexplainer", "travelhacks", "dynamicpricing", "learnontiktok"],
  },
  {
    id: "job-103",
    videoId: "vid-01",
    videoTitle: "ایئر لائن ٹکٹ کی قیمت ہر گھنٹے کیوں بدلتی ہے؟",
    language: "ur",
    platform: "facebook",
    format: "Reel",
    status: "scheduled",
    scheduledFor: "2026-12-20T14:00:00Z",
    updatedAt: "2026-12-19T07:12:00Z",
    caption: "کیا براؤزر کوکیز واقعی فلائٹ کی قیمت بڑھاتی ہیں؟ مکمل حقیقت جانیں۔",
    hashtags: ["Reels", "UrduTech", "Aviation"],
  },
  {
    id: "job-104",
    videoId: "vid-02",
    videoTitle: "سمندر کے نیچے انٹرنیٹ کیبلز کیسے کام کرتی ہیں؟",
    language: "ur",
    platform: "youtube",
    format: "Video",
    status: "scheduled",
    scheduledFor: "2026-12-20T16:30:00Z",
    updatedAt: "2026-12-19T06:25:00Z",
    caption: "دنیا بھر کا انٹرنیٹ سمندر کے نیچے کیسے چلتا ہے؟ 3D ویڈیو",
    hashtags: ["Internet", "SubmarineCables", "UrduDocumentary"],
  },
  {
    id: "job-105",
    videoId: "vid-03",
    videoTitle: "How APIs Power Every Modern App in 60 Seconds",
    language: "en",
    platform: "tiktok",
    format: "Draft",
    status: "uploaded",
    updatedAt: "2026-12-18T17:00:00Z",
    externalUrl: "https://tiktok.com/@techsystems.studio/video/demo",
    caption: "Every tap triggers an invisible race in milliseconds. Here is how APIs work.",
    hashtags: ["coding", "api", "softwareengineer", "tech"],
  },
  {
    id: "job-106",
    videoId: "vid-02",
    videoTitle: "سمندر کے نیچے انٹرنیٹ کیبلز کیسے کام کرتی ہیں؟",
    language: "ur",
    platform: "facebook",
    format: "Video",
    status: "uploaded",
    updatedAt: "2026-12-18T15:10:00Z",
    externalUrl: "https://facebook.com/techsystemsofficial/videos/demo",
    caption: "سمندر کے گہرے اندھیرے میں بچھائی گئی انٹرنیٹ کیبلز کی کہانی۔",
    hashtags: ["Technology", "UrduExplainer"],
  },
  {
    id: "job-107",
    videoId: "vid-06",
    videoTitle: "اے آئی ایجنٹس نوکریوں کا مستقبل کیسے بدل رہے ہیں؟",
    language: "ur",
    platform: "tiktok",
    format: "Draft",
    status: "failed",
    updatedAt: "2026-12-17T11:00:00Z",
    errorMessage: "TikTok access token not configured. Connect app in Settings.",
    caption: "اے آئی ایجنٹس کے دور میں کون آگے بڑھے گا؟",
    hashtags: ["ai", "urdutech", "futureofwork"],
  },
  {
    id: "job-108",
    videoId: "vid-04",
    videoTitle: "كيف تعمل بطاقات الدفع البنكية في ثوانٍ معدودة؟",
    language: "ar",
    platform: "youtube",
    format: "Short",
    status: "pending",
    updatedAt: "2026-12-18T12:20:00Z",
    caption: "رحلة معاملة البطاقة البنكية في أقل من ثانية.",
    hashtags: ["تقنية", "فنتك", "Shorts"],
  },
];

export const MOCK_PLAYLISTS: MockPlaylist[] = [
  {
    id: "pl-01",
    title: "Hidden Systems Explained (Urdu 3D)",
    description: "Short visual deep-dives into everyday tech, aviation, finance, and global infrastructure.",
    videoCount: 14,
    privacy: "public",
    externalPlaylistId: "PL-agent-hidden-ur",
    updatedAt: "2026-12-19T07:05:00Z",
  },
  {
    id: "pl-02",
    title: "60-Second Engineering Shorts",
    description: "Fast English explainers on APIs, databases, distributed systems, and cloud architecture.",
    videoCount: 9,
    privacy: "public",
    externalPlaylistId: "PL-agent-eng-en",
    updatedAt: "2026-12-18T16:40:00Z",
  },
  {
    id: "pl-03",
    title: "Arabic FinTech & Infrastructure",
    description: "Modern Standard Arabic visual explainers for MENA audiences.",
    videoCount: 4,
    privacy: "unlisted",
    externalPlaylistId: "PL-agent-fintech-ar",
    updatedAt: "2026-12-18T12:15:00Z",
  },
];
