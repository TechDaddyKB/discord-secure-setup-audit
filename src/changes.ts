import {
  follows,
  rules,
  strategies,
  type Project,
  type Room,
  type Server,
} from "./model";
import {
  configure,
  get,
  historyGain,
  impacts,
  inside,
  place,
  preferences,
} from "./layout";
import { effects } from "./policy";
import { list } from "./catalog";
type Item = { id: string; name: string };
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export function changed(before: Project, after: Project) {
  const ids = new Map<string, string>();
  const delta = <T extends Item>(a: T[], b: T[], type: string) => {
    for (const x of b)
      if (
        !same(
          x,
          a.find((y) => y.id === x.id),
        )
      )
        ids.set(type + ":" + x.id, x.name);
    for (const x of a)
      if (!b.some((y) => y.id === x.id)) ids.set(type + ":" + x.id, x.name);
  };
  delta(before.draft.roles, after.draft.roles, "role");
  delta(before.draft.rooms, after.draft.rooms, "room");
  delta(before.policies ?? [], after.policies ?? [], "room");
  delta(before.presets ?? [], after.presets ?? [], "template");
  return ids;
}
export function impact(before: Project, after: Project) {
  const a = before.draft,
    b = after.draft,
    l = preferences(before),
    direct = changed(before, after);
  const areas = new Map(direct),
    details = new Set<string>(),
    exposed: Room[] = [],
    moved: Room[] = [];
  const power = b.roles.filter(
    (x) =>
      (a.roles.find((y) => x.id === y.id)?.permissions ?? "0") !==
      x.permissions,
  );
  const dependency = (c: Room) => areas.set("room:" + c.id, c.name);
  for (const r of power) {
    const old = a.roles.find((x) => x.id === r.id);
    if (!old) continue;
    details.add(
      r.name +
        " · server grants change from " +
        (list(BigInt(old.permissions)) || "none") +
        " to " +
        (list(BigInt(r.permissions)) || "none"),
    );
    for (const c of b.rooms) dependency(c);
    details.add(
      "Server roles are shared. Check every category, other roles and resident bots.",
    );
  }
  for (const t of b.rooms) {
    const c = get(a, t.id);
    if (!c) continue;
    const move =
      c.parent_id !== t.parent_id || (t.type !== 4 && rules(c) !== rules(t));
    if (
      !power.length &&
      !move &&
      rules(c) === rules(t) &&
      c.policy === t.policy
    )
      continue;
    if (move && t.type !== 4) moved.push(c);
    if (historyGain(a, b, c, t) && t.type !== 4) {
      exposed.push(c);
      details.add("#" + t.name + " · new readers could see earlier messages.");
    }
    const lines = effects(a, b, c, t);
    if (lines.length || direct.has("room:" + c.id)) {
      for (const line of lines) details.add(t.name + " · " + line);
      if (
        a.defaults.includes(c.id) ||
        b.defaults.includes(c.id) ||
        c.policy === "entry"
      )
        details.add(
          "Onboarding depends on " + c.name + ". Recheck default chat rooms.",
        );
      if (c.policy === "bot" || t.policy === "bot")
        details.add(
          c.name + " · check the resident bot before changing this area.",
        );
      const link = before.policies?.find((x) => x.id === c.id)?.template;
      if (link)
        details.add(
          c.name + " · linked template. Other categories keep their settings.",
        );
    }
  }
  for (const policy of after.policies ?? [])
    if (policy.template && direct.has("template:" + policy.template)) {
      const cat = get(b, policy.id);
      if (cat) {
        dependency(cat);
        details.add(
          "Linked to " +
            cat.name +
            ". Review inherited changes separately before staging.",
        );
      }
    }
  const outside =
    l.strategy === strategies[3]
      ? [...areas].filter(([key]) => !l.selected.includes(key))
      : [];
  // Keeping a draft after a server edit can also reopen a previously private room.
  if (!same(before.base, after.base)) {
    for (const t of b.rooms) {
      const original = get(after.base, t.id);
      if (t.type === 4 || !original || exposed.some((y) => y.id === t.id))
        continue;
      if (
        historyGain(after.base, b, original, t) &&
        (!same(get(before.base, t.id), original) ||
          !same(before.base.roles, after.base.roles))
      ) {
        exposed.push(t);
        details.add(
          "#" +
            t.name +
            " · Discord now limits access. Keeping the draft could expose older messages.",
        );
      }
    }
  }
  const review = moved.some((c) => {
    const t = get(b, c.id)!;
    return t.parent_id !== c.parent_id || !direct.has("room:" + t.parent_id);
  });
  if (review && moved.length === 1) {
    const c = moved[0],
      dest = follows(b, get(b, c.id)!);
    if (dest) {
      details.add("#" + c.name + " → " + dest.name + " · sync with category");
      for (const line of impacts(before, c, dest))
        if (!details.has(c.name + " · " + line)) details.add(line);
    }
  }
  const one =
    review &&
    same(before.base, after.base) &&
    moved.length === 1 &&
    exposed.length === 1 &&
    exposed[0].id === moved[0].id &&
    !power.length
      ? moved[0]
      : undefined;
  const dest = one && follows(b, get(b, one.id)!);
  const fresh =
    dest &&
    one &&
    [...direct.keys()].every(
      (k) =>
        k === "room:" + one.id || (k === "room:" + dest.id && !get(a, dest.id)),
    ) &&
    dest.policy === "ordinary" &&
    inside(a, dest).length < 50 &&
    [0, 5, 15, 16].includes(one.type)
      ? {
          room: one.id,
          target: dest,
          create: !get(a, dest.id),
          reason: "Empty channel",
        }
      : undefined;
  return { review, outside, details: [...details], exposed, fresh, direct };
}
export function accept(
  before: Project,
  next: Project,
  expand: boolean,
  historyConfirmed: boolean,
) {
  const result = impact(before, next);
  if (
    before.mode === "Check Only" &&
    (!same(before.draft.rooms, next.draft.rooms) ||
      !same(before.draft.roles.map(roleState), next.draft.roles.map(roleState)))
  )
    throw Error("Check Only keeps the layout unchanged.");
  if (result.outside.length && !expand)
    throw Error("Expand the selection before editing these areas.");
  if (result.exposed.length && !historyConfirmed)
    throw Error("Check who gains history first.");
  if (result.outside.length)
    configure(next, {
      selected: [
        ...new Set([
          ...preferences(before).selected,
          ...preferences(next).selected,
          ...result.outside.map(([key]) => key),
        ]),
      ],
    });
  return next;
}
export function freshCopy(before: Project, proposed: Project) {
  const x = structuredClone(before),
    plan = impact(before, proposed).fresh;
  if (!plan) throw Error("Choose one room at a time.");
  place(x, plan, true);
  return x;
}
const roomState = (c: Room | undefined) =>
  c && [c.name, c.type, c.parent_id, rules(c), !!c.incomplete];
const roleState = (r: Server["roles"][number] | undefined) =>
  r && [r.name, r.permissions, r.managed, r.position];
export function driftRows(p: Project, live: Server) {
  if (p.base.id !== live.id) throw Error("Wrong server");
  const rows: {
    key: string;
    name: string;
    summary: string;
    canKeep: boolean;
    canAdopt: boolean;
  }[] = [];
  for (const id of new Set([...p.base.roles, ...live.roles].map((x) => x.id))) {
    const find = (s: Server) => s.roles.find((x) => x.id === id);
    const old = find(p.base),
      now = find(live),
      draft = find(p.draft);
    if (same(roleState(old), roleState(now))) continue;
    const describe = (r: typeof old) =>
      r
        ? r.name +
          " · " +
          (r.managed ? "managed · " : "") +
          "rank " +
          r.position +
          " · " +
          (list(BigInt(r.permissions)) || "no powers")
        : "missing";
    rows.push({
      key: "role:" + id,
      name: (now ?? old)!.name,
      summary:
        "Original " +
        describe(old) +
        " → Discord " +
        describe(now) +
        " → draft " +
        describe(draft),
      canKeep: !!(now && draft && !now.managed),
      canAdopt: !!now,
    });
  }
  for (const id of new Set([...p.base.rooms, ...live.rooms].map((x) => x.id))) {
    const old = get(p.base, id),
      now = get(live, id),
      draft = get(p.draft, id);
    if (same(roomState(old), roomState(now))) continue;
    const describe = (s: Server, c?: Room) =>
      c
        ? c.name +
          " in " +
          (follows(s, c)?.name ?? (c.type === 4 ? "categories" : "no category"))
        : "missing";
    const changes = old && now ? effects(p.base, live, old, now, false) : [];
    const intended =
      now && draft ? effects(live, p.draft, now, draft, false) : [];
    const safe =
      !!now && !now.incomplete && (!draft || now.type === draft.type);
    rows.push({
      key: "room:" + id,
      name: (now ?? old)!.name,
      summary: [
        "Original " +
          describe(p.base, old) +
          " → Discord " +
          describe(live, now) +
          " → draft " +
          describe(p.draft, draft),
        ...changes.map((x) => "Server change · " + x),
        ...intended.map((x) => "Proposed · " + x),
      ].join(" / "),
      canKeep: safe && !!draft,
      canAdopt: safe,
    });
  }
  return rows;
}
export function reconcile(
  p: Project,
  live: Server,
  key: string,
  adopt: boolean,
) {
  const row = driftRows(p, live).find((x) => x.key === key);
  if (p.mode === "Check Only" || !row || !(adopt ? row.canAdopt : row.canKeep))
    throw Error("Review missing data before continuing.");
  const [kind, id] = key.split(":");
  for (const s of adopt ? [p.base, p.draft] : [p.base]) {
    if (kind === "role") {
      const now = structuredClone(live.roles.find((r) => r.id === id)!),
        old = s.roles.find((r) => r.id === id);
      if (old)
        Object.assign(old, now, { purpose: old.purpose, sources: old.sources });
      else s.roles.push(now);
    } else {
      const now = structuredClone(get(live, id)!),
        old = get(s, id);
      if (old) {
        delete old.incomplete;
        Object.assign(old, now, { policy: old.policy });
      } else s.rooms.push(now);
    }
  }
}
