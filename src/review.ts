import { type Project, type Server, rules, follows } from "./model";
import { prepare, privacy } from "./transfer";
import bundle from "../docs/security-library.json";
export { profiles } from "./transfer";
export function share(
  p: Project,
  names: boolean,
  roomNames: boolean,
  counts: boolean,
) {
  return prepare(
    p,
    {
      ...privacy(),
      roles: names,
      categories: names,
      server: roomNames,
      rooms: roomNames,
      counts,
    },
    bundle.payload,
  ).packet;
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
