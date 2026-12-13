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
import { mask } from "./catalog";
import {
  initial,
  outline,
  templates,
  memberships,
  type Design,
  type Space,
} from "./design";
export { templates, memberships };
export const roleNames: Record<string, string> = {
  Member: "Member",
  Moderator: "Moderator",
  Subscriber: "Subscriber",
  GuildLead: "Guild Lead",
  Interest: "Interest",
  Events: "Events",
};
export const order = [
  "Moderator",
  "GuildLead",
  "Subscriber",
  "Events",
  "Interest",
  "Member",
];
export function makeRole(key: string, d: Design, id = key) {
  const source =
    key === "Member"
      ? d.membership === "Private"
        ? d.staff
          ? "Staff"
          : "Owner"
        : "Bot"
      : key === "Interest"
        ? "Bot"
        : key === "Events"
          ? d.staff
            ? "Staff"
            : "Owner"
          : "Owner";
  return {
    id,
    name: roleNames[key],
    position: order.length - order.indexOf(key),
    managed: false,
    purpose: [
      key === "Moderator"
        ? "Moderation"
        : key === "Member"
          ? "Membership"
          : roleNames[key],
    ],
    permissions: "0",
    sources: [source],
  };
}
const publish = mask(11, 35, 36, 38);
export function roomPolicy(x: Space, everyone: string, role?: string) {
  const c: Room = {
    id: "preview",
    name: x.category,
    parent_id: null,
    type: 4,
    policy: "ordinary",
    permission_overwrites: [],
  };
  if (x.audience !== "everyone") changeRule(c, everyone, view, "Deny");
  if (x.mode === "read") changeRule(c, everyone, publish, "Deny");
  const target = x.audience === "everyone" ? everyone : role;
  if (target)
    changeRule(
      c,
      target,
      view |
        history |
        (x.mode === "read" ? 0n : send) |
        (x.mode === "voice" ? mask(20, 21, 25) : 0n),
      "Allow",
    );
  return c.permission_overwrites;
}
export function buildDraft(name: string, d: Design): Project {
  const plan = outline(d);
  if (plan.unresolved)
    throw Error("Choose separate or shared announcements first.");
  if (!name.trim()) throw Error("Name your server first.");
  const s: Server = {
    name: name.trim(),
    id: "everyone",
    roles: [
      {
        id: "everyone",
        name: "@everyone",
        position: 0,
        managed: false,
        permissions: "0",
        purpose: [],
      },
      ...order
        .filter((k) => plan.roleKeys.includes(k))
        .map((k) => makeRole(k, d)),
    ],
    rooms: [],
    defaults: [],
    advanced: false,
    onboarding: d.onboarding,
    security: [],
    coverage: "Local template preview",
  };
  const groups = new Map<string, Room>();
  for (const x of plan.spaces) {
    let cat = groups.get(x.category);
    const entry = d.onboarding && x.category === "Welcome";
    const policy = roomPolicy(
      x,
      s.id,
      s.roles.find((r) => r.id === x.audience)?.id,
    );
    if (!cat) {
      cat = {
        id: "room" + s.rooms.length,
        name: x.category,
        type: 4,
        parent_id: null,
        policy: entry ? "entry" : "ordinary",
        permission_overwrites: entry
          ? roomPolicy({ ...x, mode: "chat" }, s.id)
          : policy,
      };
      s.rooms.push(cat);
      groups.set(x.category, cat);
    }
    if (
      !entry &&
      JSON.stringify(policy) !== JSON.stringify(cat.permission_overwrites)
    )
      throw Error("Review incompatible category rules.");
    const room: Room = {
      id: "room" + s.rooms.length,
      name: x.name,
      type: x.mode === "voice" ? 2 : 0,
      parent_id: cat.id,
      policy: "ordinary",
      permission_overwrites: structuredClone(policy),
    };
    s.rooms.push(room);
    if (entry) s.defaults.push(room.id);
  }
  const welcome =
    d.membership === "Private"
      ? "Read #how-to-join and ask the owner or staff to approve your Member role."
      : d.membership === "Open"
        ? "Accept the rules to join the conversation."
        : "Start in #verify to get Member. Never share your password or a login code.";
  return {
    version: 1,
    setup: structuredClone(d),
    base: structuredClone(s),
    draft: s,
    mode: "Setup",
    membership: d.membership,
    profile: d.moderation,
    notes: "",
    comments: "",
    migration: "Phase in · return visit",
    fallback: "Manual staff approval",
    messages: [
      "Welcome to " +
        s.name +
        "! Start in #rules. " +
        (d.onboarding ? "Pick your interests in Channels & Roles. " : "") +
        welcome,
      "Respect others in " +
        s.name +
        ". Never share passwords, codes or private messages.",
      welcome,
      "Need help? " +
        (plan.spaces.some((x) => x.name === "help")
          ? "Ask a general question in #help. "
          : "") +
        "Contact " +
        (d.staff ? "a Moderator" : "the owner") +
        " privately about access.",
    ],
  };
}
export function generate(
  name: string,
  features: string[],
  membership: string,
  onboarding: boolean,
  example = false,
): Project {
  if (!example) {
    const choices = [...new Set(features)];
    const d = initial();
    return buildDraft(name, {
      ...d,
      templates: choices.length ? choices : ["Custom Server"],
      membership: membership as Design["membership"],
      onboarding,
    });
  }
  // Preserve the deliberately inconsistent legacy server used in the audit walkthrough.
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
    ...(features.includes("General Community")
      ? ["introductions", "off-topic"]
      : features.includes("Gaming Community")
        ? ["looking-for-group", "game-chat"]
        : []),
  ]))
    if (!s.rooms.some((c) => c.name === n)) add(n, main);
  const staff = add("Staff");
  changeRule(staff, s.id, view, "Deny");
  changeRule(staff, "Moderator", view, "Allow");
  add("staff-chat", staff);
  add("announcements", main);
  add("ask-for-help", add("Support"));
  const c = add("old-reports", main);
  sync(s, c, main);
  c.permission_overwrites = structuredClone(staff.permission_overwrites);
  s.roles[0].permissions = String(view | send | history | (1n << 50n));
  return {
    version: 1,
    base: structuredClone(s),
    draft: s,
    mode: "Review",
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
      "Need help? Ask in #ask-for-help. Never post personal details.",
    ],
  };
}
