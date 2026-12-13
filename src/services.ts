import { z } from "zod";
export const jobs = {
  spam: [
    "Stop spam",
    "Use Protections to review Block Spam Content, its exceptions and a private alert destination. Keep a single blocker.",
    "Check a harmless example in Protections. Have a member send a normal message. Check false positives privately.",
    "Pause the affected rule and return to staff review.",
  ],
  rules: [
    "Accept rules",
    "In Server Settings, open Safety Setup and enable Rules Screening if available. It does not award Member.",
    "Before agreeing, check that a newcomer cannot participate. Agree and check the public rooms again.",
    "Post rules and have staff handle acceptance.",
  ],
  gate: [
    "Check newcomers",
    "Choose a room everyone can read. Grant only the entry role after a successful challenge. Never grant it on join or through an interest menu. Keep human approval available.",
    "With DMs off, check that the interior is hidden. Cancel first. Try again and confirm only the intended role opens it. Test help without a challenge. Staff rooms must stay hidden.",
    "Restore private staff approval first. Disable the grant, then retire the panel.",
  ],
  menu: [
    "Choose interests",
    "Offer one harmless optional role. Keep access to staff rooms and gated conversations independent of this choice.",
    "Add and remove the interest. Check that neither action gives membership or access to private history.",
    "Disable the menu and let staff make changes privately.",
  ],
  welcome: [
    "Send a custom greeting",
    "Use one public text greeting with a pointer to rules and help. Leave a permanent welcome even when the service is offline.",
    "Join with direct messages off. Expect one greeting, a readable next step and no automatic access.",
    "Disable the greeting and leave the permanent welcome.",
  ],
  tickets: [
    "Private support",
    "Use an explicitly bot-managed category. Restrict each ticket to its author and assigned helpers. Review transcript retention.",
    "Use two ordinary accounts. Neither should see the other ticket, even after closing it.",
    "Close intake, restrict archives and offer private staff contact.",
  ],
  trap: [
    "Warning room alerts",
    "Use an isolated, signposted room outside onboarding. Require private logs only. No deleting, banning, kicking or timeouts.",
    "Only in a disposable server without punishment powers, check one harmless event reaches staff privately. Never test on unsuspecting members.",
    "Disable the alert and close posting.",
  ],
  stats: [
    "Activity reports",
    "Use private aggregate reports. Explain collection, retention and opt-out before enabling.",
    "Check a sample contains no private content or identifying counts.",
    "Stop collection and request deletion.",
  ],
  listing: [
    "Public discovery",
    "Keep invites private until entry works. Check public descriptions and invite destinations with staff.",
    "Preview as a stranger. Only approved public information should appear.",
    "Remove the listing and revoke the listing invite.",
  ],
} as const;
export type Job = keyof typeof jobs;
export const keys = Object.keys(jobs) as Job[];
export const reviewed = "2026-12-12";
export function stale(now = new Date()) {
  return (
    now.getTime() >= Date.parse("2027-03-12") ||
    now.getTime() < Date.parse(reviewed)
  );
}
type Provider = {
  name: string;
  job: Job;
  site: string;
  cost: string;
  review: string;
  id?: string;
  steps?: string;
  policy?: string;
};
export const catalog: Provider[] = [
  {
    name: "Dyno",
    id: "155149108183695360",
    job: "welcome",
    site: "https://docs.dyno.gg/modules/welcome",
    policy: "https://dyno.gg/privacy",
    cost: "Start with text. Custom images require Premium.",
    review:
      "Join events and names. View Channel, Send Messages and Embed Links in the welcome area. No role grants.",
    steps:
      "From dyno.gg choose your server → Modules → Welcome → Settings. Choose Message. Turn off DM delivery. Set Welcome Channel to the room below, enter your text and save. Turn off competing welcomes.",
  },
  {
    name: "Captcha.bot",
    id: "512333785338216465",
    job: "gate",
    site: "https://docs.captcha.bot/introduction/getting-started",
    policy: "https://www.captcha.bot/legal",
    cost: "Free web check with one role. Image challenges cost extra.",
    review:
      "Manage Roles plus panel viewing, posting and embeds. External web verification links a Discord account to a browser session. Explain privacy and offer human help.",
    steps:
      "On captcha.bot open your server dashboard. Set verification channel and verified role below. Choose Button panel and web verification. Save and post once. Disable kick and ban timers. Check the exact captcha.bot domain. Never run commands, scan a login QR code or share login codes.",
  },
  {
    name: "Carl-bot",
    job: "menu",
    id: "235148962103951360",
    site: "https://carl.gg/",
    cost: "Check menu limits.",
    review:
      "Manage Roles and menu access expose role choices. Prefer Onboarding.",
  },
  {
    name: "MEE6",
    job: "welcome",
    site: "https://mee6.xyz/",
    cost: "Premium options. Check greeting limits.",
    review:
      "Join details and posting access. Turn off leveling and moderation overlap.",
  },
  {
    name: "ProBot",
    id: "282859044593598464",
    job: "welcome",
    site: "https://probot.io/",
    cost: "Premium options. Check text limits.",
    review:
      "Join events and posting. Avoid image profiles and duplicate greetings.",
  },
  {
    name: "Double Counter",
    job: "gate",
    site: "https://doublecounter.gg/",
    cost: "Free detection. Check paid actions.",
    review:
      "Account matching and network signals may affect shared households. Review appeals and role grants. Decline automatic bans.",
  },
  {
    name: "Wick",
    job: "gate",
    site: "https://wickbot.com/",
    cost: "Confirm verification tier.",
    review:
      "Review account signals, quarantine and moderation powers. Avoid competing grants.",
  },
  {
    name: "Ticket Tool",
    job: "tickets",
    site: "https://tickettool.xyz/",
    cost: "Check panel and transcript limits.",
    review:
      "Private conversations and transcripts. Review Manage Channels and ticket exceptions.",
  },
  {
    name: "Iris",
    job: "trap",
    site: "https://irisbot.site/docs/honeypot",
    cost: "Check log-only availability.",
    review:
      "Review stored message logs. Default action can remove people. Require Log only and deletion off.",
  },
  {
    name: "Garita",
    job: "trap",
    site: "https://garitabot.com/en/support",
    cost: "Security described as free.",
    review:
      "Review retained incident data, appeals and sanctions. Skip unless a private alert without punishment is possible.",
  },
  {
    name: "YAGPDB",
    job: "menu",
    site: "https://yagpdb.xyz/",
    cost: "Review premium limits.",
    review:
      "Role assignments and Manage Roles. Inspect custom commands for other grants.",
  },
  {
    name: "Sapphire",
    job: "menu",
    site: "https://sapph.xyz/",
    cost: "Confirm current terms.",
    review:
      "Check menu support and Manage Roles. Review seven-day message metadata collection. Avoid competing automations.",
  },
  {
    name: "Statbot",
    job: "stats",
    site: "https://statbot.net/",
    cost: "Verify history limits.",
    review:
      "Activity and voice metadata. Restrict visibility and avoid private room tracking.",
  },
  {
    name: "ServerStats",
    job: "stats",
    site: "https://serverstats.bot/",
    cost: "Premium extras.",
    review:
      "Counter names can expose small groups. Review Manage Channels and isolate counters.",
  },
  {
    name: "Disboard",
    job: "listing",
    site: "https://disboard.org/",
    cost: "Check listing terms.",
    review:
      "Invites and descriptions become public. Skip for a private server.",
  },
];
const id = z.string().regex(/^[\w-]{1,40}$/);
export const options = z.object({
  method: z
    .enum(["Suggest", "Discord", "Installed", "Research", "Manual", "Skip"])
    .default("Suggest"),
  bot: id.optional(),
  room: id.optional(),
  role: id.optional(),
  responsible: z.enum(["Owner", "Staff"]).default("Owner"),
  confirmed: z.boolean().optional(),
  duplicate: z.boolean().optional(),
  configured: z.string().max(320).optional(),
  tested: z.string().max(320).optional(),
});
export const handoff = z.object({
  paid: z.boolean().default(false),
  web: z.boolean().default(false),
  moderation: z.boolean().default(false),
  accessible: z.boolean().default(true),
  created: z.array(id).optional(),
  changed: z.array(id).optional(),
  tasks: z.partialRecord(z.enum(keys), options).default({}),
});
export type Handoff = z.infer<typeof handoff>;
