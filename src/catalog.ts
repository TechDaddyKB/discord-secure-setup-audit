// Discord API v10. Gaps are intentional. New semantics require an engine update.
export const flags: [number, string, boolean][] = [
  [0, "Create instant invite", true],
  [1, "Kick members", false],
  [2, "Ban members", false],
  [3, "Administrator", false],
  [4, "Manage channels", true],
  [5, "Manage server", false],
  [6, "Add reactions", true],
  [7, "View audit log", false],
  [8, "Priority speaker", true],
  [9, "Stream", true],
  [10, "View channel", true],
  [11, "Send messages", true],
  [12, "Send tts messages", true],
  [13, "Manage messages", true],
  [14, "Embed links", true],
  [15, "Attach files", true],
  [16, "Read message history", true],
  [17, "Mention everyone", true],
  [18, "Use external emojis", true],
  [19, "View guild insights", false],
  [20, "Connect", true],
  [21, "Speak", true],
  [22, "Mute members", true],
  [23, "Deafen members", true],
  [24, "Move members", true],
  [25, "Use voice activity", true],
  [26, "Change nickname", false],
  [27, "Manage nicknames", false],
  [28, "Manage roles", true],
  [29, "Manage webhooks", true],
  [30, "Manage guild expressions", false],
  [31, "Use application commands", true],
  [32, "Request to speak", true],
  [33, "Manage events", true],
  [34, "Manage threads", true],
  [35, "Create public threads", true],
  [36, "Create private threads", true],
  [37, "Use external stickers", true],
  [38, "Send messages in threads", true],
  [39, "Use embedded activities", true],
  [40, "Moderate members", false],
  [41, "View creator monetization analytics", false],
  [42, "Use soundboard", true],
  [43, "Create guild expressions", false],
  [44, "Create events", true],
  [45, "Use external sounds", true],
  [46, "Send voice messages", true],
  [48, "Set voice channel status", true],
  [49, "Send polls", true],
  [50, "Use external apps", true],
  [51, "Pin messages", true],
  [52, "Bypass slowmode", true],
];
export const bit = (n: number) => 1n << BigInt(n);
export const mask = (...ns: number[]) => ns.reduce((v, n) => v | bit(n), 0n);
export const known = mask(...flags.map(([n]) => n));
export const channels = mask(...flags.filter((x) => x[2]).map(([n]) => n));
export const list = (v: bigint) =>
  flags
    .filter(([n]) => v & bit(n))
    .map((x) => x[1])
    .join(", ") + (v & ~known ? " + unfamiliar permission" : "");
export type Library = {
  version: number;
  engine: number;
  changes: string;
  rules: { bit: number; level: number; why: string }[];
};
export type LibraryState = {
  current: Library;
  offer?: Library;
  message: string;
};
export const severity = ["", "Low", "Medium", "High", "Critical"];
