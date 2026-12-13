import { list, mask } from "./catalog";
import { resolve, type Role } from "./permissions";
import { follows, rules, type Project, type Server, type Room } from "./model";
import {
  catalog,
  practice,
  ticketKeys,
  handoff,
  jobs,
  identity,
  keys,
  options,
  reviewed,
  stale,
  type Job,
  type Handoff,
} from "./services";

export function source(p: Project) {
  if (p.review) throw Error("Open your own project.");
  if (p.base.id === "everyone") return p.draft;
  const s = p.backups?.findLast((b) => b.observed)?.settings ?? p.base;
  // A designation belongs to the owner. It never changes scanned permissions.
  const designations = new Map(
    p.draft.rooms.filter((c) => c.type === 4).map((c) => [c.id, c.policy]),
  );
  const purposes = new Map(p.draft.roles.map((r) => [r.id, r.purpose]));
  return {
    ...s,
    rooms: s.rooms.map((c) => ({
      ...c,
      policy: designations.get(c.id) ?? c.policy,
    })),
    roles: s.roles.map((r) => ({
      ...r,
      purpose: purposes.get(r.id) ?? r.purpose,
    })),
  };
}
export function choices(p: Project): Handoff {
  return (
    p.handoff ??
    handoff.parse({
      tasks: {
        spam: {},
        welcome: mapping(source(p), "welcome"),
        ...(["Hybrid", "Verified"].includes(p.membership)
          ? { gate: mapping(source(p), "gate") }
          : {}),
      },
    })
  );
}
export function path(s: Server, c: Room) {
  return (
    (follows(s, c)?.name ?? "No category") + " → #" + c.name + " · " + c.id
  );
}
export const roleLabel = (r: Role) => r.name + " · " + r.id;
export const bots = (s: Server) => s.roles.filter((r) => r.managed && r.botId);
const risky = mask(
  1,
  2,
  3,
  4,
  5,
  7,
  13,
  17,
  22,
  23,
  24,
  28,
  29,
  30,
  33,
  34,
  40,
  51,
);
const read = mask(10, 16),
  post = mask(10, 11, 14);
const available = (s: Server, c: Room, roles: string[], needed: bigint) => {
  const a = resolve(s, c, roles);
  return (
    !a.unknown.length &&
    !c.permission_overwrites.some((x) => x.type) &&
    (a.value & needed) === needed
  );
};
const isDanger = (s: Server, r: Role) =>
  /^(staff|moderator|admin(istrator)?)$/i.test(r.name) ||
  r.purpose.some((x) => /staff|moderat|admin/i.test(x)) ||
  !!(BigInt(r.permissions) & risky) ||
  s.rooms.some((c) =>
    c.permission_overwrites.some(
      (x) => !x.type && x.id === r.id && (BigInt(x.allow) & risky) !== 0n,
    ),
  );
export function fields(j: Job) {
  return {
    room: ["welcome", "gate", "tickets", "menu", "trap"].includes(j),
    role: j === "gate" || j === "menu",
  };
}
export function mapping(s: Server, j: Job) {
  const pick = s.rooms.filter(
    (c) =>
      c.type === 0 &&
      c.name ===
        (
          {
            gate: "verify",
            menu: "choose-interests",
            trap: "do-not-post",
            welcome: "welcome",
            tickets: "support",
          } as Partial<Record<Job, string>>
        )[j],
  );
  const badge = s.roles.filter(
    (r) =>
      !r.managed &&
      r.name === (j === "gate" ? "Member" : j === "menu" ? "Interest" : ""),
  );
  return options.parse({
    room: pick.length === 1 ? pick[0].id : undefined,
    role: badge.length === 1 ? badge[0].id : undefined,
  });
}
export function worksheet(s: Server, h: Handoff, j: Job, now = new Date()) {
  const t = h.tasks[j] ?? options.parse({ method: "Skip" }),
    [title, instructions, test, undo] = jobs[j],
    needs = fields(j);
  const room = s.rooms.find((c) => c.type === 0 && c.id === t.room),
    role = s.roles.find((r) => r.id === t.role && !r.managed && r.id !== s.id);
  const blockers: string[] = [],
    notes: string[] = [];
  // Only this read-only greeting estimate can disregard the reserved
  // everyone bit already preserved by the migration planner. Never mutate
  // a snapshot, mask a bot permission or relax role assignment checks.
  const everyone = s.roles.find((r) => r.id === s.id)!;
  const reserved = mask(47);
  if (j === "welcome" && BigInt(everyone.permissions) & reserved) {
    notes.push(
      "The saved everyone role includes reserved bit 47. Greeting checks consider documented permissions only. Verify the result as a member.",
    );
    s = {
      ...s,
      roles: s.roles.map((r) =>
        r === everyone
          ? { ...r, permissions: String(BigInt(r.permissions) & ~reserved) }
          : r,
      ),
    };
  }
  const native =
    j === "spam"
      ? "Discord AutoMod"
      : j === "rules" && s.native?.community
        ? "Discord Rules Screening"
        : j === "menu" && s.onboarding
          ? "Discord Onboarding"
          : "";
  const auto = s.native?.rules?.find(
    (x) =>
      x.trigger_type === 3 &&
      x.event_type === 1 &&
      x.enabled &&
      !x.unsupported &&
      x.actions.some((a) => a.type === 1),
  );
  const installed = bots(s);
  const matches = installed.filter((r) =>
    catalog.some((c) => c.job === j && c.id === r.botId),
  );
  const selected = installed.find((r) => r.id === t.bot);
  const old = stale(now);
  const candidate = catalog.find(
    (c) =>
      c.job === j &&
      (t.method === "Research" && t.research
        ? c.name === t.research
        : c.name === "Dyno" || c.name === "Captcha.bot"),
  );
  const needsSite = j === "gate";
  const research = candidate && !old && (!needsSite || h.web);
  const conflicts = matches.some(
    (r) =>
      !h.web && r.botId === catalog.find((c) => c.name === "Captcha.bot")?.id,
  );
  if (conflicts)
    notes.push(
      "An installed check requires an external website. Keep manual approval unless you allow web checks.",
    );
  const unsuitable = matches.some((r) =>
    catalog.some((c) => c.id === r.botId && c.rating === "Not Recommended"),
  );
  if (unsuitable)
    notes.push(
      "This installed service is not recommended for this job. Keep the manual alternative.",
    );
  const suggestion = native
    ? "Discord"
    : conflicts || unsuitable
      ? "Manual"
      : selected || matches.length
        ? "Installed"
        : research
          ? "Research"
          : "Manual";
  const method = t.method === "Suggest" ? suggestion : t.method;
  const bot =
    method === "Installed"
      ? t.bot
        ? selected
        : matches.length === 1
          ? matches[0]
          : undefined
      : undefined;
  const provider =
    method === "Research"
      ? candidate
      : bot
        ? catalog.find((c) => c.id === bot.botId)
        : undefined;
  const service =
    method === "Discord"
      ? native || "No matching built-in feature"
      : method === "Installed"
        ? bot
          ? (provider?.name ?? bot.name) + " · installed"
          : "Choose an installed app"
        : method === "Research"
          ? "Evaluate " + (candidate?.name ?? "other providers")
          : method;
  const manual = method === "Manual",
    active = method !== "Skip";
  const needRoom = needs.room && method !== "Discord",
    needRole = needs.role;
  if (!active)
    return {
      j,
      title,
      service,
      method,
      active,
      notes,
      blockers,
      t,
      instructions,
      test,
      undo,
    };
  for (const item of [needRoom && room, needRole && role])
    if (item && s.id !== "everyone") {
      const state = h.created?.includes(item.id)
        ? "Created in last recorded run"
        : h.changed?.includes(item.id)
          ? "Changed in last recorded run"
          : "Reused from saved layout";
      notes.push(state + " · " + item.name + " · " + item.id);
    }
  const real = /^\d{16,21}$/.test(s.id);
  if (!real)
    blockers.push("Planning example only. Confirm the layout with a visit.");
  if (t.duplicate)
    blockers.push(
      "You confirmed two services do this job. Turn off one and test again.",
    );
  else if (
    matches.length + (native ? 1 : 0) > 1 ||
    (installed.length && method === "Research")
  )
    notes.push(
      "Possible overlap only. Check existing dashboards before adding anything.",
    );
  if (method === "Discord" && !native)
    blockers.push("No matching native option detected. Use staff help.");
  if (method === "Discord" && j === "spam") {
    if (!auto)
      blockers.push(
        s.native?.rules
          ? "No active supported spam block found. Open Protections."
          : "AutoMod inventory unknown. Check in Discord.",
      );
    else
      notes.push(
        "Spam block enabled. Review " +
          auto.exempt_channels.length +
          " room and " +
          auto.exempt_roles.length +
          " role exceptions.",
      );
  }
  if (method === "Discord" && j === "rules" && !s.native?.screening)
    blockers.push("Rules Screening is off or unknown.");
  if (
    method === "Discord" &&
    j === "menu" &&
    (!role || !s.native?.answerRoles?.includes(role.id))
  )
    blockers.push("Confirm this role is offered by Onboarding.");
  if (method === "Research" && native)
    blockers.push("Review Discord’s built-in option first.");
  if (method === "Research") {
    blockers.push(
      "Research only. Review existing services and the provider first. After installation scan again and choose Installed.",
    );
    if (!research)
      blockers.push("No current recipe fits these choices. Use manual help.");
    if (matches.length)
      blockers.push("A possible match is already installed. Review it first.");
  }
  if (needRoom) {
    if (!room) blockers.push("Choose the exact room after it exists.");
    else {
      const cat = follows(s, room);
      if (
        !cat ||
        (rules(room) !== rules(cat) &&
          !(cat.policy === "bot" || (cat.policy === "entry" && s.onboarding)))
      )
        blockers.push("Review category sync before continuing.");
      if (["welcome", "gate"].includes(j) && !available(s, room, [], read))
        blockers.push(
          "Newcomers need confirmed View Channel and Read Message History.",
        );
      if (
        j === "tickets" &&
        (cat?.policy === "bot" ||
          !available(s, room, [], read) ||
          available(s, room, [], mask(10, 11)))
      )
        blockers.push(
          "Choose a public read-only help panel outside the private ticket category.",
        );
      if (
        j === "trap" &&
        (room.incomplete ||
          room.permission_overwrites.some((x) => x.type) ||
          resolve(s, room, []).unknown.length ||
          s.defaults.includes(room.id) ||
          available(s, room, [], mask(10, 11)))
      )
        blockers.push(
          "Keep the warning room outside public posting and onboarding.",
        );
    }
  }
  let canRecordTicket = false;
  if (j === "tickets") {
    const cat = s.rooms.find(
      (c) => c.id === t.category && c.type === 4 && c.policy === "bot",
    );
    if (!cat)
      blockers.push(
        "Choose a separate bot-managed category for new private tickets.",
      );
    else {
      canRecordTicket = real && !!room && !!bot && room.parent_id !== cat.id;
      notes.push("Private destination · " + cat.name + " · " + cat.id);
      const base = resolve(s, cat, []);
      if (
        base.unknown.length ||
        base.value & mask(10) ||
        cat.permission_overwrites.some((x) => x.type)
      ) {
        canRecordTicket = false;
        blockers.push(
          "Hide the private category from everyone and check its helpers.",
        );
      }
      if (bot && !available(s, cat, [bot.id], mask(10))) {
        blockers.push(
          "The bot needs View Channel in the private ticket category. It may skip that category and create a room somewhere else. Keep everyone blocked and recheck the bot role.",
        );
        canRecordTicket = false;
      }
      const complete = ticketKeys.every((k) => t.ticketChecks?.includes(k));
      notes.push(
        "New ticket test · owner report · " +
          (canRecordTicket
            ? t.ticketResult === "Failed"
              ? "Failed"
              : complete
                ? "Passed"
                : "Not checked"
            : "Not checked") +
          ". This does not verify existing tickets.",
      );
      if (canRecordTicket && !complete && t.ticketResult !== "Failed")
        blockers.push("Finish every new ticket check before reopening intake.");
      if (canRecordTicket && t.ticketResult === "Failed")
        blockers.push(
          "Close intake and review the provider panel before another test.",
        );
      const outside = s.rooms.filter(
        (c) =>
          c.type === 0 &&
          !c.parent_id &&
          /^(?:ticket|closed)-[0-9]+$/i.test(c.name),
      );
      if (outside.length)
        notes.push(
          "Possible misplaced tickets · " +
            outside.map((c) => path(s, c)).join(", ") +
            ". Check the access list on each one. A room name alone does not identify its creator.",
        );
      const tickets = s.rooms.filter((c) => c.parent_id === cat.id);
      for (const c of tickets) {
        const grants = c.permission_overwrites
          .filter((x) => !x.type && BigInt(x.allow) & mask(10))
          .map((x) => s.roles.find((r) => r.id === x.id))
          .map((r) => (r ? roleLabel(r) : "unknown role"));
        const personal = c.permission_overwrites.filter((x) => x.type).length;
        notes.push(
          path(s, c) +
            " · explicit role grants: " +
            (grants.join(", ") || "none") +
            " · personal rules: " +
            personal +
            ". Check combinations and administrators separately.",
        );
        const access = resolve(s, c, []);
        if (access.unknown.length || access.value & mask(10))
          blockers.push(
            "Check existing readers in " +
              path(s, c) +
              " before reopening intake.",
          );
      }
      notes.push(
        "Current rooms only. In Migrate, preview one mistaken role grant at a time. For future rooms check the provider panel, then open a fresh ticket and verify it separately with a second member.",
      );
    }
  }
  if (needRole) {
    if (!role) blockers.push("Choose an existing non-managed role.");
    else {
      if (
        s.rooms.some(
          (c) =>
            c.incomplete ||
            c.permission_overwrites.some((x) => x.type) ||
            resolve(s, c, [role.id]).unknown.length,
        )
      )
        blockers.push(
          "Incomplete or individual permissions need review before assigning roles.",
        );
      if (isDanger(s, role))
        blockers.push("Never hand out a powerful or staff role.");
      if (
        j === "gate" &&
        s.native?.community &&
        (!s.native.onboardingKnown || (s.onboarding && !s.native.answerRoles))
      )
        blockers.push(
          "Onboarding grants are unknown. Check the entry role before using it.",
        );
      if (
        j === "gate" &&
        (s.native?.answerRoles?.includes(role.id) ||
          (h.tasks.menu?.method !== "Skip" && role.id === h.tasks.menu?.role))
      )
        blockers.push("An optional choice could bypass verification.");
      const opens = s.rooms.filter(
        (c) =>
          c.type !== 4 &&
          !available(s, c, [], mask(10)) &&
          available(s, c, [role.id], mask(10)),
      );
      if (j === "gate" && !opens.length)
        blockers.push(
          "No confirmed members-only destination opens. Review category access.",
        );
      if (j === "menu" && opens.length)
        blockers.push(
          "This interest could open private rooms. Choose a harmless role.",
        );
      if (opens.length)
        notes.push(
          "Review newly visible history in " +
            opens.map((c) => path(s, c)).join(", "),
        );
    }
  }
  if (method === "Installed") {
    if (!bot)
      blockers.push(
        "Select the actual managed role from a fresh scan. Never match by name.",
      );
    else {
      const powers =
        BigInt(bot.permissions) |
        BigInt(s.roles.find((r) => r.id === s.id)!.permissions);
      notes.push(
        (provider ? identity(provider) : "Bot user ID " + bot.botId) +
          " · " +
          roleLabel(bot) +
          " · base powers including everyone: " +
          (list(powers) || "none"),
      );
      const visible = s.rooms.filter(
        (c) => c.type !== 4 && resolve(s, c, [bot.id]).value & mask(10),
      );
      notes.push(
        "Visible from this role and everyone: " +
          (visible.map((c) => path(s, c)).join(", ") || "none") +
          ". Check extra roles and personal overrides separately.",
      );
      if (
        s.rooms.some(
          (c) => c.incomplete || resolve(s, c, [bot.id]).unknown.length,
        )
      )
        blockers.push(
          "Unclear room access. Resolve missing permissions before continuing.",
        );
      if (j === "welcome" && room) {
        const other = visible.filter(
          (c) =>
            c.type === 0 &&
            c.id !== room.id &&
            available(s, c, [bot.id], mask(10, 11)),
        );
        if (other.length)
          notes.push(
            "This bot can also post in " +
              other.map((c) => path(s, c)).join(", ") +
              ". Review inherited access before testing.",
          );
      }
      if (powers & mask(4, 5, 29))
        blockers.push(
          "Review unnecessary server, channel or webhook management before continuing.",
        );
      if (powers & 8n)
        blockers.push(
          "Administrator bypasses every private room. Remove it before relying on this setup.",
        );
      if (
        (!h.moderation || j === "trap") &&
        (powers & mask(1, 2, 13, 40) ||
          s.rooms.some((c) => resolve(s, c, [bot.id]).value & mask(13)))
      )
        blockers.push("Remove unwanted moderation powers.");
      if (needRoom && room && !available(s, room, [bot.id], post))
        blockers.push(
          "Check View Channel, Send Messages and Embed Links at the category.",
        );
      if (
        j === "menu" &&
        provider?.name === "Carl-bot" &&
        room &&
        !available(s, room, [bot.id], mask(6, 16))
      )
        blockers.push(
          "Carl-bot needs Add Reactions and Read Message History in the menu room.",
        );
      if (needRole) {
        const lower = s.roles.filter(
          (r) => !r.managed && r.id !== s.id && r.position < bot.position,
        );
        notes.push(
          "Roles below this bot: " +
            (lower.map(roleLabel).join(", ") || "none"),
        );
        if (
          !(powers & mask(28)) ||
          !lower.some((r) => r.id === role?.id) ||
          lower.some((r) => isDanger(s, r))
        )
          blockers.push(
            "Require Manage Roles. Put the bot above the grant but below staff and powerful roles.",
          );
      } else if (powers & mask(28))
        blockers.push("Question Manage Roles for this job.");
      if (!t.confirmed)
        blockers.push(
          "Confirm identity, capabilities, privacy, cost and actual access in Discord and the dashboard.",
        );
    }
  }
  if (j === "trap" && method !== "Manual")
    blockers.push(
      "Private alert delivery and non-punitive behavior require an independent practice test. Keep this feature off.",
    );
  if (
    method === "Installed" &&
    (old || provider?.job !== j || provider.rating !== "Tested")
  )
    blockers.push(
      "No current practice result for this service and job. Review it independently before relying on it.",
    );
  if (!manual && method !== "Discord") {
    if (!h.web && provider?.name === "Captcha.bot")
      blockers.push("External verification is off. Choose staff approval.");
    if (!h.paid) notes.push("Free only. Stop at any payment prompt.");
    if (h.accessible)
      notes.push(
        "Test a keyboard-friendly staff route without images, external pages or DMs.",
      );
  }
  const steps =
    !old &&
    !matches.some((r) => BigInt(r.permissions) & 8n) &&
    provider?.job === j &&
    (!needsSite || h.web)
      ? practice(provider) + " " + provider.steps
      : undefined;
  if (!old && method === "Research" && candidate?.name === "Dyno")
    notes.push(
      "Check Server Settings → Integrations first. A bot with no requested powers can be installed without a managed role. Confirm the invitation application ID at dyno.gg. Decline Administrator for a greeting.",
    );
  if (
    !old &&
    h.web &&
    method === "Research" &&
    candidate?.name === "Captcha.bot"
  )
    notes.push(
      "Start from the official Getting Started page. Decline extra powers. If the service requires them use staff approval.",
    );
  const prepared = !blockers.length;
  const stamp = JSON.stringify([
    reviewed,
    s.id,
    method,
    bot?.id,
    room?.id,
    role?.id,
    ...(t.category ? [t.category] : []),
    t.responsible,
  ]);
  const configured = prepared && stamp === t.configured;
  return {
    j,
    title,
    service,
    method,
    active,
    t,
    blockers,
    notes,
    instructions: manual
      ? "Have staff handle this request privately. Do not ask for personal proof."
      : instructions,
    test,
    undo,
    room: needRoom ? room : undefined,
    role: needRole ? role : undefined,
    bot,
    provider,
    steps,
    prepared,
    canRecordTicket,
    stamp,
    configured,
    tested: configured && stamp === t.tested,
    checked: prepared && !manual,
  };
}
export function rows(p: Project) {
  const s = source(p),
    h = choices(p);
  return keys.map((j) => worksheet(s, h, j));
}
