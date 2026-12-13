// A role-specific edit on one existing exception. Never replace the complete
// overwrite array, which can contain private ticket participants.
import {
  changeRule,
  follows,
  rules,
  view,
  type Project,
  type Server,
} from "../src/model";
import { gaps } from "../src/permissions";
import { options, type Options } from "../src/migration";
import type { Library } from "../src/catalog";
import { settings } from "../src/transfer";
import {
  blank,
  equalRole,
  equalRoom,
  essential,
  role,
  room,
  step,
  validate,
} from "./plan";

export function repair(p: Project, live: Server, o: Options, lib: Library) {
  const id = o.exceptionRoom,
    grant = o.exceptionRole;
  const c = room(live, id),
    r = role(live, grant);
  if (
    p.review ||
    p.mode !== "Review" ||
    p.base.id !== live.id ||
    p.draft.id !== live.id ||
    !c ||
    !r ||
    c.type !== 0 ||
    !c.parent_id ||
    follows(p.draft, c)?.policy !== "bot" ||
    r.managed ||
    /^(staff|moderator|admin(istrator)?)$/i.test(r.name) ||
    role(p.draft, grant)?.purpose.some((x) => /staff|moderat|admin/i.test(x)) ||
    !live.members?.some((m) => m.owner) ||
    !live.threads ||
    live.threads.some((t) => t.parent === id) ||
    essential(r, o.protected) ||
    live.defaults.includes(id) ||
    live.native?.answerRooms?.includes(id) ||
    (live.native?.community && !live.native.onboardingKnown) ||
    (p.layout?.strategy === "Custom Scope" &&
      !p.layout.selected.includes("room:" + id))
  )
    throw Error(
      "Choose one existing bot-managed text room in scope and a non-staff role outside onboarding.",
    );
  const cat = follows(live, c);
  if (
    !cat ||
    rules(cat) === rules(c) ||
    gaps(live, c).length ||
    gaps(live, cat).length ||
    c.permission_overwrites.some(
      (x) => x.type && !live.members?.some((m) => m.ref === x.id),
    ) ||
    !c.permission_overwrites.some(
      (x) => !x.type && x.id === grant && BigInt(x.allow) & view,
    )
  )
    throw Error(
      "Check this exception, personal access and the specific View Channel grant first.",
    );
  for (const s of [p.base, p.draft]) {
    if (
      !equalRoom(c, room(s, id)) ||
      !equalRoom(cat, room(s, cat.id)) ||
      s.roles.length !== live.roles.length ||
      live.roles.some((a) => !equalRole(a, role(s, a.id)))
    )
      throw Error("Resolve room or role changes in Compare first.");
  }
  const run = blank(
    live,
    options.parse({ protected: o.protected }),
    lib,
    "Security",
  );
  const next = structuredClone(c);
  changeRule(next, r.id, view, "Deny");
  if (rules(next) === rules(cat))
    throw Error(
      "This would sync a managed room. Review the service settings instead.",
    );
  run.target = settings(live);
  Object.assign(room(run.target, id)!, next);
  run.steps.push(
    step(
      "Block View Channel for " +
        r.name +
        " (" +
        grant +
        ") in #" +
        c.name +
        " (" +
        id +
        ")",
      "Change",
      {
        exceptionRole: grant,
        beforeRooms: [structuredClone(c)],
        rooms: [next],
      },
    ),
  );
  run.risks = true;
  run.warnings.push(
    "One existing room only. Another role or personal grant can still allow access. Check the bot’s template separately, then create a test ticket and rescan.",
  );
  validate(run, live);
  return run;
}
