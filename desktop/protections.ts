import type { Project, Server } from "../src/model";
import {
  fixes,
  label,
  readers,
  defaultPrefs,
  timeout,
} from "../src/protection";
import type { Fix } from "../src/protection-schema";
import { options } from "../src/migration";
import type { Library } from "../src/catalog";
import { blank, hash, simulate, step } from "./plan";
import type { Request } from "./discord";

export function protectedPlan(p: Project, s: Server, lib: Library) {
  if (
    p.mode !== "Review" ||
    p.review ||
    s.id !== p.base.id ||
    s.id !== p.draft.id
  )
    throw Error("Use a saved owner project for this server.");
  const prefs = defaultPrefs(p);
  if (hash(p.base.native ?? null) !== hash(s.native ?? null))
    throw Error(
      "Security settings changed. Check again before preparing the plan.",
    );
  const run = blank(s, options.parse({}), lib, "Security");
  run.protected = prefs.staff.filter(
    (id) => s.roles.some((r) => r.id === id) && id !== s.id,
  );
  run.risks = true;
  for (const f of fixes(s, prefs, p.profile)) {
    const create = f.kind === "rule" && !f.before;
    const change = step(
      f.kind === "rule"
        ? (create ? "Create rule · " : "Update rule · ") + f.after.name
        : "Update " + f.kind,
      "Change",
      { fix: f, create },
    );
    run.steps.push(change);
    run.details.push(label(s, f));
    if (f.kind === "access") {
      run.warnings.push(
        "Pausing invites also stops legitimate invitations. Reopening lets old links work again. Check the responder room before enabling raid alerts.",
      );
      if (f.after.room)
        run.details.push(readers(s, f.after.room, prefs.staff).text);
    } else if (f.kind === "rule") {
      for (const a of f.after.actions)
        if (a.type === 2)
          run.details.push(
            readers(s, a.metadata.channel_id!, prefs.staff).text,
          );
    } else if (f.kind === "verification")
      run.warnings.push(
        "Higher checks may delay newcomers. Lower checks may admit more spam.",
      );
    else if (f.kind === "media")
      run.warnings.push(
        "More filtering may hide legitimate uploads. Less filtering leaves more media unchecked.",
      );
    else
      run.warnings.push(
        "New arrivals see the existing default rooms and questions. Check every answer and role in Discord first.",
      );
    simulate(run.target, change);
  }
  if (!run.steps.length)
    throw Error(
      "No changes needed. Choose settings or check the saved values.",
    );
  if (run.steps.some((x) => x.fix?.kind === "rule"))
    run.warnings.push(
      "Blocks can stop legitimate conversations. Alerts can copy messages into staff rooms. Review exemptions and other moderation bots first.",
    );
  if (run.steps.some((x) => timeout(x.fix)))
    run.warnings.push(
      "Automatic timeouts can silence innocent members. They need separate approval.",
    );
  return run;
}
export function reverseFix(
  f: Fix,
  s: Server,
  staff: string[],
): Fix | undefined {
  if (!s.native) return;
  if (f.kind === "access") {
    if (
      hash({ features: s.native.features, room: s.native.raidAlerts }) !==
      hash(f.after)
    )
      return;
    if (
      f.before.room &&
      !f.before.features.includes("RAID_ALERTS_DISABLED") &&
      !readers(s, f.before.room, staff).safe
    )
      return;
    return { kind: "access", before: f.after, after: f.before };
  }
  if (f.kind === "rule") {
    const original = f.before;
    if (
      !original ||
      hash(s.native.rules?.find((x) => x.id === original.id) ?? null) !==
        hash(f.after)
    )
      return;
    if (
      original.actions.some(
        (x) => x.type === 2 && !readers(s, x.metadata.channel_id!, staff).safe,
      )
    )
      return;
    return { kind: "rule", after: original, before: f.after };
  }
  if (f.kind === "onboarding") {
    if (s.onboarding === f.after)
      return { kind: f.kind, before: f.after, after: f.before };
  } else if (s.native[f.kind] === f.after)
    return { kind: f.kind, before: f.after, after: f.before };
}
export async function writeFix(
  api: Request,
  prefix: string,
  f: Fix,
  reason: string,
) {
  if (f.kind === "access") {
    const patch = {
      ...(hash(f.before.features) !== hash(f.after.features)
        ? { features: f.after.features }
        : {}),
      ...(f.before.room !== f.after.room
        ? { safety_alerts_channel_id: f.after.room }
        : {}),
    };
    return api(prefix, "PATCH", patch, reason);
  }
  if (f.kind === "onboarding")
    return api(prefix + "/onboarding", "PUT", { enabled: f.after }, reason);
  if (f.kind !== "rule")
    return api(
      prefix,
      "PATCH",
      {
        [f.kind === "verification"
          ? "verification_level"
          : "explicit_content_filter"]: f.after,
      },
      reason,
    );
  const path = prefix + "/auto-moderation/rules";
  const r = f.after;
  const body = {
    enabled: r.enabled,
    actions: r.actions,
    ...([1, 5].includes(r.trigger_type) &&
    (!f.before || hash(f.before.trigger_metadata) !== hash(r.trigger_metadata))
      ? { trigger_metadata: r.trigger_metadata }
      : {}),
  };
  if (!f.before)
    return api(
      path,
      "POST",
      {
        ...body,
        exempt_roles: r.exempt_roles,
        exempt_channels: r.exempt_channels,
        name: r.name,
        event_type: r.event_type,
        trigger_type: r.trigger_type,
      },
      reason,
    );
  if (f.before.id !== r.id || !/^\d{16,21}$/.test(r.id))
    throw Error("Check the existing AutoMod rule.");
  // A partial update leaves the owner's unrelated properties, including exemptions, untouched.
  return api(path + "/" + r.id, "PATCH", body, reason);
}
