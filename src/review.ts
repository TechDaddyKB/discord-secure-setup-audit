import { project, type Project, type Server, rules, follows } from "./model";
export const profiles = [
  "External Consultant",
  "Trusted Staff",
  "Anonymous Review",
];
export function share(
  p: Project,
  names: boolean,
  roomNames: boolean,
  counts: boolean,
) {
  const ids = new Map<string, string>();
  function map(id: string) {
    if (!ids.has(id)) ids.set(id, "ref" + ids.size);
    return ids.get(id)!;
  }
  function redact(s: Server): Server {
    const value: Server = {
      id: map(s.id),
      name: roomNames ? s.name : "Review server",
      security: [],
      onboarding: s.onboarding,
      advanced: s.advanced,
      defaults: s.defaults.map(map),
      coverage:
        counts && s.members
          ? s.members.length + " members sampled"
          : "Sanitized review · no member details",
      roles: s.roles.map((r, i) => ({
        ...r,
        id: map(r.id),
        purpose: [],
        sources: undefined,
        name: r.id === s.id ? "@everyone" : names ? r.name : "Role " + i,
      })),
      rooms: s.rooms.map((c, i) => ({
        ...c,
        id: map(c.id),
        parent_id: c.parent_id ? map(c.parent_id) : null,
        name: (c.type === 4 ? names : roomNames)
          ? c.name
          : (c.type === 4 ? "Category " : "Room ") + i,
        permission_overwrites: c.permission_overwrites.map((x) => ({
          ...x,
          id: map(x.id),
        })),
      })),
    };
    return value;
  }
  return project.parse({
    version: 1,
    base: redact(p.base),
    draft: redact(p.draft),
    mode: "Review",
    notes: "",
    comments: "",
    messages: [],
    profile: "Balanced",
    membership: "Review",
    migration: "Review",
    fallback: "Review",
  });
}
export function assess(base: Server, draft: Server, live: Server) {
  if (base.id !== draft.id || base.id !== live.id) throw Error("Wrong server");
  const roleState = (s: Server) =>
    JSON.stringify(
      s.roles.map((r) => [r.id, r.position, r.permissions, r.managed]).sort(),
    );
  const changed = roleState(base) !== roleState(live);
  const state = (c: Server["rooms"][number] | undefined) =>
    c && JSON.stringify([c.type, c.name, c.parent_id, rules(c)]);
  return draft.rooms.flatMap((c) => {
    const before = base.rooms.find((x) => x.id === c.id),
      now = live.rooms.find((x) => x.id === c.id);
    if (before && state(before) === state(c)) return [];
    const target = follows(draft, c);
    const dependencies = [c.parent_id, before?.parent_id].filter(Boolean);
    const conflict =
      changed ||
      state(before) !== state(now) ||
      dependencies.some(
        (id) =>
          state(base.rooms.find((r) => r.id === id)) !==
          state(live.rooms.find((r) => r.id === id)),
      );
    const blocked =
      (c.type !== 4 &&
        (!target ||
          target.policy !== "ordinary" ||
          rules(c) !== rules(target))) ||
      c.policy !== "ordinary" ||
      before?.permission_overwrites.some((x) => x.type === 1);
    return [
      {
        id: c.id,
        name: c.name,
        result: conflict
          ? "Conflict · refresh affected rooms"
          : blocked
            ? "Manual review · separate rules"
            : "Draft · review with owner",
      },
    ];
  });
}
