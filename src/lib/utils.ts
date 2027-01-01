import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatShortDate(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function isRtlText(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

/**
 * Generates a 9:16 vertical Cloudinary video transformation URL for horizontal videos
 * being published as YouTube Shorts (either auto-cropped fill or black-padded letterbox).
 */
export function buildCloudinaryShortUrl(
  cloudinaryUrl: string,
  transform: "fill" | "pad" = "fill",
): string {
  if (!cloudinaryUrl || !cloudinaryUrl.includes("/video/upload/")) {
    return cloudinaryUrl;
  }
  if (cloudinaryUrl.includes("ar_9:16")) {
    return cloudinaryUrl;
  }
  const spec = transform === "pad" ? "c_pad,ar_9:16,b_black" : "c_fill,ar_9:16,g_auto";
  return cloudinaryUrl.replace("/video/upload/", `/video/upload/${spec}/`);
}

export function ensureShortsHashtag(description: string): string {
  const trimmed = description.trim();
  if (/#shorts\b/i.test(trimmed)) return trimmed;
  return trimmed ? `${trimmed}\n\n#Shorts` : "#Shorts";
}

export function ensureShortsTag(tags: string[]): string[] {
  const cleaned = tags.map((t) => t.trim()).filter(Boolean);
  if (cleaned.some((t) => t.toLowerCase() === "shorts")) return cleaned;
  return [...cleaned, "shorts"];
}

/**
 * Appends a channel's Default Description strictly to the VERY END (bottom)
 * of a video description without duplicating if already present.
 * Pure, browser-safe helper (zero server/Mongoose dependencies).
 */
export function appendDefaultDescription(
  baseDescription: string,
  defaultDescription?: string | null,
): string {
  const base = (baseDescription || "").trim();
  const footer = (defaultDescription || "").trim();
  if (!footer) return base;
  if (!base) return footer;
  if (base.endsWith(footer) || base.includes(footer)) {
    return base;
  }
  return `${base}\n\n${footer}`;
}

/**
 * Cross-browser clipboard copy helper that works on HTTPS, localhost,
 * non-HTTPS LAN IPs (where `navigator.clipboard` is undefined), and mobile Safari.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback below.
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

