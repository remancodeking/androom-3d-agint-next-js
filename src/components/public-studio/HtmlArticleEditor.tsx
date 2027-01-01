"use client";

import {
  Bold,
  Code,
  Code2,
  Eye,
  FolderSearch,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Underline,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { ArticleRenderer } from "@/components/public/ArticleRenderer";
import { MediaPickerModal } from "@/components/shared/MediaPickerModal";
import { cn } from "@/lib/utils";

export interface HtmlArticleEditorProps {
  value: string;
  onChange: (html: string) => void;
  channelId: string;
  channelR2Folder: string;
  required?: boolean;
  error?: string | null;
}

type EditorMode = "visual" | "html" | "preview";

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function HtmlArticleEditor({
  value,
  onChange,
  channelId,
  channelR2Folder,
  required = true,
  error,
}: HtmlArticleEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const lastExternalValue = useRef<string>(value);

  const [mode, setMode] = useState<EditorMode>("visual");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [r2PickerOpen, setR2PickerOpen] = useState(false);

  // Sync external value into contentEditable when switching back to visual mode or resetting form
  useEffect(() => {
    if (mode !== "visual") return;
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== value) {
      el.innerHTML = value || "";
      lastExternalValue.current = value;
    }
  }, [value, mode]);

  const emitVisualChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastExternalValue.current = html;
    onChange(html);
  };

  const runCmd = (command: string, arg?: string) => {
    if (mode !== "visual") return;
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    emitVisualChange();
  };

  const insertHtmlSnippet = (snippet: string) => {
    if (mode === "html") {
      onChange(`${value ? `${value}\n` : ""}${snippet}`);
      return;
    }
    if (mode === "preview") {
      setMode("visual");
      setTimeout(() => {
        onChange(`${value ? `${value}\n` : ""}${snippet}`);
      }, 0);
      return;
    }
    editorRef.current?.focus();
    const ok = document.execCommand("insertHTML", false, snippet);
    if (!ok && editorRef.current) {
      editorRef.current.innerHTML = `${editorRef.current.innerHTML}${snippet}`;
    }
    emitVisualChange();
  };

  const handleInsertLink = () => {
    const raw = window.prompt("Enter URL (https://...):", "https://");
    if (!raw) return;
    const url = raw.trim();
    if (!/^https?:\/\/|^mailto:|^\//i.test(url)) {
      setImageError("Only http://, https://, mailto:, or relative / links are allowed.");
      return;
    }
    setImageError(null);
    if (mode === "visual") {
      editorRef.current?.focus();
      const selection = window.getSelection();
      if (selection && selection.toString().trim()) {
        runCmd("createLink", url);
      } else {
        insertHtmlSnippet(
          `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeAttr(url)}</a>`,
        );
      }
    } else {
      insertHtmlSnippet(
        `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">Link text</a>`,
      );
    }
  };

  const handleInsertCodeBlock = () => {
    insertHtmlSnippet(`<pre><code>// Code snippet\n</code></pre><p><br></p>`);
  };

  const handleInsertImageUrl = (src: string, alt: string) => {
    const safeAlt = escapeAttr(alt || "Article illustration");
    const safeSrc = escapeAttr(src);
    insertHtmlSnippet(
      `<figure><img src="${safeSrc}" alt="${safeAlt}" loading="lazy" /><figcaption>${safeAlt}</figcaption></figure><p><br></p>`,
    );
  };

  const handleArticleImageUpload = async (file: File) => {
    setImageError(null);
    if (!file.type.startsWith("image/")) {
      setImageError("Please choose a JPG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageError("Article image must be 10 MB or smaller.");
      return;
    }

    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("channelId", channelId);
      fd.append("kind", "article_image");

      const res = await fetch("/api/studio/r2-upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        public_url?: string;
        secure_url?: string;
      };
      if (!res.ok || !(json.public_url || json.secure_url)) {
        setImageError(json.error || "Failed to upload article image to Cloudflare R2.");
        return;
      }
      const imageUrl = json.public_url || json.secure_url || "";
      const altText = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      handleInsertImageUrl(imageUrl, altText);
    } catch {
      setImageError("Network error while uploading article image.");
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const toolbarBtn =
    "inline-flex h-7 items-center justify-center gap-1 rounded px-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/80 disabled:opacity-40 cursor-pointer dark:text-zinc-200 dark:hover:bg-zinc-800";

  return (
    <div className="space-y-1.5">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) void handleArticleImageUpload(picked);
        }}
      />

      {/* Label + Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Companion Article (Rich Text / HTML){" "}
          {required ? <span className="text-red-500">*</span> : null}
        </label>

        <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[11px] dark:border-zinc-800">
          {(
            [
              { id: "visual", label: "Visual" },
              { id: "html", label: "HTML", icon: Code2 },
              { id: "preview", label: "Preview", icon: Eye },
            ] as const
          ).map((tab) => {
            const Icon = "icon" in tab ? tab.icon : null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
                  mode === tab.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                )}
              >
                {Icon ? <Icon className="h-3 w-3" /> : null}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editor Container */}
      <div
        className={cn(
          "overflow-hidden rounded-xl border bg-white dark:bg-zinc-950",
          error
            ? "border-red-400 dark:border-red-500/60"
            : "border-zinc-200 dark:border-zinc-800",
        )}
      >
        {/* Formatting Toolbar */}
        {mode !== "preview" ? (
          <div className="flex flex-wrap items-center gap-1 border-b border-zinc-200 bg-zinc-50 px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            {mode === "visual" ? (
              <>
                <button type="button" className={toolbarBtn} title="Heading 1" onClick={() => runCmd("formatBlock", "H1")}>
                  <Heading1 className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Heading 2" onClick={() => runCmd("formatBlock", "H2")}>
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Heading 3" onClick={() => runCmd("formatBlock", "H3")}>
                  <Heading3 className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Paragraph" onClick={() => runCmd("formatBlock", "P")}>
                  <span className="text-[11px] font-semibold">P</span>
                </button>

                <span className="mx-0.5 h-4 w-px bg-zinc-200 dark:bg-zinc-700" />

                <button type="button" className={toolbarBtn} title="Bold" onClick={() => runCmd("bold")}>
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Italic" onClick={() => runCmd("italic")}>
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Underline" onClick={() => runCmd("underline")}>
                  <Underline className="h-3.5 w-3.5" />
                </button>

                <span className="mx-0.5 h-4 w-px bg-zinc-200 dark:bg-zinc-700" />

                <button type="button" className={toolbarBtn} title="Bullet List" onClick={() => runCmd("insertUnorderedList")}>
                  <List className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Numbered List" onClick={() => runCmd("insertOrderedList")}>
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Blockquote" onClick={() => runCmd("formatBlock", "BLOCKQUOTE")}>
                  <Quote className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Code Block" onClick={handleInsertCodeBlock}>
                  <Code className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Divider" onClick={() => runCmd("insertHorizontalRule")}>
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={toolbarBtn} title="Insert Link" onClick={handleInsertLink}>
                  <Link2 className="h-3.5 w-3.5" />
                </button>

                <span className="mx-0.5 h-4 w-px bg-zinc-200 dark:bg-zinc-700" />
              </>
            ) : null}

            <button
              type="button"
              className={toolbarBtn}
              disabled={uploadingImage}
              title={`Upload image to channels/${channelR2Folder}/articles/images/`}
              onClick={() => imageInputRef.current?.click()}
            >
              {uploadingImage ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              <span>{uploadingImage ? "Uploading..." : "Upload Image"}</span>
            </button>

            <button
              type="button"
              className={toolbarBtn}
              title="Insert an existing image from Cloudflare R2"
              onClick={() => setR2PickerOpen(true)}
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>Pick R2 Image</span>
            </button>
          </div>
        ) : null}

        {/* Editor Body */}
        {mode === "visual" ? (
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitVisualChange}
            onBlur={emitVisualChange}
            data-placeholder="Write your companion article here... Use the toolbar above for headings, lists, code blocks, links, or insert images."
            className={cn(
              "vidbrix-article-content min-h-[220px] max-h-[380px] overflow-y-auto px-4 py-3 text-sm leading-7 text-zinc-800 focus:outline-none dark:text-zinc-200",
              "empty:before:pointer-events-none empty:before:text-zinc-400 empty:before:content-[attr(data-placeholder)]",
            )}
          />
        ) : mode === "html" ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={`<h2>How It Works</h2>\n<p>Write or paste clean HTML here. Unsafe scripts and event handlers are automatically stripped on save.</p>`}
            className="w-full resize-y bg-zinc-950 p-3.5 font-mono text-xs leading-6 text-emerald-300 placeholder:text-zinc-500 focus:outline-none"
          />
        ) : (
          <div className="max-h-[380px] overflow-y-auto p-3">
            <ArticleRenderer content={value} collapseThreshold={99999} />
          </div>
        )}
      </div>

      {/* Helper & Error Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span>
          Article images upload to{" "}
          <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">
            channels/{channelR2Folder}/articles/images/
          </code>{" "}
          · XSS-sanitized on save
        </span>
        {required ? <span>Required before publishing</span> : null}
      </div>

      {imageError ? (
        <p className="text-xs text-red-600 dark:text-red-400">{imageError}</p>
      ) : null}
      {error ? <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p> : null}

      <MediaPickerModal
        open={r2PickerOpen}
        onClose={() => setR2PickerOpen(false)}
        channelId={channelId}
        accept="image"
        defaultFilter="image"
        title="Insert Image from Cloudflare R2"
        description="Choose any uploaded thumbnail or article image from your Cloudflare R2 storage."
        confirmLabel="Insert Image"
        onSelect={(media) => {
          handleInsertImageUrl(media.publicUrl || media.url, media.title);
        }}
      />
    </div>
  );
}
