import { bit, channels, known, list, mask } from "./catalog";
import type { Room, Server } from "./model";
export type Member = NonNullable<Server["members"]>[number];
export type Role = Server["roles"][number];
const view = bit(10),
  send = bit(11);
export const supportedRoom = (c: Room) =>
  [0, 2, 4, 5, 13, 15, 16].includes(c.type);
// Planning only. Live preflight separately checks the original role and drift.
export const unfamiliarRole = (s: Server) =>
  s.roles.some((r) => {
    const extra = BigInt(r.permissions) & ~known;
    return extra !== 0n && !(r.id === s.id && extra === bit(47));
  });
export function gaps(s: Server, c: Room) {
  const seen = new Set<string>(),
    missing: string[] = [];
  for (const x of c.permission_overwrites) {
    const key = x.type + ":" + x.id;
    if (!x.type && !s.roles.some((r) => r.id === x.id))
      missing.push("Missing role");
    if (seen.has(key) || BigInt(x.allow) & BigInt(x.deny))
      missing.push("Contradictory rules");
    if ((BigInt(x.allow) | BigInt(x.deny)) & ~known)
      missing.push("Unfamiliar permission. Update the app");
    seen.add(key);
  }
  if (c.incomplete) missing.push("Incomplete room settings");
  return [...new Set(missing)];
}
export function resolve(
  s: Server,
  c: Room,
  roles: string[],
  m?: Member,
  thread?: { private: boolean; joined?: boolean; locked?: boolean },
  explain = true,
) {
  const ids = new Set([s.id, ...roles]),
    rows = c.permission_overwrites,
    why: string[] = [],
    unknown = explain ? gaps(s, c) : [];
  let p = 0n;
  for (const r of s.roles)
    if (ids.has(r.id)) {
      p |= BigInt(r.permissions);
      if (explain && BigInt(r.permissions))
        why.push(r.name + " starts with " + list(BigInt(r.permissions)));
      ids.delete(r.id);
    }
  if (ids.size) unknown.push("Missing role");
  if (p & ~known) unknown.push("Unfamiliar role permission");
  if (m?.owner || p & 8n)
    return {
      value: -1n,
      why: [
        m?.owner
          ? "Server owner bypasses room rules."
          : "Administrator bypasses room rules.",
      ],
      unknown,
    };
  const held = new Set(roles);
  for (const group of [
    rows.filter((x) => !x.type && x.id === s.id),
    rows.filter((x) => !x.type && x.id !== s.id && held.has(x.id)),
    rows.filter((x) => x.type && x.id === m?.ref),
  ]) {
    let a = 0n,
      d = 0n;
    for (const x of group) {
      a |= BigInt(x.allow) & channels;
      d |= BigInt(x.deny) & channels;
      if (explain) {
        const label = x.type
          ? "Personal exception"
          : (s.roles.find((r) => r.id === x.id)?.name ?? "Unknown role");
        for (const [action, bits] of [
          [" blocks ", BigInt(x.deny) & channels],
          [" allows ", BigInt(x.allow) & channels],
        ] as const)
          if (bits) why.push(label + action + list(bits));
      }
    }
    if (explain && a & d)
      why.push("A role allow wins over a role block for " + list(a & d));
    p = (p & ~d) | a;
  }
  if (m && !m.ref && rows.some((x) => x.type))
    unknown.push("Personal exceptions cannot be matched");
  if (m?.timedOut) {
    p &= mask(10, 16);
    why.push("Timeout at scan. Only viewing and history can remain.");
  }
  if (m?.pending) {
    p &= mask(10, 16);
    why.push("Waiting for screening. Estimate limited to reading.");
  }
  if (thread) {
    if (thread.private && !(p & bit(34))) {
      if (thread.joined === undefined)
        unknown.push("Private thread membership unknown");
      if (!thread.joined) p = 0n;
    }
    const canPost = p & bit(38) && (!thread.locked || p & bit(34));
    p = canPost ? p | send : p & ~send;
    why.push(
      "Threads use the parent room and Send messages in threads. Locked threads require a moderator to reopen.",
    );
  }
  if (!(p & view)) {
    p = 0n;
    why.push("No room access. Other room actions are unavailable.");
  } else {
    if (!(p & send)) {
      p &= ~mask(12, 14, 15, 17, 46, 49);
      why.push(
        "No posting. Attachments, embeds and mass pings are unavailable.",
      );
    }
    if ([2, 13].includes(c.type) && !(p & bit(20))) {
      p &= ~mask(4, 8, 9, 21, 22, 23, 24, 25, 32, 39, 42, 45, 48);
      why.push("Cannot connect. Voice actions assume you have not joined.");
    }
  }
  return { value: p, why, unknown };
}
export function access(s: Server, c: Room, roles: string[], member?: string) {
  return resolve(
    s,
    c,
    roles,
    member ? { ref: member, roles, bot: false } : undefined,
    undefined,
    false,
  ).value;
}
