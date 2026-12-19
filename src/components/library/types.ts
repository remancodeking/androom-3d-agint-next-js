import type {
  FacebookPlatformStatus,
  MediaFolder,
  TikTokPlatformStatus,
  VideoLanguage,
  VideoStatus,
  YouTubePlatformStatus,
} from "@/models";

export interface MediaLibraryItem {
  id: string;
  title: string;
  slug: string;
  description: string;
  tags: string[];
  language: VideoLanguage;
  durationSec: number;
  aspectRatio: "9:16" | "16:9";
  cloudinaryUrl: string;
  cloudinaryPublicId: string;
  thumbnailUrl: string;
  thumbnailPublicId: string;
  folder: MediaFolder;
  status: VideoStatus;
  platformStatus: {
    youtube: {
      status: YouTubePlatformStatus;
      videoId: string;
      url: string;
      scheduledFor: string | null;
      lastUpdatedAt: string | null;
    };
    tiktok: {
      status: TikTokPlatformStatus;
      postId: string;
      lastUpdatedAt: string | null;
    };
    facebook: {
      status: FacebookPlatformStatus;
      postId: string;
      lastUpdatedAt: string | null;
    };
  };
  createdAt: string;
  updatedAt: string;
}

export interface MediaCounts {
  all: number;
  youtube: number;
  tiktok: number;
  facebook: number;
  uploaded: number;
  scheduled: number;
  pending: number;
  deleted: number;
}
