import { project, type Project, type Server, type Rule } from "./model";
import { report } from "./audits";
import type { Library } from "./catalog";
export const profiles = [
  "External Consultant",
  "Trusted Staff",
  "Anonymous Review",
];
export const privacy = (profile = profiles[0]) => ({
  roles: profile !== profiles[2],
  categories: profile !== profiles[2],
  server: profile === profiles[1],
  rooms: profile === profiles[1],
  counts: profile === profiles[1],
  identifiers: false,
  messages: false,
  comments: false,
});
export type Privacy = ReturnType<typeof privacy>;
export type Sent = NonNullable<Project["sent"]>[number];
export function settings(s: Server): Server {
  const { members, ...rest } = s;
  return structuredClone({
    ...rest,
    coverage: "Configuration only · run a deep scan to check members",
  });
}
function clearTests(p: Project) {
  for (const item of Object.values(p.handoff?.tasks ?? {})) {
    delete item.confirmed;
    delete item.configured;
    delete item.tested;
    delete item.ticketResult;
    delete item.ticketChecks;
  }
}
export function checkpoint(p: Project, s: Server, observed = false) {
  if (observed) clearTests(p);
  (p.backups ??= []).push({
    date: new Date().toISOString(),
    settings: settings(s),
    observed,
  });
}
export function log(p: Project, event: string) {
  (p.history ??= []).push({ date: new Date().toISOString(), event });
}
// A separate local plan can never resume the source visit or import its authority.
export function offlineDraft(p: Project): Project {
  if (p.mode !== "Check Only" || p.review || !/^\d{16,21}$/.test(p.base.id))
    throw Error("Open your Check Only scan first.");
  const { membership, migration, fallback, profile, notes } = p;
  const copy = project.parse({
    version: 1,
    mode: "Review",
    base: p.base,
    draft: structuredClone(p.base),
    membership,
    migration,
    fallback,
    profile,
    notes,
    messages: [],
    comments: "",
  });
  checkpoint(copy, copy.base, true);
  log(copy, "Started a separate draft from the saved Check Only baseline");
  return copy;
}
export function portable(p: Project, members = false, backups = false) {
  if (p.review) throw Error("Return the offline review instead.");
  const x = project.parse(p);
  if (!members) {
    x.base = settings(x.base);
    x.draft = settings(x.draft);
  }
  if (!backups) {
    delete x.backups;
    clearTests(x);
  } else for (const b of x.backups ?? []) b.settings = settings(b.settings);
  // Stored invitations are already sanitized, but can carry optional aggregate counts.
  delete x.decisions;
  return x;
}
const roleOnly = (rows: Rule[], map: (x: string) => string) =>
  rows.filter((x) => !x.type).map((x) => ({ ...x, id: map(x.id) }));
export function prepare(
  p: Project,
  o: Privacy,
  lib: Library,
  id = crypto.randomUUID(),
) {
  if (p.review) throw Error("Use Return review.");
  const ids = new Map<string, string>();
  const map = (key: string) => {
    if (!ids.has(key)) ids.set(key, o.identifiers ? key : "ref" + ids.size);
    return ids.get(key)!;
  };
  const s = p.draft;
  // Share only the proposed state. Its safe copy becomes the reviewer's baseline.
  const draft: Server = {
    id: map(s.id),
    name: o.server ? s.name : "Review server",
    security: [],
    onboarding: s.onboarding,
    advanced: s.advanced,
    defaults: s.defaults.map(map),
    coverage:
      o.counts && s.members
        ? s.members.length + " members sampled"
        : "Sanitized review · no member details",
    roles: s.roles.map((r, i) => ({
      id: map(r.id),
      name: r.id === s.id ? "@everyone" : o.roles ? r.name : "Role " + i,
      permissions: r.permissions,
      managed: r.managed,
      position: r.position,
      purpose: r.purpose,
    })),
    rooms: s.rooms.map((c, i) => ({
      ...c,
      id: map(c.id),
      parent_id: c.parent_id ? map(c.parent_id) : null,
      name: (c.type === 4 ? o.categories : o.rooms)
        ? c.name
        : (c.type === 4 ? "Category " : "Room ") + i,
      permission_overwrites: roleOnly(c.permission_overwrites, map),
    })),
  };
  const original = project.parse({
    version: 1,
    base: draft,
    draft,
    mode: "Review",
    notes: "",
    comments: o.comments ? p.comments : "",
    messages: o.messages ? p.messages : [],
    profile: p.profile,
    membership: p.membership,
    migration: p.migration,
    fallback: p.fallback,
    policies: p.policies?.map((x, i) => ({
      id: map(x.id),
      name: o.categories ? x.name : "Policy " + (i + 1),
      roles: x.roles.map((r) => ({ ...r, id: map(r.id) })),
      rules: roleOnly(x.rules, map),
      template: x.template && map(x.template),
      inherited: x.inherited && roleOnly(x.inherited, map),
    })),
    presets: p.presets?.map((x, i) => ({
      id: map(x.id),
      name: o.categories ? x.name : "Template " + (i + 1),
      rules: roleOnly(x.rules, map),
    })),
  });
  const findings = report(original, original.draft, lib, "Review").findings;
  if (s.rooms.some((c) => c.permission_overwrites.some((x) => x.type)))
    findings.push(
      "Personal exceptions omitted. The owner must check individual access.",
    );
  const packet = project.parse({
    ...original,
    review: { id, kind: "plan", findings, library: lib.version },
  });
  const sent: Sent = {
    id,
    date: new Date().toISOString(),
    original,
    ids: [...ids].map(([real, alias]) => [alias, real]),
  };
  return { packet, sent };
}
// Rebuild the outbound allowlist again in the main process. Local notes,
// reports and assignment answers must never hitch a ride on a reply.
export function reviewFile(p: Project, kind: "plan" | "return") {
  if (!p.review) throw Error("Missing review reference.");
  const clean = (s: Server) => ({
    ...s,
    native: undefined,
    threads: undefined,
    members: undefined,
    security: [],
    roles: s.roles.map((r) => ({ ...r, sources: undefined, botId: undefined })),
    rooms: s.rooms.map((c) => ({
      ...c,
      permission_overwrites: c.permission_overwrites.filter((x) => !x.type),
    })),
  });
  const rows = (rs: Rule[]) => rs.filter((x) => !x.type);
  return project.parse({
    version: 1,
    review: { ...p.review, kind },
    mode: "Review",
    base: clean(p.base),
    draft: clean(p.draft),
    notes: "",
    comments: p.comments,
    messages: p.messages,
    membership: p.membership,
    migration: p.migration,
    fallback: p.fallback,
    profile: p.profile,
    policies: p.policies?.map((x) => ({
      ...x,
      rules: rows(x.rules),
      inherited: x.inherited && rows(x.inherited),
    })),
    presets: p.presets?.map((x) => ({ ...x, rules: rows(x.rules) })),
  });
}
export function track(before: Project, after: Project) {
  if (before.history?.length !== after.history?.length) return;
  const changed = (a: unknown, b: unknown) =>
    JSON.stringify(a) !== JSON.stringify(b);
  const events: string[] = [];
  for (const field of ["roles", "rooms"] as const) {
    const old = new Map<string, unknown>();
    for (const item of before.draft[field]) old.set(item.id, item);
    for (const item of after.draft[field]) {
      if (changed(old.get(item.id), item))
        events.push((old.has(item.id) ? "Updated " : "Added ") + item.name);
      old.delete(item.id);
    }
    if (old.size) events.push("Removed " + old.size + " " + field);
  }
  for (const field of [
    "presets",
    "policies",
    "proposedPolicies",
    "reports",
    "messages",
    "comments",
    "membership",
    "profile",
    "migration",
    "fallback",
    "notes",
    "retention",
    "handoff",
    "posts",
  ] as const) {
    if (changed(before[field], after[field])) events.push("Updated " + field);
  }
  if (!events.length) return;
  const text = events.join(" · "),
    last = after.history?.at(-1);
  if (last?.event === text && Date.now() - Date.parse(last.date) < 30000)
    last.date = new Date().toISOString();
  else log(after, text);
}
