import {
  changeRule,
  compare,
  project,
  rules,
  sync,
  type Project,
  type Room,
  type Rule,
} from "./model";
import { bit, flags, known, list } from "./catalog";
import { choice, effects, setCategory } from "./policy";
import { log, reviewFile } from "./transfer";

// Vault schema parsing can reorder object keys without changing a setting.
const canonical = (x: unknown) =>
  JSON.stringify(x, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const show = (x: unknown) =>
  typeof x === "string" ? x : (JSON.stringify(x) ?? "missing");
function requireItem<T extends { id: string }>(xs: T[], id: string) {
  const found = xs.find((x) => x.id === id);
  if (!found)
    throw Error(
      "Missing target. Select its creation too, or request a fresh review.",
    );
  return found;
}
export type Suggestion = {
  label: string;
  before: string;
  current: string;
  after: string;
  conflict: boolean;
  apply: (x: Project) => void;
};

// Only the owner's stored snapshot supplies the baseline and identity map.
// No returned project, permission approval or ID is adopted wholesale.
export function suggestions(owner: Project, input: Project) {
  const sent = owner.sent?.find((x) => x.id === input.review?.id);
  if (!sent || owner.review || input.review?.kind !== "return")
    throw Error("This review does not match a plan sent from this project.");
  const old = sent.original,
    reply = reviewFile(input, "return"),
    ids = new Map(sent.ids);
  if (
    reply.draft.id !== old.draft.id ||
    ids.get(old.draft.id) !== owner.draft.id
  )
    throw Error("Different server.");
  const result: Suggestion[] = [];
  function add(
    label: string,
    a: unknown,
    b: unknown,
    c: unknown,
    apply: Suggestion["apply"],
    extra = false,
  ) {
    if (equal(a, c) || equal(b, c)) return;
    result.push({
      label,
      before: show(a),
      current: show(b),
      after: show(c),
      conflict: extra || !equal(a, b),
      apply,
    });
  }
  const s = owner.draft,
    existing = [...s.roles, ...s.rooms, ...(owner.presets ?? [])].map(
      (x) => x.id,
    );
  const fresh = new Set<string>();
  for (const x of [
    ...reply.draft.roles,
    ...reply.draft.rooms,
    ...(reply.presets ?? []),
  ]) {
    if (!ids.has(x.id)) {
      if (!/^[0-9a-f-]{36}$/.test(x.id) || existing.includes(x.id))
        throw Error("Unexpected new reference.");
      ids.set(x.id, x.id);
      fresh.add(x.id);
    }
  }
  const real = (id: string) => {
    const value = ids.get(id);
    if (!value) throw Error("Unknown review reference.");
    return value;
  };
  const remap = (rows: Rule[]) => rows.map((x) => ({ ...x, id: real(x.id) }));
  const room = (x: Project, id: string) => requireItem(x.draft.rooms, id);
  for (const r of reply.draft.roles) {
    const id = real(r.id),
      a = old.draft.roles.find((v) => v.id === r.id),
      b = s.roles.find((v) => v.id === id);
    if (!a) {
      if (!fresh.has(id) || r.managed || BigInt(r.permissions) & ~known)
        throw Error("Invalid new role.");
      add(
        "Add role " + r.name,
        null,
        null,
        [r.purpose, list(BigInt(r.permissions))],
        (x) => x.draft.roles.push({ ...r, id, managed: false, position: 1 }),
      );
      continue;
    }
    const title = b?.name ?? r.name;
    add(
      title + " · purposes",
      a.purpose,
      b?.purpose,
      r.purpose,
      (x) => (requireItem(x.draft.roles, id).purpose = r.purpose),
    );
    if ((BigInt(a.permissions) ^ BigInt(r.permissions)) & ~known)
      throw Error("Unfamiliar role permission.");
    for (const [n, label] of flags) {
      const enabled = (v: string) => !!(BigInt(v) & bit(n));
      add(
        title + " · " + label,
        enabled(a.permissions),
        b && enabled(b.permissions),
        enabled(r.permissions),
        (x) => {
          const dest = requireItem(x.draft.roles, id);
          if (dest.managed) throw Error("Managed roles cannot be edited.");
          dest.permissions = String(
            (BigInt(dest.permissions) & ~bit(n)) |
              (BigInt(r.permissions) & bit(n)),
          );
        },
      );
    }
  }
  for (const c of reply.draft.rooms.filter((x) => x.type === 4)) {
    const id = real(c.id),
      a = old.draft.rooms.find((v) => v.id === c.id),
      b = s.rooms.find((v) => v.id === id);
    if (!a) {
      if (!fresh.has(id) || c.parent_id || c.policy !== "ordinary")
        throw Error("Check the proposed category.");
      const rows = remap(c.permission_overwrites);
      add("Add category " + c.name, null, null, rows, (x) =>
        x.draft.rooms.push({ ...c, id, permission_overwrites: rows }),
      );
      continue;
    }
    if (a.type !== 4) throw Error("A room cannot become a category.");
    const title = b?.name ?? c.name;
    add(title + " · exception", a.policy, b?.policy, c.policy, (x) => {
      if (c.policy === "entry" && !x.draft.onboarding)
        throw Error("Onboarding is off.");
      room(x, id).policy = c.policy;
    });
    for (const alias of new Set(
      [...a.permission_overwrites, ...c.permission_overwrites].map((y) => y.id),
    )) {
      const role = real(alias);
      for (const [n, label, channel] of flags) {
        if (!channel) continue;
        const next = choice(c.permission_overwrites, alias, n),
          start = choice(a.permission_overwrites, alias, n);
        if (next === start) continue;
        add(
          title +
            " · " +
            (s.roles.find((r) => r.id === role)?.name ?? alias) +
            " · " +
            label,
          start,
          b && choice(b.permission_overwrites, role, n),
          next,
          (x) => {
            requireItem(x.draft.roles, role);
            const target = room(x, id),
              temp = structuredClone(target);
            changeRule(temp, role, bit(n), next);
            setCategory(x.draft, target, temp.permission_overwrites);
          },
          b?.policy !== a.policy,
        );
      }
    }
  }
  for (const c of reply.draft.rooms.filter((x) => x.type !== 4)) {
    const id = real(c.id),
      a = old.draft.rooms.find((v) => v.id === c.id),
      b = s.rooms.find((v) => v.id === id);
    if (!c.parent_id) {
      if (!a || a.parent_id) throw Error("A room needs a category.");
      continue;
    }
    const dest = real(c.parent_id),
      target = s.rooms.find((x) => x.id === dest);
    const previous = old.draft.rooms.find((x) => x.id === c.parent_id);
    const plain = (x: Room) =>
      rules({
        ...x,
        permission_overwrites: x.permission_overwrites.filter((r) => !r.type),
      });
    const original = (x: Room) =>
      rules({ ...x, permission_overwrites: remap(x.permission_overwrites) });
    if (a && a.parent_id === c.parent_id) {
      // A category edit already updates its synced children.
      if (!previous || rules(a) === rules(previous) || rules(c) === rules(a))
        continue;
    }
    const describe = (x: Room | undefined) =>
      x
        ? (s.rooms.find((y) => y.id === x.parent_id)?.name ?? "Loose") +
          " (" +
          (x.parent_id ?? "none") +
          ") · " +
          plain(x)
        : "New room";
    const before = a
      ? {
          ...a,
          parent_id: a.parent_id && real(a.parent_id),
          permission_overwrites: remap(a.permission_overwrites),
        }
      : undefined;
    if (!a && (!fresh.has(id) || c.type !== 0))
      throw Error("Unexpected room type.");
    add(
      (a ? "Move or sync " : "Add room ") + (b?.name ?? c.name),
      describe(before),
      describe(b),
      target
        ? describe({
            ...c,
            parent_id: dest,
            permission_overwrites: target.permission_overwrites,
          })
        : "New category " + dest,
      (x) => {
        const child = a ? room(x, id) : { ...c, id, parent_id: null };
        if (child.type === 4 || child.permission_overwrites.some((r) => r.type))
          throw Error("Review personal exceptions separately.");
        sync(x.draft, child, room(x, dest));
        if (!a) x.draft.rooms.push(child);
      },
      (!!previous && (!target || original(previous) !== plain(target))) ||
        !!b?.permission_overwrites.some((r) => r.type),
    );
  }
  if (reply.comments !== old.comments)
    add(
      "Reviewer comments",
      old.comments,
      owner.comments,
      reply.comments,
      (x) => {
        x.comments = [x.comments, reply.comments].filter(Boolean).join("\n");
      },
    );
  for (const field of [
    "membership",
    "migration",
    "fallback",
    "profile",
  ] as const) {
    const prior = old[field],
      now = owner[field];
    add(field, prior, now, reply[field], (x) => (x[field] = reply[field]));
  }
  reply.messages.forEach((text, i) => {
    if (i < old.messages.length)
      add(
        "Message " + (i + 1),
        old.messages[i],
        owner.messages[i],
        text,
        (x) => (x.messages[i] = text),
      );
  });
  const template = (t: NonNullable<Project["presets"]>[number]) => ({
    id: real(t.id),
    name: t.name,
    rules: remap(t.rules),
  });
  for (const t of reply.presets ?? []) {
    const id = real(t.id),
      a = old.presets?.find((y) => y.id === t.id),
      b = owner.presets?.find((y) => y.id === id);
    if (!a && !fresh.has(id)) throw Error("Invalid template.");
    const next = template(t);
    if (b) next.name = b.name;
    add(
      "Template · " + next.name,
      a ? template(a).rules : null,
      b?.rules ?? null,
      next.rules,
      (x) => {
        x.presets = [...(x.presets ?? []).filter((y) => y.id !== id), next];
      },
    );
  }
  for (const v of reply.policies ?? []) {
    const id = real(v.id),
      a = old.policies?.find((y) => y.id === v.id),
      b = owner.policies?.find((y) => y.id === id);
    if (equal(a, v)) continue;
    const current = s.rooms.find((y) => y.id === id);
    // A reviewer can suggest a policy, never approve it or replace the owner's baseline.
    const policy = (item: typeof v) => ({
      ...item,
      id,
      name: b && item.name === a?.name ? b.name : item.name,
      rules: remap(item.rules),
      roles: item.roles.map((r) => ({ ...r, id: real(r.id) })),
      template: item.template && real(item.template),
      inherited: item.inherited && remap(item.inherited),
    });
    const next = policy(v);
    const describe = (item: typeof v | undefined) =>
      item
        ? [
            item.name,
            item.template,
            item.rules.filter((r) => !r.type),
            item.roles,
          ]
        : null;
    add(
      "Policy suggestion · " + (current?.name ?? v.name),
      describe(a && policy(a)),
      describe(b),
      describe(next),
      (x) => {
        room(x, id);
        if (next.template) requireItem(x.presets ?? [], next.template);
        x.proposedPolicies = [
          ...(x.proposedPolicies ?? []).filter((y) => y.id !== id),
          next,
        ];
      },
    );
  }
  return result;
}
export function stage(
  owner: Project,
  rows: Suggestion[],
  selected: number[],
  override = false,
) {
  if (owner.mode === "Check Only" || owner.review)
    throw Error("Open the original editable project.");
  const copy = structuredClone(owner);
  rows.forEach((row, i) => {
    if (!selected.includes(i)) return;
    if (row.conflict && !override)
      throw Error("Resolve conflicting suggestions first.");
    row.apply(copy);
  });
  for (const c of copy.draft.rooms) {
    if (
      c.permission_overwrites.some(
        (r) =>
          !r.type &&
          !copy.draft.roles.some((y) => y.id === r.id) &&
          !owner.draft.rooms
            .find((y) => y.id === c.id)
            ?.permission_overwrites.some((x) => x.id === r.id),
      )
    )
      throw Error("Include the proposed role first.");
  }
  return project.parse(copy);
}
export function preview(owner: Project, next: Project) {
  const lines = compare(owner.draft, next.draft);
  for (const c of next.draft.rooms) {
    const old = owner.draft.rooms.find((x) => x.id === c.id);
    if (old && rules(old) !== rules(c))
      for (const line of effects(owner.draft, next.draft, old, c))
        lines.push(c.name + " · " + line);
  }
  return [...new Set(lines)];
}
export function finish(
  owner: Project,
  input: Project,
  selected: number[],
  override = false,
) {
  const rows = suggestions(owner, input);
  const x = stage(owner, rows, selected, override);
  log(
    x,
    "Offline review · " +
      rows
        .map(
          (row, i) =>
            (selected.includes(i) ? "Accepted " : "Rejected ") + row.label,
        )
        .join(" · "),
  );
  return x;
}
