import { bit, channels, flags, list, known } from "./catalog";
import {
  changeRule,
  rules,
  sync,
  type Project,
  type Room,
  type Server,
  type Rule,
} from "./model";
import { gaps, resolve } from "./permissions";
export type Policy = NonNullable<Project["policies"]>[number];
export const children = (s: Server, c: Room) =>
  s.rooms.filter((r) => r.parent_id === c.id && rules(r) === rules(c));
export function setCategory(s: Server, c: Room, rows: Rule[]) {
  if (c.type !== 4 || c.policy !== "ordinary")
    throw Error("Review this exception individually.");
  const linked = children(s, c);
  c.permission_overwrites = structuredClone(rows);
  for (const r of linked) sync(s, r, c);
}
export function approve(
  p: Project,
  s: Server,
  c: Room,
  name: string,
  template?: string,
) {
  const t = p.presets?.find((x) => x.id === template);
  const policy: Policy = {
    id: c.id,
    name,
    rules: structuredClone(c.permission_overwrites),
    roles: s.roles.map(({ id, permissions }) => ({ id, permissions })),
    template: t?.id,
    inherited: structuredClone(t?.rules),
  };
  p.policies = [...(p.policies ?? []).filter((x) => x.id !== c.id), policy];
}
export const choice = (rows: Rule[], id: string, n: number) => {
  const row = rows.find((x) => !x.type && x.id === id);
  return BigInt(row?.allow ?? 0) & bit(n)
    ? "Allow"
    : BigInt(row?.deny ?? 0) & bit(n)
      ? "Deny"
      : "Inherit";
};
export function deltas(before: bigint, after: bigint) {
  const delta = (a: bigint, b: bigint) => list(a & ~b & channels);
  return [
    delta(after, before) && "gains " + delta(after, before),
    delta(before, after) && "loses " + delta(before, after),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function effects(
  a: Server,
  b: Server,
  c: Room,
  d: Room,
  individuals = true,
) {
  const lines: string[] = [];
  const ids = new Set([...a.roles, ...b.roles].map((r) => r.id));
  for (const id of ids) {
    const left = a.roles.find((x) => x.id === id),
      right = b.roles.find((x) => x.id === id);
    const before = left
      ? resolve(a, c, [id], undefined, undefined, false).value
      : 0n;
    const after = right
      ? resolve(b, d, [id], undefined, undefined, false).value
      : 0n;
    const change = deltas(before, after);
    if (change) lines.push((right ?? left)!.name + " " + change);
  }
  if (individuals)
    for (const [i, m] of (b.members ?? []).entries()) {
      const change = deltas(
        resolve(a, c, m.roles, m, undefined, false).value,
        resolve(b, d, m.roles, m, undefined, false).value,
      );
      if (change) lines.push("Member " + (i + 1) + " " + change);
    }
  if (rules(c) !== rules(d) && !lines.length)
    lines.push(
      "Rules changed. Single roles look the same. Check combinations and personal exceptions.",
    );
  return lines;
}
export function drift(policy: Policy, s: Server, c: Room) {
  const a = {
    ...s,
    roles: policy.roles.map((r) => ({
      ...s.roles.find((x) => x.id === r.id)!,
      name: s.roles.find((x) => x.id === r.id)?.name ?? "Former role",
      ...r,
    })),
  };
  const before = { ...c, permission_overwrites: policy.rules };
  return effects(a, s, before, c, false);
}
// Compare each setting against the last linked value, never against a new template alone.
export function proposal(p: Project, policy: Policy, restore: string[] = []) {
  const s = p.draft,
    cat = s.rooms.find((c) => c.id === policy.id),
    preset = p.presets?.find((t) => t.id === policy.template);
  if (!cat || cat.policy !== "ordinary" || cat.type !== 4 || !preset) return;
  const room = structuredClone(cat),
    custom: { key: string; label: string; bit: number; id: string }[] = [];
  const base = policy.inherited ?? [];
  const blocked = [
    ...gaps(s, cat),
    ...gaps(s, { ...cat, permission_overwrites: preset.rules }),
  ];
  if (
    preset.rules.some((r) => r.type) ||
    s.roles.some((r) => BigInt(r.permissions) & ~known)
  )
    blocked.push("Review personal or unfamiliar settings separately.");
  for (const role of s.roles)
    for (const [n, label, channel] of flags) {
      if (!channel) continue;
      const local = choice(cat.permission_overwrites, role.id, n),
        next = choice(preset.rules, role.id, n),
        old = choice(base, role.id, n);
      if (local === next) continue;
      const key = [role.id, n, local, next].join(":");
      if (local !== old) {
        custom.push({
          key,
          label:
            role.name +
            " · " +
            label +
            " · keeping " +
            local +
            " instead of " +
            next,
          bit: n,
          id: role.id,
        });
        if (!restore.includes(key)) continue;
      }
      changeRule(room, role.id, bit(n), next);
    }
  return {
    cat,
    room,
    preset,
    custom,
    blocked,
    rooms: children(s, cat),
    changes: effects(s, s, cat, room),
  };
}
export function applyPreset(p: Project, selected: string[], restore: string[]) {
  for (const policy of p.policies ?? []) {
    if (!selected.includes(policy.id)) continue;
    const next = proposal(p, policy, restore);
    if (!next || next.blocked.length || p.mode === "Check Only") continue;
    setCategory(p.draft, next.cat, next.room.permission_overwrites);
    policy.inherited = structuredClone(next.preset.rules);
  }
}

// Adopt just the observed overwrite state of the selected family. Do not
// silently absorb moves, new exceptions, or an unreviewed change of audience.
export function restoration(p: Project, policy: Policy, live?: Server) {
  const cat = p.draft.rooms.find((x) => x.id === policy.id);
  if (
    !cat ||
    cat.policy !== "ordinary" ||
    cat.type !== 4 ||
    p.mode === "Check Only"
  )
    return;
  if (gaps(p.draft, { ...cat, permission_overwrites: policy.rules }).length)
    return;
  const now = live?.rooms.find((x) => x.id === policy.id);
  if (live && (!now || live.id !== p.base.id || gaps(live, now).length)) return;
  const family = [cat, ...children(p.draft, cat)];
  if (live && now) {
    const scanned = [now, ...children(live, now)];
    if (
      scanned.length !== family.length ||
      family.some(
        (c) =>
          !scanned.some(
            (y) =>
              y.id === c.id &&
              y.parent_id === c.parent_id &&
              y.type === c.type &&
              y.name === c.name,
          ) || !p.base.rooms.some((y) => y.id === c.id),
      )
    )
      return;
  }
  return family;
}
export function restorePolicy(p: Project, policy: Policy, live?: Server) {
  const family = restoration(p, policy, live);
  if (!family) throw Error("Review changed room membership before restoring.");
  if (live)
    for (const c of family) {
      const current = live.rooms.find((x) => x.id === c.id)!;
      p.base.rooms.find((x) => x.id === c.id)!.permission_overwrites =
        structuredClone(current.permission_overwrites);
    }
  setCategory(p.draft, family[0], policy.rules);
}
