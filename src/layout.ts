import {
  access,
  changeRule,
  follows,
  history,
  rules,
  send,
  strategies,
  sync,
  view,
  type Project,
  type Room,
  type Server,
} from "./model";
import { bit, mask, known } from "./catalog";
import { gaps, resolve } from "./permissions";
import { children, effects } from "./policy";
import { generate, templates } from "./templates";

export type Layout = NonNullable<Project["layout"]>;
export const categories = (s: Server) => s.rooms.filter((x) => x.type === 4);
export const rooms = (s: Server) => s.rooms.filter((x) => x.type !== 4);
export const get = (s: Server, id: string) => s.rooms.find((x) => x.id === id);
export const inside = (s: Server, c: Room) =>
  s.rooms.filter((x) => x.parent_id === c.id);
export const ordinary = (c: Room) => c.policy === "ordinary";
export const posting = mask(11, 35, 36, 38);
const news = (c: Room) =>
  /^(news|announcements?|updates|bulletin|server-news)$/i.test(c.name);
const group = (c: Room) =>
  /intro|^rules$|welcome|start-here/i.test(c.name)
    ? "Welcome"
    : /ticket|support|help/i.test(c.name)
      ? "Support"
      : /event|schedule|meetup/i.test(c.name)
        ? "Events"
        : /staff|mod-log|admin/i.test(c.name)
          ? "Staff"
          : /game|looking-for|raid-/i.test(c.name)
            ? "Games"
            : "Community";
export const mismatch = (s: Server, c: Room) => {
  const parent = follows(s, c);
  return !parent || (ordinary(parent) && rules(c) !== rules(parent));
};
export function recommend(s: Server) {
  const all = rooms(s),
    loose = all.filter((c) => !follows(s, c)).length,
    different = all.filter((c) => mismatch(s, c)).length;
  const exceptions = categories(s).filter((c) => !ordinary(c)).length;
  const scattered = all.filter(
    (c) => group(c) !== "Community" && follows(s, c)?.name !== group(c),
  ).length;
  const strategy =
    all.length >= 6 && loose * 2 >= all.length
      ? strategies[2]
      : exceptions && different <= 1
        ? strategies[3]
        : scattered > 1 || loose > 1
          ? strategies[1]
          : strategies[0];
  const why = [
    "Keep familiar names and fix only the gaps.",
    "Related rooms are scattered. Review groups before moving them.",
    "Many rooms have no home. Try a new layout while keeping existing links.",
    "Keep special areas isolated and select a small group first.",
  ][strategies.indexOf(strategy)];
  return {
    strategy,
    reason:
      all.length +
      " rooms · " +
      loose +
      " without a category · " +
      (different - loose) +
      " with separate rules · " +
      exceptions +
      " special categories. " +
      why,
  };
}
export function preferences(p: Project): Layout {
  return (
    p.layout ?? {
      strategy: recommend(p.base).strategy,
      selected: [],
      done: [],
      skipped: [],
      template: "General Community",
      audience:
        p.draft.roles.find((x) => x.name === "Member")?.id ?? p.draft.id,
      voice: false,
    }
  );
}
export function configure(p: Project, patch: Partial<Layout>) {
  const old = preferences(p);
  p.layout = { ...old, ...patch };
  if (
    (patch.strategy && patch.strategy !== old.strategy) ||
    patch.template ||
    patch.audience ||
    patch.voice !== undefined
  ) {
    p.layout.done = [];
    p.layout.skipped = [];
  }
}
export function decide(
  p: Project,
  key: string,
  state: "skip" | "done" | "revisit",
) {
  const l = preferences(p);
  const skipped = l.skipped.filter((x) => x !== key),
    done = l.done.filter((x) => x !== key);
  if (state === "skip") skipped.push(key);
  if (state === "done") done.push(key);
  configure(p, { done, skipped });
}
export function available(s: Server, cat: Room, child?: Room) {
  return (
    cat.type === 4 &&
    ordinary(cat) &&
    !cat.permission_overwrites.some((r) => r.type) &&
    !gaps(s, cat).length &&
    (child?.parent_id === cat.id || inside(s, cat).length < 50)
  );
}
export function readOnly(c: Room) {
  const copy = structuredClone(c);
  for (const row of c.permission_overwrites)
    if (BigInt(row.allow) & posting) {
      if (row.type) throw Error("Check the personal posting exception first.");
      changeRule(copy, row.id, posting & BigInt(row.allow), "Inherit");
    }
  return copy;
}
export function desired(
  s: Server,
  c: Room,
  kind: "keep" | "news" | "verified",
  audience?: string,
) {
  const copy = kind === "news" ? readOnly(c) : structuredClone(c);
  if (kind === "news") changeRule(copy, s.id, posting, "Deny");
  if (kind === "verified") {
    if (!audience || !s.roles.some((r) => r.id === audience && !r.managed))
      throw Error("Choose a role first.");
    for (const r of s.roles)
      if (r.id !== s.id) changeRule(copy, r.id, view | send, "Inherit");
    changeRule(copy, s.id, view, audience === s.id ? "Allow" : "Deny");
    changeRule(copy, audience, view | send, "Allow");
  }
  return copy;
}
function silent(s: Server, c: Room) {
  return (
    !c.permission_overwrites.some((x) => BigInt(x.allow) & posting) &&
    s.roles.every(
      (r) => BigInt(r.permissions) & 8n || !(access(s, c, [r.id]) & posting),
    )
  );
}
const withoutPost = (c: Room) =>
  rules({
    ...c,
    permission_overwrites: c.permission_overwrites
      .map((x) => ({
        ...x,
        allow: String(BigInt(x.allow) & ~posting),
        deny: String(BigInt(x.deny) & ~posting),
      }))
      .filter((x) => BigInt(x.allow) || BigInt(x.deny)),
  });
export type Plan = {
  room: string;
  target: Room;
  create: boolean;
  reason: string;
  blocked?: string;
};
export function planRoom(
  s: Server,
  c: Room,
  kind: "keep" | "news" | "verified" = "keep",
  name = kind === "news" ? "News" : "Private rooms",
  audience?: string,
  grouping = false,
): Plan {
  const parent = follows(s, c);
  const invalid =
    gaps(s, c)[0] ??
    (parent && !ordinary(parent)
      ? "Keep onboarding and bot rooms with their owner."
      : s.defaults.includes(c.id) && s.onboarding
        ? "Check this onboarding default in Discord first."
        : c.permission_overwrites.some((x) => x.type)
          ? "Check personal rules before moving this room."
          : s.roles.some((r) => BigInt(r.permissions) & ~known)
            ? "Update the app to understand unfamiliar permissions."
            : undefined);
  if (invalid)
    return {
      room: c.id,
      target: c,
      create: false,
      reason: invalid,
      blocked: invalid,
    };
  const wanted = desired(s, c, kind, audience);
  const named = (x: Room) => x.name.toLowerCase() === name.toLowerCase();
  const matches = categories(s).filter(
    (x) =>
      available(s, x, c) &&
      !x.permission_overwrites.some((y) => y.type) &&
      (!grouping || named(x)) &&
      (rules(x) === rules(wanted) ||
        (kind === "news" &&
          withoutPost(x) === withoutPost(wanted) &&
          silent(s, x))),
  );
  const best =
    matches.find(named) ??
    matches.find((x) => x.id === parent?.id) ??
    matches[0];
  const target = best ?? {
    ...wanted,
    id: crypto.randomUUID(),
    name,
    type: 4,
    parent_id: null,
    policy: "ordinary",
  };
  return {
    room: c.id,
    target,
    create: !best,
    reason: best
      ? "Use the existing " +
        target.name +
        " rules. No other room needs to change."
      : "No matching " +
        (grouping ? name + " " : "") +
        "category has space. Create " +
        name +
        " with the proposed audience.",
  };
}
export function movable(s: Server, c: Room) {
  const parent = follows(s, c);
  return (
    c.type !== 4 &&
    (!parent || ordinary(parent)) &&
    !(s.onboarding && s.defaults.includes(c.id)) &&
    !c.permission_overwrites.some((x) => x.type) &&
    !gaps(s, c).length
  );
}
export function place(p: Project, plan: Plan, fresh = false) {
  const s = p.draft,
    c = get(s, plan.room);
  if (p.mode === "Check Only" || plan.blocked || !c || c.type === 4)
    throw Error("This room is on hold.");
  const cat = plan.create
    ? structuredClone(plan.target)
    : get(s, plan.target.id);
  if (
    !cat ||
    !available(s, cat, fresh ? undefined : c) ||
    rules(cat) !== rules(plan.target) ||
    (!fresh && !movable(s, c))
  )
    throw Error("Check the room and destination first.");
  if (plan.create) {
    if (get(s, cat.id)) throw Error("This category already exists.");
    s.rooms.push(cat);
  }
  const dest = fresh
    ? {
        ...c,
        id: crypto.randomUUID(),
        name: c.name.slice(0, 75) + "-new",
        parent_id: null,
      }
    : c;
  sync(s, dest, cat);
  if (fresh) s.rooms.push(dest);
  configure(p, { focus: cat.id });
}
export function impacts(p: Project, c: Room, target: Room) {
  const s = p.draft;
  const source = follows(s, c);
  const lines: string[] = [];
  for (const cat of [source, target])
    if (cat) {
      const policy = p.policies?.find((x) => x.id === cat.id);
      const preset = p.presets?.find((t) => t.id === policy?.template);
      if (preset)
        lines.push(
          cat.name +
            " uses " +
            preset.name +
            ". Future template updates can change synced rooms.",
        );
      if (cat.policy === "bot")
        lines.push("Check the resident bot before changing " + cat.name + ".");
      if (cat.policy === "entry")
        lines.push(
          "This is your onboarding entrance. Keep its questions and chat requirements working.",
        );
    }
  if (s.defaults.includes(c.id))
    lines.push("Onboarding uses this default room. Verify new member access.");
  const bots = s.roles.filter(
    (r) =>
      r.managed &&
      (access(s, c, [r.id]) ^ access(s, target, [r.id])) &
        (view | send | history),
  );
  if (bots.length)
    lines.push(
      "Check bot access for " + bots.map((x) => x.name).join(", ") + ".",
    );
  const related = source ? inside(s, source).filter((x) => x.id !== c.id) : [];
  if (related.length)
    lines.push(
      "Unchanged in " +
        source!.name +
        " · " +
        related.map((x) => "#" + x.name).join(", "),
    );
  lines.push(
    "Shared roles stay unchanged. Administrator bypasses room restrictions.",
  );
  return [...new Set([...lines, ...effects(s, s, c, target)])];
}
export function historyGain(a: Server, b: Server, c: Room, d: Room) {
  const gain = (left: bigint, right: bigint) =>
    !(left & history) && !!(right & history);
  return (
    b.roles.some((r) => gain(access(a, c, [r.id]), access(b, d, [r.id]))) ||
    (b.members ?? []).some((m) =>
      gain(
        resolve(a, c, m.roles, m, undefined, false).value,
        resolve(b, d, m.roles, m, undefined, false).value,
      ),
    )
  );
}
export type Task = {
  key: string;
  title: string;
  why: string;
  plan?: Plan;
  create?: {
    name: string;
    type: number;
    category: string;
    rows: Room["permission_overwrites"];
  };
  role?: string;
  category?: string;
  room?: string;
};
export function tasks(p: Project) {
  const s = p.draft,
    l = preferences(p),
    all: Task[] = [];
  if (
    l.strategy === strategies[2] &&
    !s.roles.some((r) => r.id === l.audience && !r.managed)
  )
    return [
      {
        key: "audience",
        title: "Choose an available audience first",
        why: "The previous role is unavailable. Choose a new one above.",
      },
    ] as Task[];
  const custom = l.strategy === strategies[3];
  const includes = (kind: string, id: string) =>
    !custom || l.selected.includes(kind + ":" + id);
  const mapped = new Set<string>();
  function offer(c: Room, plan: Plan, why: string) {
    mapped.add(c.id);
    all.push({
      key: "room:" + c.id,
      room: c.id,
      title: "Where should #" + c.name + " go?",
      why,
      plan,
    });
  }
  if (l.strategy === strategies[2]) {
    const model = generate(
      s.name,
      [Object.hasOwn(templates, l.template) ? l.template : "General Community"],
      l.audience === s.id ? "Open" : "Verified",
      false,
    ).draft;
    for (const r of [
      ...rooms(model),
      ...(l.voice
        ? [
            {
              ...rooms(model).find((x) => x.name === "general")!,
              name: "Voice lounge",
              type: 2,
            },
          ]
        : []),
    ]) {
      const cat = follows(model, r)!;
      const c = rooms(s).find(
        (x) =>
          x.name.toLowerCase() === r.name.toLowerCase() && x.type === r.type,
      );
      if (c) {
        if (
          follows(s, c)?.name === cat.name &&
          !mismatch(s, c) &&
          cat.name !== "Community"
        )
          continue;
        const plan = planRoom(
          s,
          c,
          cat.name === "Community" ? "verified" : "keep",
          cat.name,
          l.audience,
          true,
        );
        if (plan.target.id !== c.parent_id || mismatch(s, c))
          offer(
            c,
            plan,
            "Keep the existing room, link and messages. Check who gains access.",
          );
        mapped.add(c.id);
      } else {
        const target = structuredClone(cat);
        target.permission_overwrites = [];
        if (cat.name === "Community")
          target.permission_overwrites = desired(
            s,
            target,
            "verified",
            l.audience,
          ).permission_overwrites;
        else if (cat.name === "Staff") {
          changeRule(target, s.id, view, "Deny");
          const staff = s.roles.find(
            (x) => x.name.toLowerCase() === "moderator",
          );
          if (staff) changeRule(target, staff.id, view, "Allow");
        } else changeRule(target, s.id, send, "Deny");
        all.push({
          key: "new:" + r.name,
          title: "Add " + r.name + " to " + cat.name + "?",
          why: "No matching room was found. Create an empty room or map an existing one.",
          create: {
            name: r.name,
            type: r.type,
            category: cat.name,
            rows: target.permission_overwrites,
          },
        });
      }
    }
  }
  for (const c of rooms(s)) {
    if (mapped.has(c.id) || !includes("room", c.id)) continue;
    if (news(c) && !silent(s, c)) {
      offer(
        c,
        planRoom(s, c, "news"),
        "Reserve updates for announcements. Block posting and thread replies for regular members.",
      );
    } else if (mismatch(s, c)) {
      offer(
        c,
        planRoom(
          s,
          c,
          "keep",
          group(c) === "Community" ? "Matching access" : group(c),
        ),
        "This room has separate rules or no category. Keep its audience together.",
      );
    } else if (
      l.strategy === strategies[1] &&
      group(c) !== "Community" &&
      group(c) !== follows(s, c)?.name
    ) {
      offer(
        c,
        planRoom(s, c, "keep", group(c), undefined, true),
        "Group related rooms together without changing the audience.",
      );
    } else if (
      custom ||
      l.strategy === strategies[2] ||
      c.name === "introductions"
    ) {
      all.push({
        key: "room:" + c.id,
        room: c.id,
        title: "Keep #" + c.name + " here?",
        why: "Keep its current location or choose another category.",
      });
    }
  }
  for (const cat of categories(s))
    if (
      includes("room", cat.id) &&
      ordinary(cat) &&
      !gaps(s, cat).length &&
      !p.policies?.some((x) => x.id === cat.id)
    ) {
      all.push({
        key: "category:" + cat.id,
        title: "Who should see " + cat.name + "?",
        why:
          "Review the audience for " +
          children(s, cat).length +
          " synced rooms. Any separate rules stay separate.",
        category: cat.id,
      });
    }
  for (const r of s.roles) {
    if (!includes("role", r.id) || r.managed) continue;
    const similar =
      l.strategy === strategies[1] &&
      s.roles.find(
        (x) =>
          x.position < r.position &&
          !x.managed &&
          x.id !== s.id &&
          x.permissions === r.permissions &&
          s.rooms.every((c) => access(s, c, [x.id]) === access(s, c, [r.id])),
      );
    if (
      custom ||
      similar ||
      BigInt(r.permissions) & (bit(3) | bit(28) | bit(50))
    )
      all.push({
        key: "role:" + r.id,
        title: "Check " + r.name + " permissions",
        why: similar
          ? "Same access as " +
            similar.name +
            ". Check assignment paths, benefits and colors before consolidating. Keep both unless the same people need both."
          : custom
            ? "Review the shared permissions for this role."
            : "This role has powerful permissions. Confirm its purpose and remove unnecessary powers.",
        role: r.id,
      });
  }
  return all;
}
export function templatePlacement(
  s: Server,
  item: NonNullable<Task["create"]>,
) {
  const cat = categories(s).find(
    (c) =>
      c.name === item.category &&
      available(s, c) &&
      rules(c) === rules({ ...c, permission_overwrites: item.rows }),
  );
  return (
    cat ?? {
      id: crypto.randomUUID(),
      parent_id: null,
      type: 4,
      policy: "ordinary" as const,
      name: item.category,
      permission_overwrites: item.rows,
    }
  );
}
export function addTemplateRoom(
  p: Project,
  item: NonNullable<Task["create"]>,
  mapped?: string,
) {
  if (p.mode === "Check Only") throw Error("Check Only");
  const s = p.draft,
    cat = templatePlacement(s, item);
  if (mapped) {
    place(p, {
      room: mapped,
      target: cat,
      create: !get(s, cat.id),
      reason: "Keep this room",
    });
    return;
  }
  if (!get(s, cat.id)) s.rooms.push(cat);
  s.rooms.push({
    ...structuredClone(cat),
    id: crypto.randomUUID(),
    name: item.name,
    type: item.type,
    parent_id: cat.id,
  });
}
