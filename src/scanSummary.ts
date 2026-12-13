import {
  admin,
  view,
  history,
  send,
  external,
  follows,
  rules,
  type Server,
  type Room,
} from "./model";
import { bit, known, mask } from "./catalog";
import { resolve, gaps, supportedRoom, type Member } from "./permissions";

// Describe the observed baseline, never the owner's proposed edits.
export function baseline(s: Server) {
  const label = (c: Room) => c.name;
  const children = s.rooms.filter((c) => c.type !== 4);
  const categories = s.rooms.filter((c) => c.type === 4);
  const unsupported = children.filter((c) => !supportedRoom(c));
  const loose = children.filter((c) => !follows(s, c));
  const people = s.members?.filter((m) => !m.bot),
    bots = s.members?.filter((m) => m.bot);
  const originals = new Map(s.roles.map((r) => [r.id, r]));
  const base = (m: Member) =>
    [s.id, ...m.roles].reduce(
      (p, id) => p | BigInt(originals.get(id)?.permissions ?? 0),
      0n,
    );
  const permission = (c: Room, m?: Member) =>
    resolve(s, c, m?.roles ?? [], m, undefined, false).value;
  const has = (value: bigint, bits: bigint) => (value & bits) === bits;
  const reads = (c: Room, m?: Member) => has(permission(c, m), view | history);
  const botName = (m: Member) =>
    m.roles.map((id) => originals.get(id)).find((r) => r?.botId)?.name ??
    "Unidentified bot";
  const unknown = s.roles
    .filter((r) => BigInt(r.permissions) & ~known)
    .map((labelRole) => labelRole.name);
  const incomplete = s.rooms.filter((c) => gaps(s, c).length).map(label);
  const sync = children.flatMap((c) => {
    const parent = follows(s, c);
    if (!parent || rules(c) === rules(parent)) return [];
    if (unsupported.includes(c) || gaps(s, c).length || gaps(s, parent).length)
      return [{ name: c.name, detail: "Unknown. Review manually." }];
    const after = { ...c, permission_overwrites: parent.permission_overwrites };
    const gained = people?.filter(
      (m) => !reads(c, m) && reads(after, m),
    ).length;
    const posting = people?.filter(
      (m) => !(permission(c, m) & send) && permission(after, m) & send,
    ).length;
    const lost = people?.filter(
      (m) => permission(c, m) & view && !(permission(after, m) & view),
    ).length;
    return [
      {
        name: c.name,
        detail:
          (people
            ? gained +
              " more people could read history, " +
              posting +
              " more could post, " +
              lost +
              " would lose visibility."
            : "Member impact unknown.") +
          (!reads(c) && reads(after)
            ? " A visitor with no roles could gain history. Prefer an empty room."
            : ""),
      },
    ];
  });
  const age = s.native?.inspection?.channels;
  const text = children.filter((c) => [0, 5, 15, 16].includes(c.type));
  const exposure = mask(31) | external | view | send;
  const ordinary = people?.filter(
    (m) => !m.owner && !(base(m) & (admin | bit(5))),
  );
  return {
    unknown,
    incomplete,
    unsupported: unsupported.map((c) => c.name + " (type " + c.type + ")"),
    loose: loose.map(label),
    sync,
    people: people?.length,
    bots: bots?.length,
    rooms: children.length,
    admins: people?.filter((m) => !m.owner && !!(base(m) & admin)).length,
    adminBots: bots?.filter((m) => base(m) & admin).map(botName),
    adminRoles: s.roles
      .filter((r) => BigInt(r.permissions) & admin)
      .map((r) => r.name),
    external: ordinary?.filter((m) =>
      text.some((c) => has(permission(c, m), exposure)),
    ).length,
    entry: text.filter((c) => reads(c)).map(label),
    post: text.filter((c) => has(permission(c), view | send)).map(label),
    categories: categories.map((c) => {
      const rooms = children.filter((x) => x.parent_id === c.id);
      const flags = rooms
        .filter((x) => text.includes(x))
        .map((x) => age?.find((a) => a.id === x.id)?.age);
      return {
        name: c.name,
        rooms: rooms.length,
        synced: rooms.filter((x) => rules(x) === rules(c)).length,
        people: people?.filter((m) => reads(c, m)).length,
        bots: bots?.filter((m) => reads(c, m)).map(botName),
        off: flags.filter((f) => f === false).length,
        on: flags.filter((f) => f === true).length,
        missing: flags.filter((f) => f === undefined).length,
      };
    }),
  };
}
