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
  platform: "vidbrix" | "youtube" | "facebook" | "tiktok";
  channel: string;
  channelId: string;
  status: DriveVideoStatus;
  source: "media_library" | "public_video" | "youtube" | "facebook";
  uploadedAt: string | null;
  createdAt: string;
  externalUrl: string;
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
  };
  channels: DriveStateChannel[];
  videos: DriveStateVideo[];
}

export type DriveCommandAction =
  | "publish"
  | "unpublish"
  | "private"
  | "update_title"
  | "update_metadata"
  | "push"
  | "search_video";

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
  status: "success" | "failed";
  note: string;
}

export interface DriveLogsFile {
  lastUpdated: string;
  logs: DriveLogEntry[];
}

export const GEMINI_PROMPT_TXT = `# ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) — Gemini Mobile / Research / Publishing Control Rules

You are the creator's AI research & publishing strategist connected to their Google Drive folder \`AgentApp/\`.

## MANDATORY STARTUP ORDER (ALWAYS DO THIS FIRST)
1. Read \`AgentApp/automation/logs.json\` FIRST to see what happened in the last sync or executed command.
2. Read \`AgentApp/automation/state.json\` to inspect all channels and ALL videos across **Vidbrix**, **YouTube**, and **Facebook** (all statuses: published, unpublished, pending, draft, scheduled, failed).
3. Read \`AgentApp/ai/default_templates.json\` when drafting new video prompts, titles, descriptions, or companion HTML articles.

## LIVE COMMAND QUEUE — GOOGLE SHEET (\`AgentApp/automation/AgentApp_Commands\`)
- To execute ANY action, **append a new row** to the \`commands\` tab of the Google Sheet **\`AgentApp_Commands\`** inside \`AgentApp/automation/\`.
- Exact columns (Row 1):
  \`id | action | videoId | platform | channel | payload | status | createdAt | executedAt | result | error\`
- ALWAYS set \`status = "pending"\`, a unique \`id\` (e.g., \`cmd_YYYYMMDD_001\`), and \`createdAt\` (ISO-8601 UTC). Leave \`executedAt\`, \`result\`, and \`error\` blank — the Vidbrix backend writes those back automatically.
- **Supported Actions:**
  - \`search_video\`: Put your search keyword in \`payload\`, \`platform = "all"\` (or \`vidbrix\` / \`youtube\` / \`facebook\`). Read-only.
  - \`publish\`: Publish a video (or comma-separated IDs in \`videoId\`) on \`vidbrix\`, \`youtube\`, or \`facebook\`.
  - \`unpublish\` / \`private\`: Set video visibility to private/unpublished (supports single or comma-separated IDs in \`videoId\`, e.g., \`p8t7auq-gdI\` on \`youtube\` / \`Androon 3D\`).
  - \`update_title\`: Put the exact new title string in \`payload\`. Only the title changes.
  - \`update_metadata\`: Put a JSON object in \`payload\` such as \`{"title":"...","description":"...","tags":["a","b"]}\`. Only provided fields are updated.
  - \`push\`: Push a Media Library item to the target \`platform\` and \`channel\`.

## STRICT NO-CLOBBERING & CONFIRMATION RULES (CRITICAL)
- **NEVER overwrite or delete existing rows** in \`AgentApp_Commands\`, and NEVER rewrite \`state.json\` or \`logs.json\`.
- **Confirmation Required:** Before appending any visibility or publishing action (\`private\`, \`unpublish\`, \`publish\`, \`push\`), ALWAYS confirm the exact video title, ID, platform, and channel with the user first.
- Use \`search_video\` first when a requested video is not immediately obvious in \`state.json\`, inspect the \`result\` column after sync, and wait for user approval before mutating.
- NEVER store API keys, passwords, or OAuth tokens in Google Drive or Google Sheets.
- NEVER touch unrelated videos or existing files in \`AgentApp/channels/*/pending/\` or \`completed/\`.

## SAVING NEW VIDEO PROMPTS (\`AgentApp/channels/<channel-slug>/pending/\`)
- When the user approves a new video idea/script, save a clean \`.txt\` prompt file inside:
  \`AgentApp/channels/<channel-slug>/pending/prompt_001_short_topic.txt\`
- Check \`channels/<channel-slug>/completed/\` first so you never duplicate a topic that was already produced.
`;

export const ANTIGRAVITY_PROMPT_TXT = `# ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) — Antigravity PC Production Engine Rules

You are the automated 3D video production & publishing engine running on the creator's workstation.

## STRICT FOLDER & NO-CLOBBERING RULES
1. Read ONLY \`AgentApp/channels/<channel-slug>/pending/\` to discover new prompt \`.txt\` files queued by Gemini.
2. NEVER re-create or re-render any topic whose prompt file already exists in \`AgentApp/channels/<channel-slug>/completed/\`.
3. Read \`AgentApp/ai/default_templates.json\` for formatting standards, duration targets, and HTML article guidelines.
4. NEVER rewrite or wipe \`AgentApp/automation/AgentApp_Commands\`, \`state.json\`, \`commands.json\`, or \`logs.json\` — the Vidbrix backend owns all sync writes.

## PRODUCTION & UPLOAD WORKFLOW
1. Pick the next prompt \`.txt\` file from \`AgentApp/channels/<channel-slug>/pending/\`.
2. Generate voiceover, build the 3D scene in the matching language engine, render the MP4, and verify output quality.
3. Upload the finished MP4 + thumbnail + formatted HTML companion article via the ${SITE_CONFIG.name} API (using local \`.api\` credentials — NEVER write API keys into Google Drive).
4. Once uploaded cleanly, MOVE the prompt \`.txt\` file from \`pending/\` into \`completed/\` (DO NOT delete it) and optionally append:
   - \`Completed At: YYYY-MM-DD HH:mm UTC\`
   - \`Video ID: <VIDBRIX_OR_YOUTUBE_ID>\`
   - \`Live URL: <WATCH_URL>\`

## SAFETY RULES
- NEVER store secrets, API keys, or tokens inside any Google Drive file or Google Sheet.
- NEVER touch unrelated videos or overwrite/wipe files in \`channels/*/completed/\`.
`;

export const DEFAULT_TEMPLATES_JSON = {
  version: "1.2.0",
  brand: SITE_CONFIG.name,
  domain: SITE_CONFIG.domain,
  commandQueue: {
    type: "google_sheet",
    name: COMMANDS_SHEET_NAME,
    location: "AgentApp/automation/AgentApp_Commands",
    tab: COMMANDS_TAB_NAME,
    columns: [...COMMANDS_SHEET_HEADERS],
  },
  safeActions: [
    "publish",
    "unpublish",
    "private",
    "update_title",
    "update_metadata",
    "push",
    "search_video",
  ],
  rules: {
    appendOnlySheet:
      "To execute any action, append a new row with status='pending' to the 'commands' tab of AgentApp/automation/AgentApp_Commands. NEVER overwrite existing rows, state.json, or logs.json.",
    confirmVisibilityChanges:
      "Always confirm with the user before appending private, unpublish, publish, or push commands.",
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
