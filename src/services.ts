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
  steps: string;
  evidence: string;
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
    evidence:
      "One greeting reached a practice member with DMs off. Only this path was observed.",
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
    evidence:
      "Challenge completion untested. Stop if extra permissions are mandatory or there is no accessible staff option.",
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
    evidence:
      "The public invite included kick and ban powers. Decline those for a menu.",
    applicationId: "235148962103951360",
    steps:
      "In a practice server start /reactionrole make as a manager. Pick the mapped room and a normal, removable reaction. Pair one emoji with the interest role. Leave automatic and sticky grants off. Remove the pairing if the role stays after reversing the reaction.",
    policy: "https://botlabs.gg/privacy-policy/",
    job: "menu",
    id: "235148962103951360",
    site: "https://github.com/botlabs-gg/carlbot-docs/blob/master/docs/roles.md",
    cost: "Check free menu limits against Premium.",
    review:
      "Manage Roles and menu access expose role choices. Prefer Onboarding.",
  },
  {
    name: "MEE6",
    evidence:
      "Confirm the actual bot invitation. Signing into the dashboard alone does not identify it.",
    policy: "https://mee6.xyz/privacy.html",
    steps:
      "In Welcome & Goodbye look for the public join message. Use the mapped room and one line of plain text. Leave private greetings, automatic roles, files and mass mentions off. If the switches are bundled or paid, keep a pinned welcome instead.",
    job: "welcome",
    site: "https://mee6bot.freshdesk.com/support/solutions/articles/101000484903-what-permissions-does-mee6-need-",
    cost: "Premium options. Check greeting limits.",
    review:
      "Welcome can request mass mentions and file uploads. Decline extra powers. Review stored join data.",
  },
  {
    name: "ProBot",
    evidence:
      "Public invitation terms could not be confirmed. Check them before making a decision.",
    steps:
      "Open Welcome in the dashboard. Under member join messages choose a channel message in the mapped room. Use text only and save. Leave private messages and welcome images off. Reopen the page and verify the saved destination.",
    policy: "https://probot.io/privacy-policy",
    id: "282859044593598464",
    job: "welcome",
    site: "https://docs.probot.io/en/modules/welcome",
    cost: "Premium options. Check text limits.",
    review:
      "View Channel, Send Messages and Embed Links. Review join events. Avoid image profiles and duplicate greetings.",
  },
  {
    name: "Double Counter",
    evidence:
      "The public invite requested Administrator. Decline it. Keep staff approval.",
    applicationId: "703886990948565003",
    steps:
      "Review the setup wizard without restarting an existing setup. Compare the verification room and verified role with the map. Require private logs and no public failure notices. If VPN or shared-network failures could identify a member, stop. Keep an appeal route open.",
    policy: "https://docs.doublecounter.gg/double-counter-en/legal",
    job: "gate",
    site: "https://docs.doublecounter.gg/double-counter-en/setup",
    cost: "Free detection. Check paid actions.",
    review:
      "Discord ID and IP address checks may affect shared households. Review appeals and role grants. Decline automatic bans.",
  },
  {
    name: "Wick",
    evidence:
      "The public invite requested Administrator. Decline it for this job.",
    applicationId: "536991182035746816",
    steps:
      "Before automatic setup, compare quarantine, trusted roles and enforcement with existing rules. A newcomer check must not change who can punish members. Skip extra owners, immunity and automatic sanctions. If these changes cannot be isolated, leave setup off and use staff approval.",
    policy: "https://wickbot.com/legal/privacy",
    job: "gate",
    site: "https://docs.wickbot.com/setup/",
    cost: "Confirm verification tier.",
    review:
      "Review account signals, quarantine and moderation powers. Avoid competing grants.",
  },
  {
    name: "Ticket Tool",
    evidence:
      "Confirm permissions and transcript deletion terms first. Stop if all requested powers are mandatory.",
    steps:
      "In Panel Configs inspect one support panel. Put the button in the public read-only help room. Choose the separate private category for new tickets and a small helper team. Keep transcripts off until access and deletion are agreed. Fix the panel for future tickets, then check old rooms individually. Open a fresh ticket to test the new settings.",
    job: "tickets",
    site: "https://docs.tickettool.xyz/dashboard/panel-configs",
    cost: "Check panel and transcript limits.",
    review:
      "Private conversations and transcripts. Review Manage Channels and ticket exceptions.",
  },
  {
    name: "Iris",
    evidence: "Early access. Keep off unless moderation powers can be removed.",
    applicationId: "1464611588442030196",
    steps:
      "Under Admin → Moderation → Honeypot inspect Trap channels. Require Log only, deletion off and a private staff destination. Never accept the default removal action. A room with posting blocked cannot prove an alert works. Leave it closed until a separate practice test.",
    policy: "https://irisbot.site/privacy",
    job: "trap",
    site: "https://irisbot.site/docs/honeypot",
    cost: "Invite-only beta. Confirm terms.",
    review:
      "Review stored message logs. Default action can remove people. Require Log only and deletion off.",
  },
  {
    name: "Garita",
    evidence: "Decline Ban Members. Do not rely on an observation default.",
    applicationId: "1565150711870783618",
    steps:
      "Use the website simulator to compare Observation with enforcement without installing. Check for a private record and no deletion or removal. A simulation proves nothing about Discord delivery. Keep the module off and use manual staff reports.",
    policy: "https://garitabot.com/en/privacy",
    job: "trap",
    site: "https://garitabot.com/en/honeypot",
    cost: "Security described as free.",
    review:
      "Skip for alert-only use. The documented honeypot asks for Ban Members. Review incident retention and appeals.",
  },
  {
    name: "YAGPDB",
    evidence:
      "Confirm the invitation from the official control panel. Check for custom commands assigning the same role.",
    steps:
      "In Self-assignable Roles create an interest group with only the mapped badge. Allow removal. Use the role menu creation command for that group in the mapped room. Check the emoji mapping. Remove the menu if a second choice or custom command can grant Member.",
    policy: "https://botlabs.gg/privacy-policy/",
    job: "menu",
    site: "https://github.com/botlabs-gg/yagpdb-docs/blob/master/tools-and-utilities/self-assignable-roles.md",
    cost: "Review premium limits.",
    review:
      "Role assignments and Manage Roles. Inspect custom commands for other grants.",
  },
  {
    name: "Sapphire",
    evidence:
      "The general invite requests broad powers. Decline unrelated moderation and management.",
    applicationId: "678344927997853742",
    steps:
      "Inspect Message components. Look for a button that can toggle just the mapped interest. Label it with the badge name and provide a staff alternative. If you cannot confirm both add and remove actions in the dashboard, skip the button.",
    policy: "https://sapph.xyz/privacy",
    job: "menu",
    site: "https://sapph.xyz/",
    cost: "Marketed as free. Recheck terms.",
    review:
      "Check menu support and Manage Roles. Review seven-day message metadata collection. Avoid competing automations.",
  },
  {
    name: "Statbot",
    evidence:
      "The public invite requested Administrator. Decline it. Collection can begin on join.",
    applicationId: "491769129318088714",
    steps:
      "Before inviting, review Settings → Stats for exclusions and who can view the dashboard. Require private rooms excluded from the start. If this cannot be done, skip collection. For an existing install check deletion separately from the chart date range.",
    policy: "https://docs.statbot.net/docs/faq/general/delete-data/",
    job: "stats",
    site: "https://docs.statbot.net/docs/usage/settings/stats/",
    cost: "Free view covers 30 days. Older history costs extra.",
    review:
      "Viewing limits do not delete old activity data. Request removal. Skip role and channel management for basic stats.",
  },
  {
    name: "ServerStats",
    evidence: "Inspect channel management and isolate the counter area first.",
    applicationId: "458276816071950337",
    steps:
      "Review /setup and its channel and template choices in practice. Use /counter list to check options. Choose only a server total. Skip per-role counters and extra channels. Confirm each generated room follows its category before keeping it.",
    policy: "https://serverstats.bot/privacy-statement",
    job: "stats",
    site: "https://serverstats.bot/setup",
    cost: "Premium extras.",
    review:
      "Channel IDs and counters can expose small groups. Review Manage Channels and isolate counters.",
  },
  {
    name: "Disboard",
    evidence:
      "Public discovery is optional. Verify the invitation and listing owner before sharing anything.",
    steps:
      "Review the draft description, tags and invite destination privately. Never list a private community. Require staff approval before publication. Skip automated bumps and rewards for reviews. If a preview exposes private details, discard it and revoke the invite.",
    policy: "https://disboard.org/site/tos",
    job: "listing",
    site: "https://disboard.org/site/guidelines",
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
  research: z.string().max(40).optional(),
  category: id.optional(),
  room: id.optional(),
  role: id.optional(),
  responsible: z.enum(["Owner", "Staff"]).default("Owner"),
  confirmed: z.boolean().optional(),
  duplicate: z.boolean().optional(),
  configured: z.string().max(320).optional(),
  ticketResult: z.enum(["Passed", "Failed"]).optional(),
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
