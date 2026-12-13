import { z } from "zod";
import type { Project, Server } from "./model";
import { catalog } from "./services";
export const titles = ["Welcome", "Rules", "Verification", "Help"];
const key = z.string().regex(/^[\w-]{1,40}$/);
export const snow = z.string().regex(/^\d{16,21}$/);
const text = z.string().max(2000);
const record = z.object({ room: key, text, stamp: z.string().max(50000) });
export const receipt = record
  .extend({
    bot: snow,
    id: snow.optional(),
    pending: z.boolean(),
    prior: text.optional(),
    attempt: text.optional(),
  })
  .refine((r) => r.pending || !!r.id);
export const posts = z.object({
  destinations: z.array(key.nullable()).max(4).default([]),
  rules: key.optional(),
  verification: key.optional(),
  role: key.optional(),
  help: key.optional(),
  service: z.string().max(100).optional(),
  owners: z.array(record.nullable()).max(4).default([]),
  receipts: z.array(receipt.nullable()).max(4).default([]),
});
export type Posts = z.infer<typeof posts>;
export type Receipt = z.infer<typeof receipt>;
export function config(p: Project) {
  return (p.posts ??= posts.parse({}));
}
export function put<T>(a: (T | null)[], i: number, v: T | null) {
  while (a.length <= i) a.push(null);
  a[i] = v;
}
export function remapPosts(p: Project, map: (id: string) => string) {
  const a = p.posts;
  if (!a) return;
  for (const k of ["rules", "verification", "help", "role"] as const)
    if (a[k]) a[k] = map(a[k]);
  a.destinations = a.destinations.map((x) => (x ? map(x) : null));
  for (const o of a.owners) if (o) o.room = map(o.room);
}
export function links(p: Project) {
  const s = p.draft,
    a = p.posts,
    g = p.handoff?.tasks.gate;
  const find = (name: string) => {
    const xs = s.rooms.filter((r) => r.type === 0 && r.name === name);
    return xs.length === 1 ? xs[0].id : undefined;
  };
  const bot = s.roles.find((r) => r.id === g?.bot);
  const service =
    a?.service?.trim() ||
    (g?.method === "Installed" && bot?.botId
      ? (catalog.find((x) => x.id === bot.botId)?.name ?? bot.name)
      : g?.method === "Discord"
        ? "Discord"
        : g?.method === "Manual"
          ? "manual staff approval"
          : "");
  return {
    rules: a?.rules ?? find("rules"),
    verification: a?.verification ?? g?.room ?? find("verify"),
    help:
      a?.help ??
      find("help") ??
      (s.id === "everyone" ? find("ask-for-help") : undefined),
    role: a?.role ?? g?.role,
    service,
  };
}
export const suggestions = [
  "Welcome to {server}! Start in {rules}. Follow the instructions in {verification} for {service}. Ask staff if you get stuck.",
  "In {server}, respect others and protect private information. Never share passwords or sign-in codes. Read {rules} before joining in.",
  "Open {verification} and follow the steps for {service} to receive the {role} role. If this fails, ask staff for help.",
  "Need help in {server}? Ask a general question in {help}. Keep personal details private. Never send login codes.",
];
export function draft(p: Project, i: number, s: Server = p.draft) {
  const a = p.posts,
    l = links(p),
    raw = p.messages[i] ?? "",
    dest = a?.destinations[i],
    room = s.rooms.find((r) => r.id === dest && r.type === 0);
  const issues: string[] = [],
    rooms = new Set<string>(),
    roles = new Set<string>();
  if (room) rooms.add(room.id);
  const body = raw
    .replace(
      /\{(server|rules|verification|role|service|help)\}/g,
      (match, k: keyof typeof l | "server") => {
        if (k === "server") return s.name;
        if (k === "service") {
          if (l.service) return l.service;
        } else if (k === "role") {
          const r = s.roles.find((r) => r.id === l.role && r.id !== s.id);
          if (r) {
            roles.add(r.id);
            return r.name;
          }
        } else {
          const r = s.rooms.find((r) => r.id === l[k] && r.type === 0);
          if (r) {
            rooms.add(r.id);
            return "#" + r.name;
          }
        }
        issues.push("Choose a value for " + match + ".");
        return match;
      },
    )
    .trim();
  if (!body || body.length > 2000)
    issues.push("Use 1 to 2,000 characters after filling in names.");
  if (
    /@(?:everyone|here)|<@|[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/i.test(
      body,
    )
  )
    issues.push(
      "Remove mentions and hidden control characters before copying or posting.",
    );
  for (const r of s.rooms)
    if (
      r.type === 0 &&
      (body.includes("#" + r.name) || body.includes("<#" + r.id + ">"))
    )
      rooms.add(r.id);
  for (const r of s.roles)
    if (r.id !== s.id && body.includes(r.name)) roles.add(r.id);
  const gate = p.handoff?.tasks.gate;
  const entry =
    i === 0 || i === 2 || /\{(verification|service|role)\}/.test(raw);
  if (entry) {
    if (l.role) roles.add(l.role);
    if (l.verification) rooms.add(l.verification);
    if (gate?.bot && gate.method === "Installed") roles.add(gate.bot);
  }
  if (i === 0 && l.rules) rooms.add(l.rules);
  if (i === 3 && l.help) rooms.add(l.help);
  const refs = [...rooms].sort().map((id) => {
    const c = s.rooms.find((r) => r.id === id && r.type === 0);
    if (!c) issues.push("Check missing room " + id + ".");
    return [id, c?.name, c?.parent_id];
  });
  const badges = [...roles].sort().map((id) => {
    const r = s.roles.find((r) => r.id === id);
    if (!r) issues.push("Check missing role " + id + ".");
    return [id, r?.name, r?.botId];
  });
  const stamp = JSON.stringify([
    s.id,
    s.name,
    refs,
    badges,
    entry
      ? [
          p.membership,
          p.fallback,
          l.service,
          gate?.method,
          gate?.bot,
          gate?.role,
          gate?.room,
          s.onboarding,
        ]
      : null,
    i === 0 || i === 2 ? p.messages[1] : null,
    i === 0 ? p.messages[2] : null,
  ]);
  const canCopy = issues.length === 0;
  if (!room) issues.push("Choose a text room to track or publish this post.");
  const saved = a?.receipts[i] ?? a?.owners[i];
  return {
    body,
    canCopy,
    stamp,
    room,
    issues,
    rooms: [...rooms],
    roles: [...roles],
    saved,
    stale:
      !!saved &&
      (saved.stamp !== stamp || saved.text !== body || saved.room !== dest),
  };
}
export function observedChange(p: Project, i: number) {
  return (
    !p.review &&
    p.base.id !== "everyone" &&
    draft(p, i, p.backups?.findLast((b) => b.observed)?.settings ?? p.base)
      .stamp !== draft(p, i).stamp
  );
}

export function needsPostReview(p: Project) {
  return (
    !p.review &&
    titles.some((_, i) => {
      const r = p.posts?.receipts[i];
      return (
        !!r?.pending ||
        (!!(r || p.posts?.owners[i]) &&
          (draft(p, i).stale || observedChange(p, i)))
      );
    })
  );
}
