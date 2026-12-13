import {
  changeRule,
  view,
  send,
  history,
  sync,
  type Project,
  type Server,
  type Room,
} from "./model";
export const templates: Record<string, string[]> = {
  "Gaming Community": ["looking-for-group", "game-chat"],
  "Streamer / Content Creator": ["stream-alerts", "clips"],
  "Gaming Guild / Clan": ["raid-planning", "roster"],
  "Friends & Family": ["photos", "get-togethers"],
  "General Community": ["introductions", "off-topic"],
  "Technical Support": ["help", "known-issues"],
  "Software / Open Source": ["development", "bug-reports"],
  "Business / Organization": ["projects", "team-chat"],
  "Education / Study Group": ["homework", "resources"],
  "Creative Community": ["showcase", "feedback"],
  "Events / Conventions": ["schedule", "meetups"],
  "Membership / Subscription": ["perks", "member-news"],
  "Custom Server": [],
};
export const memberships = ["Open", "Verified", "Private", "Hybrid"];
export function generate(
  name: string,
  features: string[],
  membership: string,
  onboarding: boolean,
  example = false,
): Project {
  const s: Server = {
    id: "everyone",
    name,
    roles: ["everyone", "Member", "Moderator"].map((id, position) => ({
      id,
      name: position ? id : "@everyone",
      permissions: String(view | send | history),
      managed: false,
      position,
      purpose: [],
    })),
    rooms: [],
    defaults: [],
    advanced: false,
    onboarding,
    security: [],
    coverage: "Fictional planning data",
  };
  const add = (name: string, cat?: Room) => {
    const r: Room = {
      id: "room" + s.rooms.length,
      name,
      type: cat ? 0 : 4,
      parent_id: cat?.id ?? null,
      permission_overwrites: structuredClone(cat?.permission_overwrites ?? []),
      policy: "ordinary",
    };
    s.rooms.push(r);
    return r;
  };
  const lobby = add("Welcome");
  if (onboarding) lobby.policy = "entry";
  else if (membership !== "Hybrid") changeRule(lobby, s.id, send, "Deny");
  for (const n of onboarding
    ? [
        "rules",
        "welcome",
        "lobby",
        "introductions",
        "questions",
        "events",
        "suggestions",
      ]
    : ["rules", "welcome", ...(membership === "Hybrid" ? ["lobby"] : [])]) {
    const r = add(n, lobby);
    if (onboarding) {
      s.defaults.push(r.id);
      if (["rules", "welcome"].includes(n)) changeRule(r, s.id, send, "Deny");
    }
  }
  const main = add("Community");
  if (membership !== "Open") {
    changeRule(main, s.id, view, "Deny");
    for (const id of ["Member", "Moderator"])
      changeRule(main, id, view, "Allow");
  }
  for (const n of new Set([
    "general",
    ...features.flatMap((x) => templates[x] ?? []),
  ]))
    if (!s.rooms.some((c) => c.name === n)) add(n, main);
  const staff = add("Staff");
  changeRule(staff, s.id, view, "Deny");
  changeRule(staff, "Moderator", view, "Allow");
  add("staff-chat", staff);
  if (example) {
    add("announcements", main);
    const c = add("old-reports", main);
    sync(s, c, main);
    c.permission_overwrites = structuredClone(staff.permission_overwrites);
    s.roles[0].permissions = String(view | send | history | (1n << 50n));
  }
  return {
    version: 1,
    base: structuredClone(s),
    draft: s,
    mode: example ? "Review" : "Setup",
    membership,
    notes: "",
    comments: "",
    migration: "Phase in · return visit",
    profile: "Balanced",
    fallback: "Manual staff approval",
    messages: [
      "Welcome to " + name + "! Start in #rules.",
      "Respect others. Never share passwords, codes or private messages.",
      membership === "Open"
        ? "Read the rules before posting."
        : "Ask staff about getting the Member role.",
      "Need help? Contact a moderator privately.",
    ],
  };
}
