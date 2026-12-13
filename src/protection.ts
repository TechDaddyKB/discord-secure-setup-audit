import {
  access,
  follows,
  rules,
  view,
  onboardingStatus,
  type Server,
  type Project,
} from "./model";
import { gaps, resolve } from "./permissions";
import { mask } from "./catalog";
import {
  preferences,
  moderationRule,
  type AutoRule,
  type Fix,
  type Prefs,
  type Tuning,
} from "./protection-schema";

export const levels = ["None", "Low", "Medium", "High", "Highest"];
export const filters = ["Off", "People without roles", "Everyone"];
export const triggers: Record<number, string> = {
  1: "Custom keywords",
  3: "Spam",
  4: "Discord word lists",
  5: "Mention spam",
  6: "Member profiles",
};
export const roleName = (s: Server, id: string) =>
  s.roles.find((r) => r.id === id)?.name ?? "unknown role " + id;
export const roomName = (s: Server, id: string) =>
  s.rooms.find((c) => c.id === id)?.name ?? "unknown room " + id;
export const defaultPrefs = (p: Project) => p.defense ?? preferences.parse({});
export function candidates(s: Server) {
  const rules = s.native?.rules;
  if (!rules) return [];
  return [
    ...rules,
    ...[3, 5, 1]
      .filter((type) => !rules.some((r) => r.trigger_type === type))
      .map((type) =>
        moderationRule.parse({
          id: "new-" + type,
          name: "Safety · " + triggers[type],
          event_type: 1,
          trigger_type: type,
          enabled: false,
          actions: [],
          exempt_roles: [],
          exempt_channels: [],
        }),
      ),
  ];
}
export function suggestion(s: Server, r: AutoRule, profile: string): Tuning {
  const kind = r.trigger_type;
  const alert = r.actions.find((x) => x.type === 2);
  return {
    id: r.id,
    enabled: r.enabled || !r.actions.some((a) => a.type === 3),
    block:
      profile === "Strict" || (profile === "Balanced" && [3, 5].includes(kind)),
    alert: !!alert || kind !== 3 || profile === "Relaxed",
    channel:
      alert?.metadata.channel_id ??
      s.rooms.find((c) => c.name === "safety-alerts" && c.type === 0)?.id ??
      "",
    seconds:
      r.actions.find((x) => x.type === 3)?.metadata.duration_seconds ?? 0,
    limit: profile === "Strict" ? 3 : profile === "Relaxed" ? 10 : 5,
    raid:
      profile !== "Relaxed" ||
      !!r.trigger_metadata.mention_raid_protection_enabled,
    words: r.trigger_metadata.keyword_filter ?? [],
  };
}
export function staffRole(s: Server, id: string) {
  const r = s.roles.find((r) => r.id === id);
  return (
    !!r &&
    id !== s.id &&
    !!(BigInt(r.permissions) & mask(1, 2, 3, 4, 5, 13, 28, 34, 40))
  );
}
export function readers(s: Server, id: string, staff: string[]) {
  const c = s.rooms.find((c) => c.id === id);
  if (!c || c.type !== 0)
    return { safe: false, text: "Choose a private staff text room." };
  const roles = s.roles.filter((r) => !!(access(s, c, [r.id]) & view));
  const people = (s.members ?? []).flatMap((m, i) =>
    !m.owner &&
    resolve(
      s,
      c,
      m.roles,
      { ...m, pending: false, timedOut: false },
      undefined,
      false,
    ).value & view
      ? [{ m, i }]
      : [],
  );
  const allowed = (id: string) => staffRole(s, id) && staff.includes(id);
  const parent = follows(s, c);
  const safe =
    !!parent &&
    rules(parent) === rules(c) &&
    !gaps(s, parent).length &&
    !!s.members?.some((m) => m.owner) &&
    !gaps(s, c).length &&
    !c.permission_overwrites.some((x) => x.type) &&
    roles.every((r) => allowed(r.id)) &&
    people.every(({ m }) => m.roles.some(allowed));
  return {
    safe,
    text:
      "#" +
      c.name +
      " · can read message content: owner, temporary Administrator bot" +
      (roles.length ? ", roles " + roles.map((r) => r.name).join(", ") : "") +
      (people.length
        ? ", " +
          people
            .map(({ m, i }) => (m.bot ? "Bot " : "Member ") + (i + 1))
            .join(", ")
        : "") +
      (safe
        ? ". Staff list checked."
        : ". Stop. Require a deep scan, synced staff-only room, confirmed readers and no personal exceptions."),
  };
}
export function describe(s: Server, r: AutoRule) {
  const m = r.trigger_metadata;
  return [
    r.enabled ? "On" : "Off",
    m.mention_total_limit !== undefined
      ? "over " +
        m.mention_total_limit +
        " unique mentions, mention raid detection " +
        (m.mention_raid_protection_enabled ? "on" : "off")
      : "",
    m.keyword_filter?.length ? "keywords " + m.keyword_filter.join(", ") : "",
    m.presets?.length ? "word lists " + m.presets.join(", ") : "",
    m.regex_patterns?.length ? "patterns " + m.regex_patterns.join(" · ") : "",
    m.allow_list?.length ? "allowed phrases " + m.allow_list.join(", ") : "",
    ...r.actions.map((x) =>
      x.type === 1
        ? "block" +
          (x.metadata.custom_message
            ? " (“" + x.metadata.custom_message + "”)"
            : "")
        : x.type === 2
          ? "alert #" + roomName(s, x.metadata.channel_id ?? "")
          : x.type === 3
            ? "timeout " + x.metadata.duration_seconds + " seconds"
            : "unrecognized action",
    ),
    "exempt roles " +
      (r.exempt_roles.map((x) => roleName(s, x)).join(", ") || "none"),
    "exempt rooms " +
      (r.exempt_channels.map((x) => "#" + roomName(s, x)).join(", ") || "none"),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function proposal(s: Server, p: Prefs, r: AutoRule, t: Tuning) {
  if (
    r.unsupported ||
    ![1, 3, 4, 5].includes(r.trigger_type) ||
    r.event_type !== 1
  )
    throw Error("Review this rule in Discord.");
  const next = structuredClone(r);
  next.enabled = t.enabled;
  if (r.trigger_type === 5)
    Object.assign(next.trigger_metadata, {
      mention_total_limit: t.limit,
      mention_raid_protection_enabled: t.raid,
    });
  if (r.trigger_type === 1) {
    const words = t.words.filter((x) => x.trim());
    if (!words.length && !r.trigger_metadata.regex_patterns?.length)
      throw Error("Choose a phrase to check first.");
    if (words.length || r.trigger_metadata.keyword_filter)
      next.trigger_metadata.keyword_filter = words;
  }
  next.actions = [];
  if (t.block)
    next.actions.push(
      r.actions.find((x) => x.type === 1) ?? { type: 1, metadata: {} },
    );
  if (t.alert) {
    const audience = readers(s, t.channel, p.staff);
    if (!audience.safe) throw Error(audience.text);
    next.actions.push({ type: 2, metadata: { channel_id: t.channel } });
  }
  if (t.seconds) {
    if (![1, 5].includes(r.trigger_type))
      throw Error("Only keyword or mention rules support a timeout.");
    next.actions.push({ type: 3, metadata: { duration_seconds: t.seconds } });
  }
  if (!next.actions.length) throw Error("Choose at least one action.");
  return moderationRule.parse(next);
}
export const timeout = (x?: Fix) =>
  x?.kind === "rule" &&
  x.after.enabled &&
  x.after.actions.some((a) => a.type === 3);
export function label(s: Server, f: Fix) {
  if (f.kind === "rule")
    return (
      f.after.name +
      " · " +
      (f.before ? describe(s, f.before) : "Missing") +
      " → " +
      describe(s, f.after)
    );
  if (f.kind === "access") {
    const show = (v: typeof f.before) =>
      "invites " +
      (v.features.includes("INVITES_DISABLED") ? "paused" : "open") +
      " · raid alerts " +
      (v.features.includes("RAID_ALERTS_DISABLED")
        ? "off"
        : v.room
          ? "#" + roomName(s, v.room)
          : "no destination");
    return show(f.before) + " → " + show(f.after);
  }
  if (f.kind === "onboarding")
    return (
      "Community Onboarding · " +
      (f.after ? "enable" : "disable") +
      " with defaults " +
      s.defaults.map((id) => "#" + roomName(s, id)).join(", ") +
      ". Answer roles · " +
      (s.native?.answerRoles?.map((id) => roleName(s, id)).join(", ") ||
        "none") +
      ". Answer rooms · " +
      (s.native?.answerRooms?.map((id) => "#" + roomName(s, id)).join(", ") ||
        "none")
    );
  const names = f.kind === "verification" ? levels : filters;
  return (
    (f.kind === "verification" ? "Verification" : "Media filter") +
    " · " +
    names[f.before] +
    " → " +
    names[f.after]
  );
}
export function fixes(s: Server, p: Prefs, profile: string) {
  const n = s.native;
  if (!n || !["Balanced", "Relaxed", "Strict"].includes(profile))
    throw Error("Check Discord again and select a profile.");
  const result: Fix[] = [];
  if (p.selected.includes("pause") || p.selected.includes("raid")) {
    if (!n.features)
      throw Error("Check current invite and raid settings first.");
    const before = { features: n.features, room: n.raidAlerts };
    const features = new Set(n.features);
    if (p.selected.includes("pause")) {
      if (features.has("INVITES_DISABLED")) features.delete("INVITES_DISABLED");
      else features.add("INVITES_DISABLED");
    }
    const after = { ...before };
    if (p.selected.includes("raid")) {
      if (!n.community || n.raidAlerts === undefined || !p.destination)
        throw Error(
          "Choose a private safety alerts room on a Community server.",
        );
      const audience = readers(s, p.destination, p.staff);
      if (!audience.safe) throw Error(audience.text);
      features.delete("RAID_ALERTS_DISABLED");
      after.room = p.destination;
    }
    after.features = [...features].sort();
    if (JSON.stringify(before) !== JSON.stringify(after))
      result.push({ kind: "access", before, after });
  }
  for (const id of new Set(p.selected)) {
    if (id === "pause" || id === "raid") continue;
    if (id === "media" || id === "verification") {
      const before = n[id],
        after = p[id] ?? Math.max(before ?? 2, 2);
      if (before === undefined || after > (id === "media" ? 2 : 4))
        throw Error("Unknown current setting.");
      if (before !== after) result.push({ kind: id, before, after });
    } else if (id === "onboarding") {
      if (
        !n.community ||
        !n.onboardingKnown ||
        s.onboarding ||
        !onboardingStatus({ ...s, onboarding: true }).ready
      )
        throw Error(
          "Check the existing onboarding defaults and questions in Discord first.",
        );
      const rooms = new Set([...s.defaults, ...(n.answerRooms ?? [])]);
      if (
        !n.answerRoles ||
        !n.answerRooms ||
        n.answerRoles.some((id) => {
          const role = s.roles.find((r) => r.id === id);
          return (
            !role ||
            role.managed ||
            staffRole(s, id) ||
            s.rooms.some(
              (c) =>
                !!(access(s, c, [id]) & mask(4, 13, 28, 29, 34)) ||
                (!(access(s, c, []) & view) && !!(access(s, c, [id]) & view)),
            )
          );
        }) ||
        [...rooms].some(
          (id) =>
            !s.rooms.some(
              (c) =>
                c.id === id && access(s, c, []) & view && !gaps(s, c).length,
            ),
        )
      )
        throw Error(
          "Review private rooms and powerful answer roles in Discord before enabling onboarding.",
        );
      result.push({ kind: "onboarding", before: false, after: true });
    } else {
      const r = candidates(s).find((r) => r.id === id);
      if (!r) throw Error("The rule list changed. Check again.");
      const before = n.rules!.find((r) => r.id === id);
      const t = p.tuning.find((x) => x.id === id) ?? suggestion(s, r, profile);
      const after = proposal(s, p, r, t);
      if (JSON.stringify(before) !== JSON.stringify(after))
        result.push({ kind: "rule", before: structuredClone(before), after });
    }
  }
  return result;
}
export function tryExample(t: Tuning, kind: number, input: string) {
  if (kind === 5)
    return (
      new Set(input.toLowerCase().match(/@[a-z0-9_-]+/g) ?? []).size > t.limit
    );
  if (kind === 1)
    return t.words.some(
      (w) =>
        w.trim() &&
        !w.includes("*") &&
        input.toLowerCase().includes(w.trim().toLowerCase()),
    );
  return undefined;
}

// Keep the tutorial entirely local. These example identities are never saved
// as scanned Discord data or sent to the execution service.
export function practiceView(source: Server): Server {
  const s = structuredClone(source);
  const mod = s.roles.find((r) => r.id === "Moderator");
  if (mod) mod.permissions = String(BigInt(mod.permissions) | mask(13));
  s.members = [
    { ref: "owner", owner: true, roles: [], bot: false },
    { ref: "member", roles: ["Member"], bot: false },
    { ref: "staff", roles: ["Moderator"], bot: false },
  ];
  s.native = {
    features: [],
    community: false,
    onboardingKnown: true,
    mfa: false,
    screening: false,
    verification: 1,
    media: 0,
    invites: { total: 1, lasting: 1, rooms: [] },
    hooks: [],
    rules: [
      moderationRule.parse({
        id: "practice",
        name: "Club reminders",
        event_type: 1,
        trigger_type: 5,
        enabled: false,
        trigger_metadata: {
          mention_total_limit: 9,
          mention_raid_protection_enabled: false,
        },
        actions: [
          {
            type: 1,
            metadata: { custom_message: "Please split that announcement" },
          },
        ],
        exempt_roles: ["Moderator"],
        exempt_channels: s.rooms
          .filter((c) => c.name === "announcements")
          .map((c) => c.id),
      }),
    ],
  };
  return s;
}

export function observe(p: Project, server: Server) {
  if (server.id !== p.base.id) throw Error("Check the selected server.");
  // A newly paused server must never turn a pending pause into a resume.
  if (
    p.defense &&
    JSON.stringify(p.base.native) !== JSON.stringify(server.native)
  ) {
    p.defense.selected = [];
    p.defense.tuning = [];
    p.defense.confirmed = [];
  }
  // Rechecks have their own checkpoint. Keep the original scan internally consistent.
  if (p.mode === "Check Only") return;
  for (const side of [p.base, p.draft]) {
    side.native = structuredClone(server.native);
    side.security = [...server.security];
  }
}
