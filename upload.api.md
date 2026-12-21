# Agent App — AI Video Upload & Publishing API Guide (`upload.api.md`)

This file is the authoritative instruction guide for **Antigravity** (and any AI automation agent) interacting with the Agent App automation API (`/api/v1/*`).

---

## 1. Local Credential File (`.api`) & Explicit Destination IDs

Before calling any endpoint, read credentials from the gitignored local `.api` file (`agent-app/.api` or workspace root `.api`), or copy any destination ID directly from **Settings → API Access → Connected Accounts & Destination IDs**:

```ini
APP_URL=https://your-agent-app-domain.up.railway.app
API_KEY=agk_live_...
DEFAULT_CHANNEL_ID=67...
YOUTUBE_CHANNEL_ID=UC...
FACEBOOK_PAGE_ID=...
TIKTOK_ACCOUNT_ID=...
```

- **Header on EVERY request:**
  `Authorization: Bearer $API_KEY`
- **Explicit Per-Platform Target IDs (No Global UI Channel Required):**
  Pass the destination explicitly in every upload, publish, or analytics call using:
  - YouTube: `platform: "youtube"` + `youtube_channel_id` (or `target_id`)
  - Facebook: `platform: "facebook"` + `facebook_page_id` (or `target_id`)
  - TikTok: `platform: "tiktok"` + `tiktok_account_id` (or `target_id`)
  - Both native platform IDs (e.g., YouTube `UC...`, Facebook Page ID, TikTok Account ID) and Studio MongoDB IDs are accepted.
- **NEVER** print or log the full `API_KEY` in chat responses or commit `.api` to Git.
- Every API key is **strictly bound to its destination** and restricted to its granted scopes.
- **Delete Protection (Hard Rule):** API keys can **NEVER** delete videos or disconnect channels. Destructive actions are exclusively allowed inside the web dashboard with 6-digit Email OTP verification.

---

## 2. Intent Routing Rules (Follow Strictly)

### Rule A — User says `"upload"` (No target social platform named)
Upload **ONLY to Cloudinary Media Library**. Do **NOT** publish to YouTube, TikTok, or Facebook.

1. Send `POST $APP_URL/api/v1/upload`
   - Required scope: `cloudinary:upload`
   - Supports `multipart/form-data` (for local MP4 + optional thumbnail file) OR `application/json` (for existing URL / `dry_run: true`).
   - Always pass an `idempotency_key` (e.g. `upload-<project-slug>-<YYYYMMDD>`) to prevent duplicate uploads on retries.
   - Optional: run with `dry_run: true` first to validate channel pre-flight rules (duration, aspect ratio, thumbnail) without consuming bandwidth.
2. Example (`multipart/form-data`):
   ```bash
   curl -X POST "$APP_URL/api/v1/upload" \
     -H "Authorization: Bearer $API_KEY" \
     -F "channel_id=$DEFAULT_CHANNEL_ID" \
     -F "title=How Does an MCB Circuit Breaker Work?" \
     -F "description=Engineering breakdown of thermal and magnetic tripping." \
     -F "tags=engineering,mcb,electronics" \
     -F "language=ur" \
     -F "idempotency_key=mcb-short-2026-12-21" \
     -F "file=@out/URDU_MCB_Explainer.mp4"
   ```
3. Response returns `{ ok, jobId, videoAssetId, cloudinaryUrl, thumbnailUrl, warnings }`.
4. Confirm to the user that the video is stored in Cloudinary Media Library and give the `videoAssetId` & `cloudinaryUrl`.

---

### Rule B — User says `"upload YouTube"` (or `"upload TikTok"` / `"upload Facebook"`)
Perform the **2-step upload + publish/schedule flow**:

1. **Step 1 — Upload to Cloudinary** via `POST $APP_URL/api/v1/upload` (if not already uploaded) to obtain `videoAssetId`.
2. **Step 2 — Publish or Schedule** via `POST $APP_URL/api/v1/publish`:
   - Required scope: `youtube:publish` / `tiktok:publish` / `facebook:publish` (+ `schedule:manage` when scheduling).
   - Server automatically applies the channel's saved **Metadata Presets**:
     - Title prefix / suffix template
     - Description footer (appended cleanly without overwriting your custom description)
     - Default hashtags
     - Default language, category, playlist, and `ai_generated_label` (`containsSyntheticMedia: true`)
   - **Smart Queue (`schedule_mode: "next_slot"`):** Automatically picks the next open slot based on the channel's configured timezone, preferred time slots, and minimum posting interval (e.g., 24h / 48h).
   - **Auto-Retry:** Transient failures retry up to 3 times automatically; if exhausted, an alert email is sent via Resend.
3. Example (`application/json` — explicit `platform` + `youtube_channel_id` / `facebook_page_id` / `tiktok_account_id`):
   ```bash
   curl -X POST "$APP_URL/api/v1/publish" \
     -H "Authorization: Bearer $API_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "platform": "youtube",
       "youtube_channel_id": "'"$YOUTUBE_CHANNEL_ID"'",
       "target_id": "'"$YOUTUBE_CHANNEL_ID"'",
       "asset_id": "VIDEO_ASSET_ID_FROM_STEP_1",
       "title": "How Fast Chargers Protect Your Battery",
       "description": "Inside USB-PD negotiation and thermal throttling.",
       "tags": ["fastcharging", "engineering", "shorts"],
       "is_short": true,
       "privacy_status": "public",
       "schedule_mode": "next_slot",
       "idempotency_key": "pub-fast-charger-yt-2026-12-21"
     }'
   ```
   - For Facebook Pages: pass `"platform": "facebook"` and `"facebook_page_id": "<PAGE_ID>"`.
   - For TikTok Accounts: pass `"platform": "tiktok"` and `"tiktok_account_id": "<ACCOUNT_ID>"`.
   - Set `"schedule_mode": "immediate"` to publish right away, `"schedule_mode": "next_slot"` for smart queueing, or pass an explicit ISO timestamp in `"publish_at"`.
   - Set `"dry_run": true` to preview the final merged title, description, hashtags, pre-flight warnings, and computed `next_slot` timestamp without publishing.
4. **Step 3 — Check Job Status** via `GET $APP_URL/api/v1/jobs/<jobId>` until `status` is `"succeeded"` or `"failed"`, then report the live URL / scheduled time and any warnings to the user.

---

### Rule C — User asks for Analytics, Views, Thumbnails, or Video Status
Use the read-only discovery & analytics endpoints (`analytics:read` scope):

1. **Inspect Bound Channel & Preset Rules:**
   ```bash
   curl -H "Authorization: Bearer $API_KEY" "$APP_URL/api/v1/channels"
   ```
2. **Fetch Channel & Video Analytics (views, likes, comments, thumbnails, status):**
   ```bash
   # Recent videos & channel summary
   curl -H "Authorization: Bearer $API_KEY" \
     "$APP_URL/api/v1/analytics?channel_id=$DEFAULT_CHANNEL_ID&limit=20"

   # Specific video by YouTube videoId or Media Library videoAssetId
   curl -H "Authorization: Bearer $API_KEY" \
     "$APP_URL/api/v1/analytics?channel_id=$DEFAULT_CHANNEL_ID&video_id=VIDEO_ID"
   ```

---

## 3. Endpoint Quick Reference

| Method | Path | Required Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/upload` | `cloudinary:upload` | Upload MP4/thumbnail to Cloudinary (`dry_run`, `idempotency_key`) |
| `POST` | `/api/v1/publish` | `<platform>:publish` (+ `schedule:manage`) | Publish or smart-schedule (`next_slot`) with channel presets + 3x retry |
| `GET` | `/api/v1/jobs/:jobId` | Any valid bound key | Track upload/publish job state, attempts, warnings, and result URL |
| `GET` | `/api/v1/channels` | Any valid bound key | Inspect the channel bound to this API key and its preset rules |
| `GET` | `/api/v1/analytics` | `analytics:read` | Fetch live channel & per-video views, thumbnails, and upload status |
