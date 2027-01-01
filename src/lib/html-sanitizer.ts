import sanitizeHtml from "sanitize-html";

/**
 * Strict server-side HTML allowlist for Vidbrix companion articles.
 * Strips <script>, <iframe>, <svg>, <style>, inline event handlers (onerror/onclick/onload),
 * and javascript:/data: URLs to prevent XSS while preserving rich editorial formatting & images.
 */
export const ARTICLE_HTML_SANITIZER_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "del",
    "mark",
    "small",
    "sub",
    "sup",
    "ul",
    "ol",
    "li",
    "blockquote",
    "code",
    "pre",
    "a",
    "img",
    "br",
    "hr",
    "figure",
    "figcaption",
    "span",
    "div",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    code: ["class"],
    pre: ["class"],
    figure: ["class"],
    figcaption: ["class"],
    div: ["class"],
    span: ["class"],
    p: ["class"],
    h1: ["class"],
    h2: ["class"],
    h3: ["class"],
    blockquote: ["class"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: {
    a: ["http", "https", "mailto"],
    img: ["http", "https"],
  },
  allowProtocolRelative: false,
  enforceHtmlBoundary: true,
  disallowedTagsMode: "discard",
  transformTags: {
    a: (_tagName, attribs) => {
      const href = (attribs.href || "").trim();
      const isExternal = /^https?:\/\//i.test(href);
      return {
        tagName: "a",
        attribs: {
          ...attribs,
          href,
          ...(isExternal ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {}),
        },
      };
    },
    img: (_tagName, attribs) => {
      const src = (attribs.src || "").trim();
      // Only permit relative Vidbrix/R2 media URLs or safe http(s) URLs
      const isSafeSrc =
        src.startsWith("/api/public/media") ||
        src.startsWith("/api/media/r2-file") ||
        /^https?:\/\//i.test(src);
      return {
        tagName: "img",
        attribs: {
          src: isSafeSrc ? src : "",
          alt: (attribs.alt || "").slice(0, 240),
          ...(attribs.title ? { title: attribs.title.slice(0, 240) } : {}),
          loading: "lazy",
        },
      };
    },
  },
  exclusiveFilter: (frame) => {
    // Discard any <img> whose src was stripped/invalid
    if (frame.tag === "img" && !frame.attribs.src) {
      return true;
    }
    return false;
  },
};

export function sanitizeArticleHtml(raw: string): string {
  const input = String(raw || "").trim();
  if (!input) return "";
  return sanitizeHtml(input, ARTICLE_HTML_SANITIZER_OPTIONS).trim();
}

export function extractPlainTextFromHtml(htmlOrText: string): string {
  const raw = String(htmlOrText || "");
  if (!raw.trim()) return "";
  const stripped = sanitizeHtml(raw, {
    allowedTags: [],
    allowedAttributes: {},
  });
  return stripped
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasMeaningfulArticleContent(rawHtmlOrText: string): boolean {
  const sanitized = sanitizeArticleHtml(rawHtmlOrText);
  if (!sanitized) return false;
  const plain = extractPlainTextFromHtml(sanitized);
  if (plain.length > 0) return true;
  // Also allow articles that contain at least one valid image
  return /<img\s[^>]*src=["'][^"']+["']/i.test(sanitized);
}
