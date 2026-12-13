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
  // Discord role tags identify the bot user. Older apps can have a different OAuth ID.
  id?: string;
  applicationId?: string;
  steps?: string;
  policy?: string;
};
export function identity(c: Provider) {
  return (
    (c.id ? "Bot user ID " + c.id : "Bot identity unconfirmed") +
    (c.applicationId
      ? " · Invitation application ID " + c.applicationId
      : " · Verify the invitation separately")
  );
}
export const catalog: Provider[] = [
  {
    name: "Dyno",
    id: "155149108183695360",
    applicationId: "161660517914509312",
    job: "welcome",
    site: "https://docs.dyno.gg/modules/welcome",
    policy: "https://dyno.gg/privacy",
    cost: "Start with text. Custom images require Premium.",
    review:
      "Join events and names. View Channel, Send Messages and Embed Links in the welcome area. No role grants.",
    steps:
      "At dyno.gg choose the server → Modules → Welcome. Select Message and turn off DM delivery. Set Welcome Channel to the mapped room, enter your text and choose Update. Enable the module, then reload to check. Turn off competing welcomes. Test with a regular account because Dyno ignores bot joins.",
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
    policy: "https://botlabs.gg/privacy-policy/",
    job: "menu",
    id: "235148962103951360",
    site: "https://carl.gg/",
    cost: "Check free menu limits against Premium.",
    review:
      "Manage Roles and menu access expose role choices. Prefer Onboarding.",
  },
  {
    name: "MEE6",
    job: "welcome",
    site: "https://mee6.xyz/",
    cost: "Premium options. Check greeting limits.",
    review:
      "Welcome can request mass mentions and file uploads. Decline extra powers. Review stored join data.",
  },
  {
    name: "ProBot",
    policy: "https://probot.io/privacy-policy",
    id: "282859044593598464",
    job: "welcome",
    site: "https://probot.io/",
    cost: "Premium options. Check text limits.",
    review:
      "View Channel, Send Messages and Embed Links. Review join events. Avoid image profiles and duplicate greetings.",
  },
  {
    name: "Double Counter",
    policy: "https://docs.doublecounter.gg/double-counter-en/legal",
    job: "gate",
    site: "https://doublecounter.gg/",
    cost: "Free detection. Check paid actions.",
    review:
      "Discord ID and IP address checks may affect shared households. Review appeals and role grants. Decline automatic bans.",
  },
  {
    name: "Wick",
    policy: "https://wickbot.com/legal/privacy",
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
    policy: "https://irisbot.site/privacy",
    job: "trap",
    site: "https://irisbot.site/docs/honeypot",
    cost: "Invite-only beta. Confirm terms.",
    review:
      "Review stored message logs. Default action can remove people. Require Log only and deletion off.",
  },
  {
    name: "Garita",
    policy: "https://garitabot.com/en/privacy",
    job: "trap",
    site: "https://garitabot.com/en/support",
    cost: "Security described as free.",
    review:
      "Skip for alert-only use. The documented honeypot asks for Ban Members. Review incident retention and appeals.",
  },
  {
    name: "YAGPDB",
    policy: "https://botlabs.gg/privacy-policy/",
    job: "menu",
    site: "https://yagpdb.xyz/",
    cost: "Review premium limits.",
    review:
      "Role assignments and Manage Roles. Inspect custom commands for other grants.",
  },
  {
    name: "Sapphire",
    policy: "https://sapph.xyz/privacy",
    job: "menu",
    site: "https://sapph.xyz/",
    cost: "Marketed as free. Recheck terms.",
    review:
      "Check menu support and Manage Roles. Review seven-day message metadata collection. Avoid competing automations.",
  },
  {
    name: "Statbot",
    policy: "https://docs.statbot.net/docs/faq/general/delete-data/",
    job: "stats",
    site: "https://statbot.net/",
    cost: "Free view covers 30 days. Older history costs extra.",
    review:
      "Viewing limits do not delete old activity data. Request removal. Skip role and channel management for basic stats.",
  },
  {
    name: "ServerStats",
    policy: "https://serverstats.bot/privacy-statement",
    job: "stats",
    site: "https://serverstats.bot/",
    cost: "Premium extras.",
    review:
      "Channel IDs and counters can expose small groups. Review Manage Channels and isolate counters.",
  },
  {
    name: "Disboard",
    policy: "https://disboard.org/site/tos",
    job: "listing",
    site: "https://disboard.org/",
    cost: "Free and Pro terms differ.",
    review:
      "Review invite creation and join tracking. Skip public listings for private servers.",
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
