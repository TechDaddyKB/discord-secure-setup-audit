import { bit, list, mask, type Library } from "./catalog";
import { view, admin, type Server, type Room } from "./model";
import { resolve, type Role, type Member } from "./permissions";
import { deltas } from "./policy";
export const methods = [
  "Owner",
  "Staff",
  "Bot",
  "Self-selection menu",
  "Automatic",
  "I’m not sure",
];
export const openPath = (r: Role) =>
  r.sources?.some((x) => methods.slice(2, 5).includes(x));
export const uncertain = (r: Role) =>
  !r.sources?.length || r.sources.includes(methods[5]) || openPath(r);
export const sensitive = (s: Server, c: Room) =>
  !(resolve(s, c, [], undefined, undefined, false).value & view) ||
  /staff|private|finance|reports|admin|mod-log/i.test(c.name);
export function profile(s: Server, r: Role, lib: Library) {
  const power = BigInt(r.permissions);
  const privateRooms = s.rooms.filter(
    (c) =>
      c.type === 4 &&
      sensitive(s, c) &&
      resolve(s, c, [r.id], undefined, undefined, false).value & view,
  );
  const holders = s.members?.filter(
    (m) => m.roles.includes(r.id) || r.id === s.id,
  );
  const evidence = [
    "Name matches " + r.name,
    holders
      ? holders.length +
        " sampled holders, including " +
        holders.filter((m) => m.bot).length +
        " bots"
      : "No member sample",
  ];
  const suggested: string[] = [];
  if (r.managed || (holders?.length && holders.every((m) => m.bot)))
    suggested.push("Integration");
  if (/vip|boost|supporter/i.test(r.name)) suggested.push("Benefits");
  if (/colour|color|badge|blue|red\b/i.test(r.name)) suggested.push("Badge");
  if (/admin/i.test(r.name) || power & admin) suggested.push("Administration");
  if (/moderat|staff/i.test(r.name) || power & mask(1, 2, 13, 40))
    suggested.push("Moderation");
  if (privateRooms.length) {
    evidence.push(
      "Private access to " + privateRooms.map((c) => c.name).join(", "),
    );
    suggested.push("Private access");
  }
  if (!suggested.length) suggested.push("Community");
  const risks = lib.rules.filter((x) => power & bit(x.bit));
  if (risks.length)
    evidence.push("Includes " + risks.map((x) => list(bit(x.bit))).join(", "));
  const high =
    risks.some((x) => x.level >= 3) ||
    !!privateRooms.length ||
    s.rooms.some((c) =>
      c.permission_overwrites.some(
        (x) =>
          !x.type &&
          x.id === r.id &&
          (lib.rules.some(
            (y) => y.level >= 3 && BigInt(x.allow) & bit(y.bit),
          ) ||
            (sensitive(s, c) && BigInt(x.allow) & view)),
      ),
    );
  const simple = r.purpose.some((x) =>
    /badge|benefit|community|colou?r|interest/i.test(x),
  );
  const conflict =
    (high && simple) ||
    (!!(power & admin) &&
      r.purpose.length > 0 &&
      !r.purpose.includes("Administration"));
  const split = high && (simple || openPath(r) || r.purpose.length > 1);
  const assigners = s.roles
    .filter(
      (a) =>
        !r.managed &&
        a.position > r.position &&
        BigInt(a.permissions) & (admin | bit(28)),
    )
    .map((a) => a.name + (a.managed ? " (managed)" : ""));
  return { r, holders, evidence, suggested, high, conflict, split, assigners };
}
// Preview only. Keep the old role, its color, and unrelated benefits.
export function splitPreview(
  s: Server,
  r: Role,
  move: bigint,
  chosen: number[],
) {
  const next = {
    ...s,
    roles: s.roles.map((x) =>
      x === r
        ? { ...x, permissions: String(BigInt(x.permissions) & ~move) }
        : x,
    ),
  };
  const result: string[] = [];
  for (const [i, m] of (s.members ?? []).entries()) {
    if (!m.roles.includes(r.id)) continue;
    const person = "Member " + (i + 1);
    if (chosen.includes(i)) {
      result.push(
        person + " keeps " + list(move) + " through a separate staff role.",
      );
      continue;
    }
    const remaining = m.roles.reduce(
      (v, id) =>
        v | BigInt(next.roles.find((x) => x.id === id)?.permissions ?? 0),
      BigInt(next.roles.find((x) => x.id === s.id)!.permissions),
    );
    const lost = m.owner || remaining & admin ? 0n : move & ~remaining;
    result.push(
      person +
        (lost
          ? " loses server grant for " + list(lost)
          : " keeps the same server powers."),
    );
    for (const c of s.rooms) {
      const delta = deltas(
        resolve(s, c, m.roles, m, undefined, false).value,
        resolve(next, c, m.roles, m, undefined, false).value,
      );
      if (delta) result.push(person + " · " + c.name + " " + delta);
    }
  }
  return result;
}
export function scenarios(s: Server, c: Room) {
  const available = s.roles.filter(openPath);
  const exceptions = new Set(
    c.permission_overwrites.filter((x) => x.type).map((x) => x.id),
  );
  const possible: { roles: string[]; path: string; m?: Member }[] = [];
  const seen = new Set<string>();
  const add = (roles: Role[], m?: Member) => {
    const ids = [
      ...new Set([...(m?.roles ?? []), ...roles.map((r) => r.id)]),
    ].sort();
    const key = JSON.stringify([
      ids,
      m?.ref && exceptions.has(m.ref) ? m.ref : null,
      !!m?.timedOut,
      !!m?.pending,
    ]);
    if (seen.has(key) || !roles.some((x) => !m?.roles.includes(x.id))) return;
    seen.add(key);
    possible.push({
      roles: ids,
      m,
      path: roles
        .map((r) => r.name + " via " + r.sources!.join(" or "))
        .join(" + "),
    });
  };
  // One role can unlock viewing while another grants an action. Extra roles can also deny it.
  for (const [i, r] of available.entries()) {
    add([r]);
    for (const other of available.slice(i + 1)) add([r, other]);
  }
  add(available);
  for (const m of s.members ?? [])
    if (!m.owner) {
      for (const r of available) add([r], m);
      add(available, m);
    }
  return possible
    .map((x) => ({ ...x, ...resolve(s, c, x.roles, x.m, undefined, false) }))
    .filter((x) => x.value & view || x.unknown.length);
}
