import { bit, channels, known, list, severity, type Library } from "./catalog";
import {
  audit,
  follows,
  rules,
  type Project,
  type Server,
  type Room,
} from "./model";
import { gaps, resolve, supportedRoom } from "./permissions";
import { drift } from "./policy";
import { profile, uncertain } from "./roles";

export function report(p: Project, s: Server, lib: Library, source: string) {
  const findings = audit(s, []);
  const check = (label: string, v: bigint) => {
    if (v & ~known)
      findings.push(
        label + " · Unfamiliar permission. Update the app before changing it.",
      );
    for (const x of lib.rules)
      if (v & bit(x.bit))
        findings.push(
          severity[x.level] +
            " · " +
            label +
            " · " +
            list(bit(x.bit)) +
            ". " +
            x.why,
        );
  };
  for (const r of s.roles) {
    check(r.name, BigInt(r.permissions));
    const saved = p.draft.roles.find((x) => x.id === r.id);
    const a = profile(
      s,
      { ...r, purpose: saved?.purpose ?? r.purpose, sources: saved?.sources },
      lib,
    );
    if (a.conflict)
      findings.push(
        r.name +
          " · Check power against " +
          saved?.purpose.join(", ") +
          ". Consider splitting the role.",
      );
    if (a.high && r.id !== s.id && uncertain(a.r))
      findings.push(
        r.name +
          " · Assignment unresolved. Someone who obtains it inherits its powers.",
      );
  }
  for (const c of s.rooms) {
    for (const why of gaps(s, c)) findings.push(c.name + " · " + why);
    for (const row of c.permission_overwrites)
      check(
        c.name +
          " / " +
          (row.type
            ? "personal exception"
            : (s.roles.find((r) => r.id === row.id)?.name ?? "unknown")),
        BigInt(row.allow),
      );
  }
  for (const policy of p.policies ?? []) {
    const c = s.rooms.find((x) => x.id === policy.id);
    if (!c) findings.push(policy.name + " · Missing category");
    else
      for (const line of drift(policy, s, c))
        findings.push(c.name + " · " + line);
  }
  if (s.members) {
    const combos = new Set(
      s.members
        .filter((m) => m.roles.length > 1)
        .map((m) => m.roles.slice().sort().join(",")),
    );
    findings.push(
      "Coverage · " +
        combos.size +
        " distinct multi-role combinations sampled. Check individual outcomes in Who has access.",
    );
  } else
    findings.push(
      "Coverage · No member sample. Run a deep audit to verify combinations.",
    );
  const levels = Array(64).fill(0);
  for (const r of lib.rules) levels[r.bit] = r.level;
  return {
    date: new Date().toISOString(),
    version: lib.version,
    levels,
    source,
    findings,
  };
}

export type Operation = {
  id: string;
  title: string;
  dependencies: string[];
  blocked: string[];
  review: string[];
  tips: string[];
  risk: string[];
  grants: bigint;
};
const affected = (c: Room) =>
  c.permission_overwrites.map((x) => (x.type ? "" : x.id)).filter(Boolean);
export function operations(p: Project, lib: Library, live?: Server) {
  const { base, draft: s } = p;
  const previous = p.reports?.[0];
  const rows: Operation[] = [];
  function add(id: string, title: string, grants: bigint): Operation {
    const row = {
      id,
      title,
      grants,
      dependencies: [],
      blocked: [],
      review: [],
      tips: [],
      risk: [],
    };
    rows.push(row);
    return row;
  }
  function missing(row: Operation, c: Room, server: Server) {
    row.blocked.push(...gaps(server, c));
    if (
      c.permission_overwrites.some(
        (x) => x.type && !server.members?.some((m) => m.ref === x.id),
      )
    )
      row.blocked.push("Unmatched personal exception. Run a deep scan.");
  }
  const roleDrift = (id: string) => {
    const a = base.roles.find((r) => r.id === id),
      b = live?.roles.find((r) => r.id === id);
    return (
      live &&
      (a?.permissions !== b?.permissions ||
        a?.name !== b?.name ||
        a?.managed !== b?.managed ||
        a?.position !== b?.position)
    );
  };
  const roleChanges = new Set<string>();
  for (const r of s.roles) {
    const old = base.roles.find((x) => x.id === r.id);
    if (old?.permissions === r.permissions) continue;
    roleChanges.add(r.id);
    const before = BigInt(old?.permissions ?? 0),
      after = BigInt(r.permissions),
      grant = after & ~before;
    const row = add(
      "role:" + r.id,
      r.name + " · " + (grant ? "grant " + list(grant) : "change role"),
      grant,
    );
    if ((before | after) & ~known || r.managed || old?.managed)
      row.blocked.push("Managed or unfamiliar role permissions");
    if (grant && r.id !== s.id && uncertain(r)) row.risk.push(r.name);
    for (const c of s.rooms)
      if (
        c.incomplete ||
        c.permission_overwrites.some((x) => x.id === r.id || x.type)
      )
        missing(row, c, s);
    if (roleDrift(r.id)) row.blocked.push("Server edit · role changed");
  }
  for (const c of s.rooms) {
    const old = base.rooms.find((x) => x.id === c.id);
    if (
      old &&
      rules(old) === rules(c) &&
      old.parent_id === c.parent_id &&
      old.name === c.name
    )
      continue;
    const row = add("room:" + c.id, c.name, 0n);
    if (!supportedRoom(c) || (old && !supportedRoom(old)))
      row.blocked.push("Review this special entry in Discord.");
    const parent = follows(s, c);
    if (c.type !== 4) {
      if (!parent || parent.policy !== "ordinary" || rules(c) !== rules(parent))
        row.blocked.push("Review separate rules or sync first");
      if (parent) row.dependencies.push("room:" + parent.id);
    }
    if (c.policy !== "ordinary")
      row.blocked.push("Review the exception separately");
    missing(row, c, s);
    if (old) missing(row, old, base);
    if (c.type === 4 && old && rules(old) !== rules(c)) {
      for (const child of base.rooms.filter(
        (x) => x.parent_id === c.id && rules(x) === rules(old),
      )) {
        const next = s.rooms.find((x) => x.id === child.id);
        if (!next || (next.parent_id === c.id && rules(next) !== rules(c)))
          row.blocked.push("Resolve the synced room " + child.name);
        else row.dependencies.push("room:" + child.id);
      }
    }
    const relevant = new Set([
      s.id,
      ...affected(c),
      ...(old ? affected(old) : []),
    ]);
    for (const r of s.roles) {
      const before = old
        ? resolve(s, old, [r.id], undefined, undefined, false).value
        : 0n;
      const after = resolve(s, c, [r.id], undefined, undefined, false).value;
      const grant = after & ~before & channels;
      if (grant && after !== -1n) {
        row.grants |= grant;
        if (r.id !== s.id && uncertain(r) && relevant.has(r.id))
          row.risk.push(r.name);
      }
      if (relevant.has(r.id)) {
        if (roleChanges.has(r.id)) row.dependencies.push("role:" + r.id);
        const unfamiliar = BigInt(r.permissions) & ~known;
        if (unfamiliar) {
          // Match the migration preflight only for an unchanged legacy
          // everyone role. No role edit or room overwrite gets this exception.
          if (
            r.id === s.id &&
            unfamiliar === bit(47) &&
            base.roles.find((x) => x.id === s.id)?.permissions ===
              r.permissions &&
            !roleDrift(r.id)
          )
            row.review.push(
              "Unrecognized bit 47 on @everyone stays unchanged. Check access as a regular member after the move.",
            );
          else row.blocked.push("Unknown permission for " + r.name);
        }
        if (roleDrift(r.id))
          row.blocked.push("Server edit · relevant role changed");
      }
    }
    if (live)
      for (const id of [c.id, c.parent_id, old?.parent_id].filter(Boolean)) {
        const now = live.rooms.find((x) => x.id === id),
          was = base.rooms.find((x) => x.id === id);
        if (
          now?.parent_id !== was?.parent_id ||
          now?.name !== was?.name ||
          now?.type !== was?.type ||
          now?.incomplete ||
          (now && was && rules(now) !== rules(was))
        )
          row.blocked.push("Server edit · room or category changed");
      }
  }
  for (const row of rows) {
    if (
      p.layout?.strategy === "Custom Scope" &&
      (!p.layout.selected.includes(row.id) ||
        (row.id.startsWith("role:") &&
          s.rooms.some((c) => !p.layout!.selected.includes("room:" + c.id))))
    )
      row.blocked.push("Outside custom scope. Review the selection in Guided.");
    if (previous && previous.version > lib.version)
      row.blocked.push("This plan needs a newer security library");
    for (const rule of lib.rules)
      if (row.grants & bit(rule.bit)) {
        const raised =
          previous &&
          lib.version > previous.version &&
          rule.level > (previous.levels[rule.bit] ?? 0);
        const issue =
          (raised ? "New rule · " : "") +
          severity[rule.level] +
          " · " +
          list(bit(rule.bit)) +
          ". " +
          rule.why;
        if (raised && rule.level >= 3) row.review.push(issue);
        else row.tips.push(issue);
      }
  }
  // Use original reasons to handle cycles between a category and synced rooms.
  const reasons = new Map(rows.map((x) => [x.id, structuredClone(x)]));
  for (const row of rows)
    for (const link of closure(rows, row.id)) {
      const dep = reasons.get(link.id)!;
      if (dep.id === row.id) continue;
      if (dep.blocked.length) row.blocked.push("Blocked by " + dep.title);
      if (dep.review.length) row.review.push("Review " + dep.title + " first");
      if (dep.risk.length) row.risk.push(...dep.risk);
    }
  return rows;
}
export function closure(rows: Operation[], id: string) {
  const seen = new Set<Operation>();
  function visit(key: string) {
    const row = rows.find((r) => r.id === key);
    if (!row || seen.has(row)) return;
    seen.add(row);
    row.dependencies.forEach(visit);
  }
  visit(id);
  return [...seen];
}
export function scope(
  p: Project,
  lib: Library,
  id?: string,
  ack = false,
  live?: Server,
) {
  const rows = operations(p, lib, live);
  const selected = id ? closure(rows, id) : rows;
  if ((id && !selected.length) || selected.some((x) => x.blocked.length))
    throw Error("Missing data or conflict. Review another change.");
  if (selected.some((x) => x.risk.length || x.review.length) && (!id || !ack))
    throw Error("Review this specific risk and acknowledge it first.");
  if (!id) return { plan: p, notes: [] };
  const draft = structuredClone(p.base);
  for (const row of selected) {
    const [kind, key] = row.id.split(":");
    if (kind === "role") {
      const role = p.draft.roles.find((x) => x.id === key)!;
      draft.roles = draft.roles.filter((x) => x.id !== key).concat(role);
    } else {
      const room = p.draft.rooms.find((x) => x.id === key)!;
      draft.rooms = draft.rooms.filter((x) => x.id !== key).concat(room);
    }
  }
  const notes = [
    "Rules v" + lib.version + " · " + id,
    ...new Set(
      selected.flatMap((x) => [
        ...x.review,
        ...x.tips,
        ...x.risk.map(
          (name) =>
            "Unknown assignment for " +
            name +
            ". Anyone obtaining it could gain access.",
        ),
      ]),
    ),
  ];
  return { plan: { ...p, draft }, notes };
}
