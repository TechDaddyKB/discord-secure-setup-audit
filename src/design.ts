import { z } from "zod";

export const activities = {
  games: "Multiplayer games",
  stream: "Streaming announcements and clips",
  events: "Events and meetups",
  perks: "Subscriber perks",
  leadership: "Guild leadership",
  guild: "Guild roster and raids",
  family: "Family photos and gatherings",
  social: "Introductions and casual chat",
  support: "Questions and known issues",
  development: "Development and bug reports",
  business: "Team projects",
  study: "Study rooms",
  creative: "Showcase and feedback",
  voice: "Voice lounge",
} as const;
export type Activity = keyof typeof activities;
export const templates: Record<string, Activity[]> = {
  "Gaming Community": ["games", "events", "leadership"],
  "Streamer / Content Creator": ["stream", "perks"],
  "Gaming Guild / Clan": ["guild", "games", "leadership", "events"],
  "Friends & Family": ["family", "social"],
  "General Community": ["social"],
  "Technical Support": ["support"],
  "Software / Open Source": ["development", "support"],
  "Business / Organization": ["business"],
  "Education / Study Group": ["study"],
  "Creative Community": ["creative"],
  "Events / Conventions": ["events"],
  "Membership / Subscription": ["perks"],
  "Custom Server": [],
};
const membershipNames = ["Open", "Verified", "Private", "Hybrid"] as const;
export const memberships = [...membershipNames];
export const design = z.object({
  templates: z
    .array(z.string().refine((t) => Object.hasOwn(templates, t)))
    .min(1)
    .max(13),
  extras: z.array(z.enum(activitiesKeys())).max(Object.keys(activities).length),
  omit: z.array(z.enum(activitiesKeys())).max(Object.keys(activities).length),
  publicChat: z.enum(["Everyone", "Lobby only", "Members only"]),
  verification: z.boolean(),
  staff: z.boolean(),
  membership: z.enum(membershipNames),
  moderation: z.enum(["Relaxed", "Balanced", "Strict"]),
  onboarding: z.boolean(),
  privateEvents: z.boolean(),
  announcements: z.enum(["Ask", "Separate", "Share"]),
  alerts: z.boolean(),
});
function activitiesKeys() {
  return Object.keys(activities) as [Activity, ...Activity[]];
}
export type Design = z.infer<typeof design>;
export function initial(template = "General Community"): Design {
  return {
    templates: [template],
    extras: [],
    omit: [],
    publicChat: "Members only",
    verification: true,
    staff: true,
    membership: "Verified",
    moderation: "Balanced",
    onboarding: false,
    privateEvents: false,
    announcements: "Ask",
    alerts: false,
  };
}
export function recommendation(d: Design): Design["membership"] {
  if (d.publicChat === "Everyone" && !d.verification) return "Open";
  if (d.publicChat === "Lobby only") return "Hybrid";
  return !d.verification && d.staff ? "Private" : "Verified";
}
export const membershipHelp = {
  Open: "Everyone can chat after rules screening. Staff must watch for spam and new accounts.",
  Verified:
    "A resident verification bot grants Member after a check. Keep staff approval available during outages.",
  Private:
    "Staff check every newcomer before granting Member. Expect a wait when staff are away.",
  Hybrid:
    "Everyone can chat in the lobby. A resident bot verifies members. Offer optional interests only after verification and moderate the public lobby.",
};
export function enabled(d: Design) {
  return [
    ...new Set([...d.templates.flatMap((t) => templates[t]), ...d.extras]),
  ].filter((x) => !d.omit.includes(x));
}
export function selectActivity(d: Design, key: Activity, on: boolean): Design {
  const extras = d.extras.filter((x) => x !== key),
    omit = d.omit.filter((x) => x !== key);
  return {
    ...d,
    extras: on ? [...extras, key] : extras,
    omit: on ? omit : [...omit, key],
  };
}
export type Space = {
  name: string;
  category: string;
  purpose: string;
  audience: string;
  mode: "read" | "chat" | "voice";
  dependencies: string[];
  sources: string[];
};
export function signature(x: Space) {
  return JSON.stringify([
    x.purpose,
    x.audience,
    x.mode,
    [...new Set(x.dependencies)].sort(),
  ]);
}
// Compare proposals only. Discord rooms and IDs never enter the consolidation pass.
export function consolidate(items: Space[]) {
  const groups = new Map<string, Space>();
  for (const x of items) {
    const key = signature(x),
      old = groups.get(key);
    if (old) old.sources = [...new Set([...old.sources, ...x.sources])];
    else groups.set(key, structuredClone(x));
  }
  return [...groups.values()];
}
export function outline(input: Design) {
  const d = design.parse(input),
    active = enabled(d),
    requests: Space[] = [];
  const members = d.membership === "Open" ? "everyone" : "Member";
  const ask =
    active.includes("stream") && active.includes("events") && !d.privateEvents;
  const shared = ask && d.announcements === "Share";
  const add = (
    source: string,
    name: string,
    category: string,
    audience = members,
    mode: Space["mode"] = "chat",
    dependencies: string[] = [],
    purpose = name,
  ) => {
    requests.push({
      name,
      category,
      purpose,
      audience,
      mode,
      dependencies: [
        ...dependencies,
        ...(audience === "everyone" ? [] : [audience]),
      ],
      sources: [source],
    });
  };
  for (const t of new Set(d.templates)) {
    const entry = d.onboarding ? ["Onboarding"] : [];
    for (const n of ["rules", "welcome"])
      add(t, n, "Welcome", "everyone", "read", entry);
    if (d.onboarding)
      for (const n of [
        "lobby",
        "introductions",
        "questions",
        "events",
        "suggestions",
      ])
        add(t, n, "Welcome", "everyone", "chat", entry);
    else if (d.membership === "Hybrid") add(t, "lobby", "Lobby", "everyone");
    if (d.membership !== "Open")
      add(
        t,
        d.membership === "Private" ? "how-to-join" : "verify",
        d.onboarding ? "Getting access" : "Welcome",
        "everyone",
        "read",
        [
          d.membership === "Private"
            ? "Manual approval"
            : "Verification service",
        ],
      );
    if (d.membership === "Hybrid")
      add(t, "choose-interests", "News", members, "read", [
        "Verified interest",
      ]);
    add(t, "general", "Community");
    if (d.staff) add(t, "staff-chat", "Staff", "Moderator");
    const features = new Set([
      ...templates[t],
      ...(t === d.templates[0] ? d.extras : []),
    ]);
    for (const a of features) {
      if (!active.includes(a)) continue;
      const source = t + " · " + activities[a];
      const chat = (...names: string[]) =>
        names.forEach((n) => add(source, n, "Community"));
      switch (a) {
        case "games":
          chat("looking-for-group", "game-chat");
          break;
        case "guild":
          chat("raid-planning", "roster");
          break;
        case "family":
          chat("photos", "get-togethers");
          break;
        case "social":
          if (!d.onboarding) chat("introductions");
          chat("off-topic");
          break;
        case "support":
          chat("help");
          add(source, "known-issues", "News", members, "read");
          break;
        case "development":
          chat("development", "bug-reports");
          break;
        case "business":
          chat("projects", "team-chat");
          break;
        case "study":
          chat("homework", "resources");
          break;
        case "creative":
          chat("showcase", "feedback");
          break;
        case "voice":
          add(source, "Voice lounge", "Voice", members, "voice");
          break;
        case "leadership":
          add(
            source,
            "guild-leadership",
            "Guild leadership",
            "GuildLead",
            "chat",
            ["Owner approval"],
            "private discussion",
          );
          break;
        case "perks":
          add(
            source,
            "subscriber-chat",
            "Subscribers",
            "Subscriber",
            "chat",
            ["Subscription"],
            "private discussion",
          );
          add(source, "perks", "Subscribers", "Subscriber", "chat", [
            "Subscription",
          ]);
          add(source, "member-news", "Subscriber news", "Subscriber", "read", [
            "Subscription",
          ]);
          break;
        case "stream":
          chat("clips");
          add(
            source,
            shared ? "announcements" : "stream-alerts",
            "News",
            members,
            "read",
            ["Publisher"],
          );
          break;
        case "events":
          add(
            source,
            shared ? "announcements" : "event-announcements",
            d.privateEvents ? "Event news" : "News",
            d.privateEvents ? "Events" : members,
            "read",
            ["Publisher"],
          );
          for (const n of ["schedule", "meetups"])
            add(
              source,
              n,
              d.privateEvents ? "Private events" : "Community",
              d.privateEvents ? "Events" : members,
            );
          break;
      }
    }
  }
  if (d.membership === "Hybrid")
    add("Interest choice", "interest-chat", "Interests", "Interest", "chat", [
      "Verified interest",
    ]);
  if (d.alerts)
    add(
      "Staff alerts",
      "safety-alerts",
      d.staff ? "Staff" : "Owner alerts",
      d.staff ? "Moderator" : "Owner",
    );
  const spaces = consolidate(requests);
  const roleKeys = [...new Set(spaces.map((x) => x.audience))].filter(
    (x) => x !== "everyone" && x !== "Owner",
  );
  const advice = [
    "Start with Discord Rules Screening and " +
      d.moderation +
      " AutoMod settings. Screening does not grant a role.",
    d.moderation === "Strict"
      ? "Review spam, keyword and mention blocks with staff before enabling."
      : d.moderation === "Relaxed"
        ? "Start with alerts and review false positives."
        : "Review spam blocks and send questionable posts to staff.",
    membershipHelp[d.membership],
    "Keep external apps, mass mentions, webhooks and role management off for ordinary members.",
  ];
  if (d.membership === "Private")
    advice.push(
      "Explain how to contact staff in #how-to-join. Keep personal details out of public rooms.",
    );
  if (!d.staff)
    advice.push(
      "The owner handles moderation and fallback approvals. Recruit a trusted helper before growing.",
    );
  if (["Hybrid", "Verified"].includes(d.membership))
    advice.push(
      "Look for a trusted resident verification bot first. Open Bot guides to compare options and check the manual fallback. Use #verify for instructions. Place it above Member and below staff. Never use the temporary setup bot.",
    );
  if (d.membership === "Hybrid")
    advice.push(
      "Use #choose-interests for a role menu. Require Member before awarding Interest. Remove Interest when verification lapses. Either role can grant access by itself.",
    );
  if (active.includes("perks"))
    advice.push(
      "Check subscription status before granting Subscriber. Remove it when the subscription ends.",
    );
  if (active.includes("leadership"))
    advice.push(
      "Only the owner should grant Guild Lead. Keep it out of role menus.",
    );
  if (active.includes("events") && d.privateEvents)
    advice.push(
      "Grant Events only to approved guests. Keep event notices private too.",
    );
  if (!d.staff && d.membership === "Private")
    advice.push("You must approve each newcomer yourself.");
  if (active.includes("stream"))
    advice.push(
      "Post stream notices yourself or review the existing notification bot. Limit publishing to the planned news category.",
    );
  if (roleKeys.some((x) => ["Events", "Subscriber", "GuildLead"].includes(x)))
    advice.push(
      "A special role can open its area on its own. Check membership before granting it and revoke it when access ends.",
    );
  if (d.alerts)
    advice.push(
      "Route native AutoMod alerts to #safety-alerts. Review reports manually.",
    );
  if (d.onboarding)
    advice.push(
      "Use onboarding questions for harmless interests only. Never offer access roles as public choices.",
    );
  return {
    spaces,
    roleKeys,
    advice,
    ask,
    unresolved: ask && d.announcements === "Ask",
    separate:
      active.includes("stream") && active.includes("events") && d.privateEvents,
  };
}
