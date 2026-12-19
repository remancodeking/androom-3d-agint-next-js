export const YOUTUBE_CATEGORIES = [
  { id: "28", label: "Science & Technology" },
  { id: "27", label: "Education" },
  { id: "22", label: "People & Blogs" },
  { id: "24", label: "Entertainment" },
  { id: "25", label: "News & Politics" },
  { id: "26", label: "Howto & Style" },
  { id: "19", label: "Travel & Events" },
  { id: "1", label: "Film & Animation" },
  { id: "20", label: "Gaming" },
] as const;

export const CHANNEL_LANGUAGES = [
  { code: "", label: "Default (Not set)" },
  { code: "ur", label: "Urdu (ur)" },
  { code: "en", label: "English (en)" },
  { code: "ar", label: "Arabic (ar)" },
  { code: "hi", label: "Hindi (hi)" },
] as const;

export const CHANNEL_COUNTRIES = [
  { code: "", label: "Default (Not set)" },
  { code: "PK", label: "Pakistan (PK)" },
  { code: "AE", label: "United Arab Emirates (AE)" },
  { code: "SA", label: "Saudi Arabia (SA)" },
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "IN", label: "India (IN)" },
  { code: "CA", label: "Canada (CA)" },
] as const;

export interface ToastNotice {
  id: string;
  type: "success" | "error" | "info";
  message: string;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
