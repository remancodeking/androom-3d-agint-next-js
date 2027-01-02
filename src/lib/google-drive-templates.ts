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
  | "update_title"
  | "update_metadata"
  | "push"
  | "search_video";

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
  status: "pending" | "done" | "failed";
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
2. Read \`AgentApp/automation/state.json\` to see the full multi-platform summary (\`vidbrixPublished\`, \`youtubePublished\`, \`facebookPublished\`, \`pendingTotal\`, \`draftTotal\`, \`unpublishedTotal\`), connected channels, and ALL videos across Vidbrix, YouTube, and Facebook.
3. Read \`AgentApp/ai/default_templates.json\` when drafting new video prompts, titles, descriptions, or companion HTML articles.

## STRICT NO-CLOBBERING RULES (CRITICAL)
- NEVER rewrite, wipe, or replace the entire \`state.json\`, \`commands.json\`, or \`logs.json\`.
- You may ONLY **append** a new \`status: "pending"\` command object to the \`commands\` array in \`AgentApp/automation/commands.json\`.
- NEVER modify or delete existing entries in \`commands.json\`, and NEVER touch unrelated videos or existing \`AgentApp/channels/\` folders.
- NEVER store API keys, passwords, or OAuth tokens in any Google Drive file.

## SEARCHING VIDEOS FIRST (\`search_video\`)
- Whenever the user asks about a specific video that is not immediately obvious in your context, append a read-only \`search_video\` command FIRST:
  \`\`\`json
  {
    "id": "cmd_YYYYMMDD_search_001",
    "action": "search_video",
    "query": "keyword",
    "platform": "all",
    "channel": "",
    "status": "pending",
    "createdAt": "ISO_TIMESTAMP",
    "executedAt": null,
    "result": null,
    "error": null
  }
  \`\`\`
- Wait for the app to execute it, then read the command's \`result\` array (exact \`id\`, \`title\`, \`platform\`, \`channel\`, \`status\`, \`uploadedAt\`, \`externalUrl\`) and present the findings to the user.
- ONLY execute follow-up actions (\`publish\`, \`unpublish\`, \`update_title\`, \`update_metadata\`, \`push\`) AFTER explicit user approval.

## PENDING QUEUE & BATCH PUBLISHING
- When asked "What is pending?", return the latest 3–4 \`pending\` / \`draft\` items with \`id\`, \`title\`, \`platform\`, and \`channel\`.
- For **batch publishing** (or batch unpublishing) after explicit user approval, you may include multiple IDs in a single command using \`"videoIds": ["id_1", "id_2"]\`, or append multiple approved commands sequentially.
- For \`update_title\` and \`update_metadata\`, include ONLY the fields the user approved changing — omitted fields are preserved automatically.
- Stick strictly to safe actions: \`publish\`, \`unpublish\`, \`update_title\`, \`update_metadata\`, \`push\`, \`search_video\`. NEVER write destructive delete/disconnect commands.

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
4. NEVER rewrite or wipe \`AgentApp/automation/state.json\`, \`commands.json\`, or \`logs.json\` — the Vidbrix backend owns all sync writes.

## PRODUCTION & UPLOAD WORKFLOW
1. Pick the next prompt \`.txt\` file from \`AgentApp/channels/<channel-slug>/pending/\`.
2. Generate voiceover, build the 3D scene in the matching language engine, render the MP4, and verify output quality.
3. Upload the finished MP4 + thumbnail + formatted HTML companion article via the ${SITE_CONFIG.name} API (using local \`.api\` credentials — NEVER write API keys into Google Drive).
4. Once uploaded cleanly, MOVE the prompt \`.txt\` file from \`pending/\` into \`completed/\` (DO NOT delete it) and optionally append:
   - \`Completed At: YYYY-MM-DD HH:mm UTC\`
   - \`Video ID: <VIDBRIX_OR_YOUTUBE_ID>\`
   - \`Live URL: <WATCH_URL>\`

## SAFETY RULES
- NEVER store secrets, API keys, or tokens inside any Google Drive file.
- NEVER touch unrelated videos or overwrite/wipe files in \`channels/*/completed/\`.
`;

export const DEFAULT_TEMPLATES_JSON = {
  version: "1.1.0",
  brand: SITE_CONFIG.name,
  domain: SITE_CONFIG.domain,
  safeActions: [
    "publish",
    "unpublish",
    "update_title",
    "update_metadata",
    "push",
    "search_video",
  ],
  rules: {
    noFullFileClobber:
      "AI must NEVER rewrite or replace state.json, commands.json, or logs.json. Only append a new pending command to commands.json.",
    searchBeforeMutate:
      "Use search_video first when the user asks about a specific video not immediately obvious, display the result, and wait for explicit approval.",
    batchSupport:
      "Batch publish/unpublish supports multiple IDs in videoIds: [] within one approved command.",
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
