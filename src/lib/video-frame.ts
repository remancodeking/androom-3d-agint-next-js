"use client";

/**
 * Captures a JPEG frame at ~2.5s (clamped to video duration) from a local File or
 * same-origin video stream URL, returning a ready-to-upload File for R2 thumbnails.
 */
export async function captureVideoFrameAsFile(
  source: File | string,
  targetSeconds = 2.5,
  outputName = "auto-thumbnail.jpg",
): Promise<File | null> {
  if (typeof window === "undefined") return null;

  const isFile = source instanceof File;
  const objectUrl = isFile ? URL.createObjectURL(source) : source;
  if (!objectUrl) return null;

  return new Promise<File | null>((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    if (!isFile && objectUrl.startsWith("/")) {
      video.crossOrigin = "anonymous";
    }
    video.src = objectUrl;

    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      if (isFile) {
        URL.revokeObjectURL(objectUrl);
      }
      video.removeAttribute("src");
      video.load();
      resolve(file);
    };

    const timeout = window.setTimeout(() => finish(null), 10000);

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const seekTo =
        dur > targetSeconds + 0.3
          ? targetSeconds
          : dur > 0
            ? Math.min(Math.max(0.4, dur * 0.35), Math.max(0, dur - 0.1))
            : targetSeconds;
      try {
        video.currentTime = seekTo;
      } catch {
        window.clearTimeout(timeout);
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          window.clearTimeout(timeout);
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            window.clearTimeout(timeout);
            if (!blob) {
              finish(null);
              return;
            }
            finish(new File([blob], outputName, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.86,
        );
      } catch {
        window.clearTimeout(timeout);
        finish(null);
      }
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish(null);
    };
  });
}
