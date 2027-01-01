"use client";

import { BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import type React from "react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { cn, isRtlText } from "@/lib/utils";

export interface ArticleRendererProps {
  content: string;
  readingMinutes?: number;
  collapseThreshold?: number;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950 dark:text-zinc-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.85em] text-zinc-800 dark:bg-zinc-800/90 dark:text-zinc-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function renderBlocks(markdown: string): React.ReactNode[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const nodes: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  let orderedBuffer: string[] = [];

  const flushLists = (keyPrefix: string) => {
    if (listBuffer.length > 0) {
      nodes.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-3 space-y-1.5 pl-5 list-disc text-sm leading-7 text-zinc-700 dark:text-zinc-300"
        >
          {listBuffer.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>,
      );
      listBuffer = [];
    }
    if (orderedBuffer.length > 0) {
      nodes.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="my-3 space-y-1.5 pl-5 list-decimal text-sm leading-7 text-zinc-700 dark:text-zinc-300"
        >
          {orderedBuffer.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>,
      );
      orderedBuffer = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushLists(`b-${idx}`);
      return;
    }

    if (line.startsWith("### ")) {
      flushLists(`h3-${idx}`);
      nodes.push(
        <h3
          key={`h3-${idx}`}
          className="mt-6 mb-2 text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
        >
          {renderInlineFormatting(line.slice(4))}
        </h3>,
      );
      return;
    }

    if (line.startsWith("## ")) {
      flushLists(`h2-${idx}`);
      nodes.push(
        <h2
          key={`h2-${idx}`}
          className="mt-6 mb-2.5 text-lg font-semibold tracking-tight text-zinc-950 first:mt-0 dark:text-zinc-50"
        >
          {renderInlineFormatting(line.slice(3))}
        </h2>,
      );
      return;
    }

    if (line.startsWith("# ")) {
      flushLists(`h1-${idx}`);
      nodes.push(
        <h2
          key={`h1-${idx}`}
          className="mt-6 mb-2.5 text-xl font-semibold tracking-tight text-zinc-950 first:mt-0 dark:text-zinc-50"
        >
          {renderInlineFormatting(line.slice(2))}
        </h2>,
      );
      return;
    }

    if (line.startsWith("- ") || line.startsWith("• ")) {
      if (orderedBuffer.length > 0) flushLists(`sw-${idx}`);
      listBuffer.push(line.slice(2));
      return;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (orderedMatch) {
      if (listBuffer.length > 0) flushLists(`swo-${idx}`);
      orderedBuffer.push(orderedMatch[1]);
      return;
    }

    flushLists(`p-${idx}`);
    nodes.push(
      <p key={`p-${idx}`} className="my-3 text-sm leading-7 text-zinc-700 dark:text-zinc-300">
        {renderInlineFormatting(line)}
      </p>,
    );
  });

  flushLists("end");
  return nodes;
}

function looksLikeHtml(input: string): boolean {
  return /<\/?(p|h[1-6]|div|ul|ol|li|strong|em|b|i|u|blockquote|pre|code|a|img|figure|br|hr|table|span)\b[^>]*>/i.test(
    input,
  );
}

/**
 * Lightweight client-side defense-in-depth strip for live preview mode.
 * Primary strict allowlist sanitization runs server-side via `sanitize-html`.
 */
function stripDangerousClientHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=""');
}

export function ArticleRenderer({
  content,
  readingMinutes = 0,
  collapseThreshold = 480,
}: ArticleRendererProps) {
  const [expanded, setExpanded] = useState(false);

  const trimmed = (content || "").trim();
  const isHtml = useMemo(() => looksLikeHtml(trimmed), [trimmed]);
  const plainLength = useMemo(
    () => (isHtml ? trimmed.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length : trimmed.length),
    [trimmed, isHtml],
  );
  const isLong = plainLength > collapseThreshold || (isHtml && /<img\b/i.test(trimmed) && plainLength > 260);
  const rtl = isRtlText(trimmed.replace(/<[^>]+>/g, " "));

  const safeHtml = useMemo(() => (isHtml ? stripDangerousClientHtml(trimmed) : ""), [isHtml, trimmed]);

  const visibleText = useMemo(() => {
    if (isHtml) return trimmed;
    if (!isLong || expanded) return trimmed;
    const slice = trimmed.slice(0, collapseThreshold);
    const lastBreak = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "));
    return `${(lastBreak > 200 ? slice.slice(0, lastBreak + 1) : slice).trim()}…`;
  }, [trimmed, isHtml, isLong, expanded, collapseThreshold]);

  if (!trimmed) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/40 dark:text-zinc-400">
        No companion article has been written for this video yet.
      </div>
    );
  }

  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3 dark:border-zinc-800/80">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Companion Article &amp; Notes
          </span>
        </div>
        {readingMinutes > 0 ? (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {readingMinutes} min read
          </span>
        ) : null}
      </div>

      <div
        dir={rtl ? "rtl" : "ltr"}
        className={cn(
          "relative max-w-none",
          rtl && "font-urdu text-right",
          isHtml && isLong && !expanded && "max-h-[340px] overflow-hidden",
        )}
      >
        {isHtml ? (
          <div
            className="vidbrix-article-content"
            // Content is strictly allowlist-sanitized server-side via sanitize-html
            // and scrubbed defensively on client for live preview mode.
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        ) : (
          renderBlocks(visibleText)
        )}

        {isLong && !expanded ? (
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-16 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-zinc-900 dark:via-zinc-900/80" />
        ) : null}
      </div>

      {isLong ? (
        <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800/80">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>Read Less</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>See More — Read Full Article</span>
              </>
            )}
          </Button>
        </div>
      ) : null}
    </article>
  );
}
