import { posts } from "./posts";
import { handoff } from "./services";
import { protection, preferences } from "./protection-schema";
import { design } from "./design";
import { list } from "./catalog";
import { access } from "./permissions";
export { access } from "./permissions";
import { z } from "zod";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/);
const name = z.string().min(1).max(150);
const bits = z.string().regex(/^\d{1,20}$/);
export const rule = z.object({
  id,
  type: z.union([z.literal(0), z.literal(1)]),
  allow: bits,
  deny: bits,
});
export const role = z.object({
  id,
  name,
  permissions: bits,
  position: z.number(),
  managed: z.boolean(),
  botId: z
    .string()
    .regex(/^\d{16,21}$/)
    .optional(),
  sources: z.array(name).optional(),
  purpose: z.array(name).default([]),
});
const room = z.object({
  id,
  name,
  type: z.number(),
  parent_id: id.nullable(),
  permission_overwrites: z.array(rule),
  incomplete: z.boolean().optional(),
  policy: z.enum(["ordinary", "entry", "bot"]).default("ordinary"),
});
export const server = z.object({
  native: protection.optional(),
  id,
  name,
  roles: z.array(role),
  rooms: z.array(room),
  onboarding: z.boolean(),
  advanced: z.boolean().default(false),
  defaults: z.array(id).default([]),
  threads: z
    .array(
      z.object({ name, parent: id, private: z.boolean(), locked: z.boolean() }),
    )
    .optional(),
  members: z
    .array(
      z.object({
        ref: id.optional(),
        owner: z.boolean().optional(),
        timedOut: z.boolean().optional(),
        pending: z.boolean().optional(),
        roles: z.array(id),
        bot: z.boolean(),
      }),
    )
    .optional(),
  coverage: z.string().default("Fictional example"),
  security: z.array(z.string()).default([]),
});
export type Server = z.infer<typeof server>;
export type Room = Server["rooms"][number];
export type Rule = z.infer<typeof rule>;
const fields = z.object({
  reports: z
    .array(
      z.object({
        date: name,
        version: z.number().int(),
        levels: z.array(z.number().int()),
        findings: z.array(z.string()),
        source: name,
      }),
    )
    .optional(),
  decisions: z
    .array(
      z.object({
        date: name,
        target: name,
        version: z.number().int(),
        summary: z.string(),
      }),
    )
    .optional(),
  policies: z
    .array(
      z.object({
        id,
        name,
        rules: z.array(rule),
        roles: z.array(z.object({ id, permissions: bits })),
        template: id.optional(),
        inherited: z.array(rule).optional(),
      }),
    )
    .optional(),
  presets: z.array(z.object({ id, name, rules: z.array(rule) })).optional(),
  version: z.literal(1),
  base: server,
  draft: server,
  notes: z.string().max(100000),
  mode: z.enum(["Setup", "Review", "Check Only"]),
  membership: name,
  migration: name,
  fallback: name,
  profile: name,
  messages: z.array(z.string().max(2000)),
  comments: z.string().max(100000),
});
const plan = fields.omit({ reports: true, decisions: true });
const invitation = z.object({
  id: z.uuid(),
  kind: z.enum(["plan", "return"]),
  findings: z.array(z.string()),
  library: z.number().int(),
});
export const sent = z.object({
  id: z.uuid(),
  date: name,
  original: plan,
  ids: z.array(z.tuple([id, id])),
});
export const strategies = [
  "Secure My Existing Layout",
  "Organize and Secure",
  "Complete Redesign",
  "Custom Scope",
] as const;
const layout = z.object({
  strategy: z.enum(strategies),
  selected: z.array(z.string()),
  skipped: z.array(z.string()),
  done: z.array(z.string()),
  template: name,
  audience: id,
  voice: z.boolean(),
  focus: id.optional(),
  design: design.optional(),
  bindings: z.record(id, id).optional(),
});
export const project = fields
  .extend({
    handoff: handoff.optional(),
    posts: posts.optional(),
    layout: layout.optional(),
    defense: preferences.optional(),
    setup: design.optional(),
    review: invitation.optional(),
    proposedPolicies: fields.shape.policies,
    sent: z.array(sent).optional(),
    backups: z
      .array(
        z.object({
          date: name,
          settings: server,
          observed: z.boolean().optional(),
        }),
      )
      .optional(),
    retention: z.number().int().min(1).max(3650).optional(),
    history: z.array(z.object({ date: name, event: z.string() })).optional(),
  })
  .refine(
    (p) =>
      p.base.id === p.draft.id &&
      p.backups?.some((b) => b.settings.id !== p.base.id) !== true &&
      [p.base, p.draft].every(
        (s) =>
          s.roles.some((r) => r.id === s.id) &&
          new Set(s.roles.map((r) => r.id)).size === s.roles.length &&
          new Set(s.rooms.map((r) => r.id)).size === s.rooms.length &&
          s.rooms.filter((r) => r.policy === "entry").length <= 1 &&
          s.rooms.every((r) => r.policy === "ordinary" || r.type === 4),
      ),
  );
export type Project = z.infer<typeof project>;
export const view = 1024n,
  send = 2048n,
  history = 65536n,
  admin = 8n,
  external = 1n << 50n;
export const dangers: [bigint, string, string][] = [
  [
    admin,
    "Administrator",
    "Bypasses private room rules. Reserve this for trusted administration.",
  ],
  [
    1n << 28n,
    "Manage Roles",
    "Can change lower roles. Check who can assign them.",
  ],
  [
    32n,
    "Manage Server",
    "Can change server settings and add apps. Limit to trusted staff.",
  ],
  [16n, "Manage Channels", "Can remove rooms. Keep this with room managers."],
  [
    1n << 29n,
    "Manage Webhooks",
    "Webhooks can post as a trusted-looking sender. Remove unused integrations.",
  ],
  [
    1n << 17n,
    "Mention everyone",
    "Mass pings can disrupt the whole community. Restrict announcements.",
  ],
  [
    external,
    "Use External Apps",
    "Personal apps can post public replies. Limit public posting to trusted roles.",
  ],
  [6n, "Kick or ban members", "Only trained moderators should remove people."],
];
export function rules(c: Room) {
  return c.permission_overwrites
    .map((x) => [x.type, x.id, x.allow, x.deny].join(":"))
    .sort()
    .join("|");
}
export function follows(s: Server, c: Room) {
  return s.rooms.find((x) => x.type === 4 && x.id === c.parent_id);
}
export function changeRule(c: Room, id: string, mask: bigint, choice: string) {
  const old = c.permission_overwrites.find((x) => x.id === id && !x.type);
  const allow =
    (BigInt(old?.allow ?? 0) & ~mask) | (choice === "Allow" ? mask : 0n);
  const deny =
    (BigInt(old?.deny ?? 0) & ~mask) | (choice === "Deny" ? mask : 0n);
  c.permission_overwrites = c.permission_overwrites.filter((x) => x !== old);
  if (allow || deny)
    c.permission_overwrites.push({
      type: 0,
      id,
      allow: String(allow),
      deny: String(deny),
    });
}
export function sync(s: Server, c: Room, cat: Room) {
  if (
    cat.type !== 4 ||
    c.type === 4 ||
    cat.policy !== "ordinary" ||
    follows(s, c)?.policy === "bot"
  )
    throw Error("Review exceptions individually");
  c.parent_id = cat.id;
  c.permission_overwrites = structuredClone(cat.permission_overwrites);
}
export function onboardingStatus(s: Server) {
  const active = s.rooms.filter(
    (c) => c.type === 0 && s.defaults.includes(c.id) && !c.incomplete,
  );
  const visible = active.filter((c) => access(s, c, []) & view);
  const chat = visible.filter((c) => access(s, c, []) & send);
  const counts =
    visible.length +
    " visible default text rooms · " +
    chat.length +
    " open for chat.";
  const ready =
    s.onboarding && !s.advanced && visible.length >= 7 && chat.length >= 5;
  const message = !s.onboarding
    ? "Onboarding is off."
    : s.advanced
      ? "Advanced onboarding uses questions too. " +
        counts +
        " Confirm the combined requirements in Discord."
      : (ready
          ? "Standard onboarding counts met. "
          : "Review standard onboarding in Discord. ") +
        counts +
        " Aim for seven and five. Never open a private room to meet this count.";
  return { ready, message };
}
export function audit(s: Server, checks = dangers) {
  const issues = [...s.security];
  for (const r of s.roles)
    for (const [mask, label, why] of checks)
      if (BigInt(r.permissions) & mask)
        issues.push(r.name + " · " + label + ". " + why);
  for (const c of s.rooms) {
    const cat = follows(s, c);
    if (c.type !== 4) {
      if (!cat)
        issues.push(
          "#" + c.name + " has no category. Choose a home before syncing.",
        );
      else if (rules(c) !== rules(cat))
        issues.push(
          "#" +
            c.name +
            (cat.policy === "bot"
              ? " · Check the resident bot and test a new room."
              : cat.policy === "entry" && s.onboarding
                ? " · Review this onboarding exception."
                : " · Different rules from " +
                  cat.name +
                  ". Review before syncing."),
        );
    }
    if (c.permission_overwrites.some((x) => x.type))
      issues.push(
        c.name + " · Individual rules need review before moving anyone.",
      );
    for (const x of c.permission_overwrites)
      for (const [mask, label, why] of checks)
        if (mask !== admin && mask & BigInt(x.allow))
          issues.push(
            c.name +
              " · " +
              label +
              " explicitly allowed for " +
              (s.roles.find((r) => r.id === x.id)?.name ?? "a member") +
              ". " +
              why,
          );
  }
  const status = onboardingStatus(s);
  if (s.onboarding && !status.ready) issues.push(status.message);
  return issues;
}
export function compare(base: Server, draft: Server) {
  const lines: string[] = [];
  for (const r of draft.roles) {
    const old = base.roles.find((x) => x.id === r.id);
    if (!old || old.permissions !== r.permissions)
      lines.push(
        r.name +
          " · server permissions " +
          (old ? list(BigInt(old.permissions)) || "none" : "new") +
          " → " +
          (list(BigInt(r.permissions)) || "none"),
      );
  }
  for (const c of draft.rooms) {
    const old = base.rooms.find((x) => x.id === c.id);
    if (!old) {
      lines.push("New · " + c.name);
      continue;
    }
    if (old.parent_id !== c.parent_id || rules(old) !== rules(c))
      lines.push(
        c.name +
          " → " +
          (follows(draft, c)?.name ?? "category") +
          " · review access",
      );
    for (const r of draft.roles) {
      const before = access(base, old, [r.id]),
        after = access(draft, c, [r.id]);
      if (after & history && !(before & history))
        lines.push(
          "History risk · " +
            r.name +
            " could read older messages in " +
            c.name +
            ". Create a fresh channel instead.",
        );
      if ((before & view) !== (after & view))
        lines.push(r.name + (after & view ? " gains " : " loses ") + c.name);
      if ((before & send) !== (after & send))
        lines.push(
          r.name +
            (after & send ? " can now post in " : " can no longer post in ") +
            c.name,
        );
    }
  }
  return lines;
}
