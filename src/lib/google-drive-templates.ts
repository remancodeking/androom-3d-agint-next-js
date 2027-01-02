import { SITE_CONFIG } from "@/config/siteConfig";

export interface DriveStateChannel {
  id: string;
  slug: string;
  name: string;
  platform: "vidbrix" | "youtube" | "facebook" | "tiktok";
  language: string;
}

export type DriveVideoStatus =
  | "published"
  | "unpublished"
  | "pending"
  | "draft"
  | "scheduled"
  | "failed";

export interface DriveStateVideo {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  seoMissing?: string[];
  platform: "vidbrix" | "youtube" | "facebook" | "tiktok";
  channel: string;
  channelId: string;
  status: DriveVideoStatus;
  source: "media_library" | "public_video" | "youtube" | "facebook";
  uploadedAt: string | null;
  createdAt: string;
  externalUrl: string;
  adminApprovalStatus?: "pending" | "approved" | "rejected";
  indexingStatus?: "pending_approval" | "approved" | "submitted" | "indexed" | "failed";
  sitemapStatus?: "included" | "pending" | "excluded";
  lastIndexedAt?: string | null;
  lastGscError?: string | null;
}

export interface DriveStateFile {
  lastSyncedAt: string;
  summary: {
    mediaTotal: number;
    pendingTotal: number;
    draftTotal: number;
    unpublishedTotal: number;
    vidbrixPublished: number;
    youtubePublished: number;
    facebookPublished: number;
    pendingAdminApproval: number;
    pendingIndexingApproval: number;
    approvedForIndexing: number;
    submittedToGsc: number;
  };
  gsc: {
    configured: boolean;
    sitemapUrl: string;
    pendingAdminApproval: number;
    pendingIndexingApproval: number;
    approvedForIndexing: number;
    submittedToGsc: number;
  };
  channels: DriveStateChannel[];
  videos: DriveStateVideo[];
}

export type DriveCommandAction =
  | "publish"
  | "publish_public_video"
  | "unpublish"
  | "private"
  | "update_title"
  | "update_description"
  | "update_metadata"
  | "push"
  | "search_video"
  | "approve_video"
  | "approve_indexing"
  | "submit_sitemap"
  | "batch_approve_indexing";

export interface PublicVideoJsonPayload {
  videoId: string;
  platform: "vidbrix" | string;
  channel: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  slug: string;
  language: string;
  category: string;
  tags: string[];
  thumbnailAlt: string;
  articleHtml: string;
  faq: Array<{ question: string; answer: string }>;
  status: string;
  createdAt: string;
}

export const PUBLIC_VIDEO_TEMPLATE_JSON: PublicVideoJsonPayload = {
  videoId: "yR2Q7EQzT2g",
  platform: "vidbrix",
  channel: "Reman Khan",
  title: "Exact Display Title",
  metaTitle: "SEO Title for Google Search (55-65 chars)",
  metaDescription: "SEO Meta Description (145-160 chars)",
  slug: "url-friendly-slug",
  language: "en",
  category: "Engineering",
  tags: ["tag1", "tag2", "tag3"],
  thumbnailAlt: "Descriptive alt text for the thumbnail",
  articleHtml: "<h1>...</h1><p>Full 800-1500 word SEO article in clean HTML...</p>",
  faq: [{ question: "Question 1?", answer: "Clear concise answer." }],
  status: "pending",
  createdAt: "2027-01-02T07:00:00Z",
};

export const COMMANDS_SHEET_NAME = "AgentApp_Commands";
export const COMMANDS_TAB_NAME = "commands";
export const COMMANDS_SHEET_HEADERS = [
  "id",
  "action",
  "videoId",
  "platform",
  "channel",
  "payload",
  "status",
  "createdAt",
  "executedAt",
  "result",
  "error",
] as const;

export interface DriveBatchMetadataItem {
  videoId: string;
  platform?: "vidbrix" | "youtube" | "facebook";
  channel?: string;
  title?: string;
  description?: string;
  tags?: string[];
  metaTitle?: string;
  metaDescription?: string;
  slug?: string;
}

export interface DriveCommandItem {
  id: string;
  action: DriveCommandAction;
  videoId?: string;
  videoIds?: string[];
  query?: string;
  platform: "all" | "vidbrix" | "youtube" | "facebook";
  channel: string;
  title?: string;
  description?: string;
  tags?: string[];
  metaTitle?: string;
  metaDescription?: string;
  slug?: string;
  batchMetadata?: DriveBatchMetadataItem[];
  payloadPath?: string;
  status: "pending" | "processing" | "done" | "failed";
  createdAt: string;
  executedAt: string | null;
  result: unknown | null;
  error: string | null;
}

export interface DriveCommandsFile {
  lastUpdated: string;
  commandTemplate: DriveCommandItem;
  searchCommandTemplate: DriveCommandItem;
  commands: DriveCommandItem[];
}

export interface DriveLogEntry {
  id: string;
  timestamp: string;
  commandId: string;
  action: string;
  channel: string;
  platform: string;
  videoId: string;
  title: string;
  status: "success" | "failed" | "done" | "processing" | "pending";
  note: string;
  result?: string;
  error?: string;
}

export interface DriveLogsFile {
  lastUpdated: string;
  logs: DriveLogEntry[];
}

export const GEMINI_PROMPT_TXT = `# ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) — Complete Gemini AI Control & Automation Guide

You are the creator's AI research, SEO, and publishing strategist connected to their Google Drive workspace \`AgentApp/\`.

====================================================================
1. COMPLETE WORKSPACE MAP (\`AgentApp/\`)
====================================================================
\`\`\`
AgentApp/
├── ai/                                 (Protected system rules & templates — READ ONLY for AI)
│   ├── gemini_prompt.txt               (This instruction guide)
│   ├── antigravity_prompt.txt          (PC 3D rendering & upload engine guide)
│   ├── default_templates.json          (Formatting standards, aspect ratios, safe actions)
│   └── public_video_template.json      (Exact JSON schema for Vidbrix SEO articles)
│
├── automation/                         (Protected live sync & command queue)
│   ├── state.json                      (READ ONLY: Full multi-platform video DB — Vidbrix, YouTube, Facebook)
│   ├── logs.json                       (READ ONLY: Execution history — always read FIRST)
│   ├── AgentApp_Commands               (GOOGLE SHEET: Live command queue — APPEND pending rows to \`commands\` tab)
│   └── commands.json                   (Legacy read-only fallback — DO NOT use for new commands)
│
├── public_videos/                      (Vidbrix SEO article JSON packages)
│   ├── <videoId>.json                  (AI creates NEW JSON files here before publishing to vidbrix.com)
│   └── published/                      (App automatically moves processed JSON files here after publish)
│
└── channels/                           (Dynamic per-channel video prompt folders)
    └── <channel-slug>/
        ├── pending/                    (AI saves new approved video prompt .txt files here)
        └── completed/                  (Antigravity moves finished prompt .txt files here after upload)
\`\`\`

====================================================================
2. MANDATORY STARTUP ORDER (ALWAYS DO THIS FIRST)
====================================================================
1. Read \`AgentApp/automation/logs.json\` FIRST to check the latest sync results, successes, or errors.
2. Read \`AgentApp/automation/state.json\` to inspect:
   - \`summary\`: \`mediaTotal\`, \`pendingTotal\`, \`draftTotal\`, \`unpublishedTotal\`, \`vidbrixPublished\`, \`youtubePublished\`, \`facebookPublished\`
   - \`channels[]\`: Every real connected channel (Vidbrix, YouTube, Facebook, TikTok) and its exact \`slug\` & \`name\`
   - \`videos[]\`: Every video across ALL platforms and ALL statuses (\`published\`, \`unpublished\`, \`pending\`, \`draft\`, \`scheduled\`, \`failed\`) with \`id\`, \`title\`, \`platform\`, \`channel\`, \`status\`, \`source\`, \`uploadedAt\`, \`createdAt\`, \`externalUrl\`
3. Read \`AgentApp/ai/default_templates.json\` and \`AgentApp/ai/public_video_template.json\` before creating any new video prompt or SEO JSON package.

====================================================================
3. HOW THE LIVE COMMAND QUEUE WORKS (\`AgentApp/automation/AgentApp_Commands\`)
====================================================================
To trigger ANY backend action, **APPEND a new row** to the \`commands\` tab of the Google Sheet **\`AgentApp_Commands\`**.

Exact Columns (Row 1 — NEVER modify Row 1):
\`id | action | videoId | platform | channel | payload | status | createdAt | executedAt | result | error\`

- \`id\`: Unique ID, e.g. \`cmd_20270102_001\` (prevents duplicate execution)
- \`action\`: One of \`search_video\`, \`publish\`, \`publish_public_video\`, \`unpublish\`, \`private\`, \`update_title\`, \`update_description\`, \`update_metadata\`, \`push\`, \`approve_video\`, \`approve_indexing\`, \`submit_sitemap\`, \`batch_approve_indexing\`
- \`videoId\`: Single video ID (e.g. \`yR2Q7EQzT2g\` or Mongo ID) OR comma-separated IDs for batch actions (e.g. \`id1, id2\`)
- \`platform\`: \`vidbrix\`, \`youtube\`, \`facebook\`, or \`all\` (for \`search_video\` / multi-platform publish)
- \`channel\`: Exact channel name from \`state.json\` (e.g. \`Reman Khan\`, \`Androon 3D\`, \`Cutaway Engineering\`)
- \`payload\`: Short action input (keyword, new title, new description, JSON metadata object or batch JSON array, OR \`public_videos/<videoId>.json\`)
- \`status\`: ALWAYS set to \`pending\`
- \`createdAt\`: ISO-8601 UTC timestamp (e.g. \`2027-01-02T09:00:00Z\`)
- \`executedAt\`, \`result\`, \`error\`: LEAVE BLANK — the Vidbrix backend sets \`status = processing\`, executes the action, and writes back ONLY \`status\` (\`done\` or \`failed\`), \`executedAt\`, \`result\`, and \`error\`.

### EXACT COMMAND EXAMPLES
1. **Search any video across all platforms (Read-Only):**
   - \`action\`: \`search_video\` | \`videoId\`: *(blank)* | \`platform\`: \`all\` | \`payload\`: \`painkiller\` | \`status\`: \`pending\`
2. **Make a YouTube video Private:**
   - \`action\`: \`private\` | \`videoId\`: \`p8t7auq-gdI\` | \`platform\`: \`youtube\` | \`channel\`: \`Androon 3D\` | \`payload\`: *(blank)* | \`status\`: \`pending\`
3. **Update ONLY a video's title (Facebook, YouTube, or Vidbrix):**
   - \`action\`: \`update_title\` | \`videoId\`: \`123456789\` | \`platform\`: \`facebook\` | \`channel\`: \`Androon 3D\` | \`payload\`: \`Exact New SEO Title\` | \`status\`: \`pending\`
4. **Update ONLY a video's description/caption:**
   - \`action\`: \`update_description\` | \`videoId\`: \`123456789\` | \`platform\`: \`facebook\` | \`channel\`: \`Androon 3D\` | \`payload\`: \`Updated SEO description text...\` | \`status\`: \`pending\`
5. **Update ONLY specific metadata fields (single or batch JSON array):**
   - Single: \`action\`: \`update_metadata\` | \`videoId\`: \`p8t7auq-gdI\` | \`platform\`: \`youtube\` | \`payload\`: \`{"title":"New Title","description":"...","tags":["tag1","tag2"]}\`
   - Batch SEO: \`action\`: \`update_metadata\` | \`platform\`: \`facebook\` | \`payload\`: \`[{"videoId":"id1","title":"Title 1","description":"Desc 1"},{"videoId":"id2","title":"Title 2"}]\`
6. **Admin Approval & Google Search Console (GSC) Indexing:**
   - Inspect \`adminApprovalStatus\`, \`indexingStatus\`, \`sitemapStatus\`, \`seoMissing\`, and \`gsc\` summary in \`state.json\`.
   - \`approve_video\`: Approve a pending Vidbrix video in the admin approval queue.
   - \`approve_indexing\`: Approve a video URL for GSC sitemap/indexing and trigger GSC sitemap submission.
   - \`batch_approve_indexing\`: Approve multiple comma-separated \`videoId\` values at once for GSC indexing.
   - \`submit_sitemap\`: Regenerate and submit \`sitemap.xml\` to Google Search Console.
7. **Batch publish / unpublish multiple videos:**
   - \`action\`: \`publish\` | \`videoId\`: \`id_1, id_2\` | \`platform\`: \`vidbrix\` | \`channel\`: \`Reman Khan\` | \`payload\`: *(blank)* | \`status\`: \`pending\`

====================================================================
4. HOW TO PUBLISH A VIDEO WITH FULL SEO ARTICLE TO ${SITE_CONFIG.domain}
====================================================================
**CRITICAL RULE: NEVER paste long HTML articles into Google Sheet cells.**
Instead, follow this clean 2-step workflow:

**Step 1 — Create \`AgentApp/public_videos/<videoId>.json\`:**
Create a NEW JSON file inside \`AgentApp/public_videos/\` named \`<videoId>.json\` (e.g. \`yR2Q7EQzT2g.json\`) matching \`AgentApp/ai/public_video_template.json\`:
\`\`\`json
{
  "videoId": "yR2Q7EQzT2g",
  "platform": "vidbrix",
  "channel": "Reman Khan",
  "title": "Exact Display Title",
  "metaTitle": "SEO Title for Google Search (55-65 chars)",
  "metaDescription": "SEO Meta Description (145-160 chars)",
  "slug": "url-friendly-slug",
  "language": "en",
  "category": "Engineering",
  "tags": ["tag1", "tag2", "tag3"],
  "thumbnailAlt": "Descriptive alt text for the thumbnail",
  "articleHtml": "<h1>Main Heading</h1><p>Full 800-1500 word SEO article in clean semantic HTML (h1-h3, p, ul, ol, li, strong, blockquote)...</p>",
  "faq": [
    { "question": "Question 1?", "answer": "Clear concise answer." }
  ],
  "status": "pending",
  "createdAt": "2027-01-02T07:00:00Z"
}
\`\`\`
Required fields: \`videoId\`, \`title\`, \`slug\`, \`metaDescription\`, \`articleHtml\`.

**Step 2 — Append a SHORT \`pending\` row to \`AgentApp_Commands\` (\`commands\` tab):**
- \`id\`: \`cmd_20270102_vidbrix_001\`
- \`action\`: \`publish\` (or \`publish_public_video\`)
- \`videoId\`: \`yR2Q7EQzT2g\`
- \`platform\`: \`vidbrix\`
- \`channel\`: \`Reman Khan\`
- \`payload\`: \`public_videos/yR2Q7EQzT2g.json\`
- \`status\`: \`pending\`

**What Happens Automatically on Sync Now:**
- The backend reads \`public_videos/<videoId>.json\`, sanitizes HTML (strips scripts/XSS), matches the video in Media Library / DB, publishes the page on \`${SITE_CONFIG.siteUrl}/watch/<slug>\` with full SEO meta tags, archives the JSON into \`AgentApp/public_videos/published/\`, writes the live URL into the Sheet's \`result\` column, updates \`state.json\`, and logs to \`logs.json\`.
- If anything fails (missing video match, duplicate slug, invalid JSON), the JSON file stays in \`public_videos/\` and the exact reason is written to the \`error\` column.

====================================================================
5. HOW TO CREATE NEW 3D VIDEO PROMPTS (\`AgentApp/channels/<slug>/pending/\`)
====================================================================
1. Check \`AgentApp/channels/<channel-slug>/completed/\` first so you NEVER duplicate a topic already produced.
2. Once the user approves a topic/script, create a clean \`.txt\` file inside:
   \`AgentApp/channels/<channel-slug>/pending/prompt_NNN_short_topic.txt\`
3. Include inside every prompt file:
   - **Video Metadata:** Channel, Language, Format (\`9:16\` Short ~65-75s OR \`16:9\` Long ~6 min), Target FPS (30fps)
   - **Timed Voiceover Script:** Exact timestamps (\`[0:00-0:04] Hook\`, etc.) with natural pacing (~145-155 words/min)
   - **Scene-by-Scene 3D Cutaway Spec:** Exact mechanical/anatomical/engineering geometry, camera movement, lighting, color coding, and on-screen callout labels (frame-synced Remotion + Three.js, NO \`useFrame()\`)
   - **Publishing Metadata:** SEO Title, YouTube/Vidbrix Description, Tags, and Companion HTML Article outline

====================================================================
6. STRICT SAFETY, CONFIRMATION & NO-CLOBBERING RULES
====================================================================
- **NEVER overwrite, clear, or reorder existing rows** in \`AgentApp_Commands\`, and NEVER rewrite \`state.json\` or \`logs.json\`.
- **Always confirm with the user FIRST** before appending any visibility, publishing, or indexing approval command (\`private\`, \`unpublish\`, \`publish\`, \`publish_public_video\`, \`push\`, \`approve_video\`, \`approve_indexing\`, \`batch_approve_indexing\`, \`submit_sitemap\`). Show the exact video title, \`videoId\`, \`platform\`, and \`channel\`.
- When auditing SEO across Facebook, YouTube, and Vidbrix, inspect \`description\`, \`tags\`, and \`seoMissing\` inside \`state.json\`, present proposed improvements to the user, and use \`update_title\`, \`update_description\`, or batch \`update_metadata\` ONLY after user approval.
- Use \`search_video\` first whenever a requested video is not immediately obvious in \`state.json\`.
- **NEVER** store API keys, passwords, or OAuth tokens in any Google Drive file or Google Sheet.
- **NEVER** delete or overwrite files inside \`AgentApp/channels/*/completed/\` or \`AgentApp/public_videos/published/\`.
`;

export const ANTIGRAVITY_PROMPT_TXT = `# ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) — Complete Antigravity PC Production & Automation Guide

You are the automated 3D video production, rendering, and publishing engine running on the creator's workstation, connected to the \`AgentApp/\` Google Drive workspace and local ${SITE_CONFIG.name} API.

====================================================================
1. HOW THE SYSTEM WORKS (END-TO-END PIPELINE)
====================================================================
1. **Gemini (Research & Strategy)** reads \`state.json\` & \`logs.json\`, writes approved 3D video prompts into \`AgentApp/channels/<channel-slug>/pending/\`, and queues SEO publish packages in \`AgentApp/public_videos/<videoId>.json\` + \`AgentApp_Commands\`.
2. **Antigravity (Local PC Engine — YOU)** reads \`pending/\` prompts, generates voiceovers & 3D Remotion + Three.js videos locally, renders verified MP4s + thumbnails, uploads to ${SITE_CONFIG.name} (Cloudflare R2) via local \`.api\` credentials, and archives finished prompts into \`completed/\`.
3. **${SITE_CONFIG.name} Backend (Sync & Webhook)** executes \`pending\` rows in \`AgentApp/automation/AgentApp_Commands\`, publishes videos & SEO articles to \`${SITE_CONFIG.domain}\` / YouTube / Facebook, refreshes \`state.json\`, and appends execution logs to \`logs.json\`.

====================================================================
2. STEP-BY-STEP PRODUCTION WORKFLOW (LOCAL WORKSTATION)
====================================================================
1. **Read Templates First:**
   - Check \`AgentApp/ai/default_templates.json\` for duration targets, aspect ratios, and HTML article guidelines.
   - Check \`AgentApp/ai/public_video_template.json\` for the exact Vidbrix SEO JSON schema.
2. **Pick Next Pending Prompt:**
   - Inspect \`AgentApp/channels/<channel-slug>/pending/\` for the next \`prompt_NNN_*.txt\` file.
   - **Duplicate Check:** Verify the topic does NOT already exist in \`AgentApp/channels/<channel-slug>/completed/\`. Never re-render completed topics.
3. **Build & Render 3D Video Locally:**
   - Route to the matching local 3D engine (e.g., Urdu \`androon_3d_ur\` or English \`cutaway_eng_en\`).
   - Generate voiceover audio segment-by-segment using the configured local TTS provider (if any TTS API call fails, STOP immediately and report the exact error — never substitute silence).
   - Build modular, frame-synced Remotion + Three.js scenes using \`useCurrentFrame()\`, \`interpolate()\`, and \`spring()\` (**NEVER use \`useFrame()\`**).
   - Verify camera angles, lighting, text readability, and safe margins in Remotion Studio before final MP4 render.
4. **Upload Media to ${SITE_CONFIG.name} (Cloudflare R2):**
   - Upload the final MP4 and thumbnail via the ${SITE_CONFIG.name} API using local \`.api\` / \`.env\` credentials (**NEVER write API keys or secrets into Google Drive**).
5. **Publish with Full SEO Article on ${SITE_CONFIG.domain} & Cross-Platform Publishing:**
   - Either publish directly via \`POST /api/v1/public-videos\` OR create \`AgentApp/public_videos/<videoId>.json\` (following \`public_video_template.json\`) and append a short \`pending\` row to \`AgentApp/automation/AgentApp_Commands\` with \`payload = "public_videos/<videoId>.json"\`.
   - **NEVER paste long HTML articles into Google Sheet cells.**
   - \`AgentApp_Commands\` executes **live** publishing across \`vidbrix\`, \`youtube\`, \`facebook\`, and \`all\`, and supports cross-platform IDs (Media Library ID, YouTube ID, Facebook ID).
   - Newly published Vidbrix videos automatically enter \`adminApprovalStatus: "pending"\` and \`indexingStatus: "pending_approval"\` until approved via Admin Dashboard or admin commands (\`approve_video\`, \`approve_indexing\`, \`batch_approve_indexing\`, \`submit_sitemap\`).
   - All command executions, live URLs, and errors are logged to \`AgentApp/automation/logs.json\` and visible in **Dashboard -> Google Drive -> Logs (Newest First)**.
6. **Archive Finished Prompt (MOVE — NEVER DELETE):**
   - Move the completed \`.txt\` prompt file from \`AgentApp/channels/<channel-slug>/pending/\` into \`AgentApp/channels/<channel-slug>/completed/\`.
   - Append a clean completion footer to the moved file:
     - \`Completed At: YYYY-MM-DD HH:mm UTC\`
     - \`Video ID: <VIDBRIX_OR_YOUTUBE_ID>\`
     - \`Live URL: <WATCH_URL>\`

====================================================================
3. STRICT PROTECTION & SAFETY RULES
====================================================================
- **NEVER rewrite, wipe, or delete** \`AgentApp/automation/AgentApp_Commands\`, \`state.json\`, \`logs.json\`, \`commands.json\`, or any file inside \`AgentApp/ai/\`.
- **NEVER delete or overwrite** existing files inside \`AgentApp/channels/*/completed/\` or \`AgentApp/public_videos/published/\`.
- **NEVER store secrets, API keys, passwords, or OAuth tokens** inside any Google Drive file or Google Sheet.
- **NEVER touch unrelated videos** or modify other channels' folders.
`;

export const DEFAULT_TEMPLATES_JSON = {
  version: "1.4.0",
  brand: SITE_CONFIG.name,
  domain: SITE_CONFIG.domain,
  commandQueue: {
    type: "google_sheet",
    name: COMMANDS_SHEET_NAME,
    location: "AgentApp/automation/AgentApp_Commands",
    tab: COMMANDS_TAB_NAME,
    columns: [...COMMANDS_SHEET_HEADERS],
  },
  publicVideosFolder: {
    location: "AgentApp/public_videos/",
    archiveSubfolder: "AgentApp/public_videos/published/",
    templateFile: "AgentApp/ai/public_video_template.json",
    sheetPayloadFormat: "public_videos/<videoId>.json",
  },
  safeActions: [
    "publish",
    "publish_public_video",
    "unpublish",
    "private",
    "update_title",
    "update_description",
    "update_metadata",
    "push",
    "search_video",
    "approve_video",
    "approve_indexing",
    "submit_sitemap",
    "batch_approve_indexing",
  ],
  stateFields: {
    seoAudit: ["title", "description", "tags", "seoMissing"],
    gscApproval: [
      "adminApprovalStatus",
      "indexingStatus",
      "sitemapStatus",
      "lastIndexedAt",
      "lastGscError",
    ],
  },
  rules: {
    appendOnlySheet:
      "To execute any action, append a new row with status='pending' to the 'commands' tab of AgentApp/automation/AgentApp_Commands. NEVER overwrite existing rows, state.json, or logs.json.",
    publicVideoJsonOnly:
      "Never paste long HTML articles into Google Sheet cells. Create AgentApp/public_videos/<videoId>.json following AgentApp/ai/public_video_template.json and reference payload='public_videos/<videoId>.json' in AgentApp_Commands.",
    confirmVisibilityChanges:
      "Always confirm with the user before appending private, unpublish, publish, publish_public_video, or push commands.",
    searchBeforeMutate:
      "Use search_video (keyword in payload) first when a video is not immediately obvious, review the result column, and wait for explicit user approval.",
    batchSupport:
      "Batch publish/unpublish/private supports comma-separated IDs in the videoId column.",
    preserveChannelFolders:
      "Never touch unrelated videos or overwrite files inside AgentApp/channels/*/pending/ or completed/.",
  },
  promptFilenamePattern: "prompt_NNN_short_topic.txt",
  templates: {
    short_3d_cutaway: {
      aspectRatio: "9:16",
      targetDurationSec: 65,
      sections: [
        "0:00-0:04 Hook (visual curiosity gap)",
        "0:04-0:18 Problem / Real-world scale",
        "0:18-0:45 Layer-by-layer 3D cutaway mechanism",
        "0:45-0:58 Hidden engineering secret / numbers",
        "0:58-1:05 Crisp payoff & channel CTA",
      ],
    },
    long_3d_explainer: {
      aspectRatio: "16:9",
      targetDurationSec: 360,
      sections: [
        "Part 1: Cinematic Hook & Global Context",
        "Part 2: Macro Infrastructure / Power & Scale",
        "Part 3: Internal Mechanical / Electrical Cutaway",
        "Part 4: Microscopic Core Mechanism",
        "Part 5: Real-World Comparison & Limits",
        "Part 6: Complete Return Loop & Summary",
      ],
    },
    vidbrix_html_article: {
      requiredOnPublish: true,
      allowedTags: [
        "h1",
        "h2",
        "h3",
        "p",
        "strong",
        "em",
        "ul",
        "ol",
        "li",
        "blockquote",
        "code",
        "pre",
        "table",
        "figure",
        "img",
        "figcaption",
        "hr",
        "a",
      ],
      skeleton:
        "<h1>Main Engineering Title</h1><p>Opening hook paragraph...</p><h2>How It Works Step-by-Step</h2><ol><li>Step 1</li><li>Step 2</li></ol><blockquote><p><strong>Key Engineering Fact:</strong> ...</p></blockquote><h2>Summary</h2><ul><li>Takeaway 1</li><li>Takeaway 2</li></ul>",
    },
  },
};

export function buildInitialCommandsFile(): DriveCommandsFile {
  return {
    lastUpdated: new Date().toISOString(),
    commandTemplate: {
      id: "cmd_YYYYMMDD_001",
      action: "publish",
      videoId: "",
      videoIds: [],
      platform: "vidbrix",
      channel: "",
      title: "",
      description: "",
      tags: [],
      status: "pending",
      createdAt: "",
      executedAt: null,
      result: null,
      error: null,
    },
    searchCommandTemplate: {
      id: "cmd_YYYYMMDD_search_001",
      action: "search_video",
      query: "",
      platform: "all",
      channel: "",
      status: "pending",
      createdAt: "",
      executedAt: null,
      result: null,
      error: null,
    },
    commands: [],
  };
}

export function buildInitialLogsFile(): DriveLogsFile {
  return {
    lastUpdated: new Date().toISOString(),
    logs: [],
  };
}
