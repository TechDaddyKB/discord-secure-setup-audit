import { Baseline } from "./Baseline";
import React, { useState } from "react";
import { onboardingStatus, type Project, type Server } from "./model";
import { known, mask, list } from "./catalog";
import { controls } from "./walkthroughs";
import {
  practiceView,
  staffRole,
  levels,
  filters,
  candidates,
  defaultPrefs,
  suggestion,
  readers,
  proposal,
  describe,
  triggers,
  tryExample,
} from "./protection";
import type { AutoRule, Prefs, Tuning } from "./protection-schema";
import { Picker, toggle } from "./controls";

type Props = {
  p: Project;
  live?: Server;
  busy: boolean;
  canCheck: boolean;
  ready: boolean;
  recheck: () => void;
  edit: (fn: (p: Project) => void) => void;
  go: (tab: string) => void;
};
function check(text: string, on: boolean, fn: () => void) {
  return (
    <label>
      <input type="checkbox" checked={on} onChange={fn} />
      {text}
    </label>
  );
}
function choices(
  label: string,
  items: string[],
  value: number,
  change: (v: number) => void,
) {
  return (
    <Picker
      label={label}
      value={String(value)}
      items={items.map((name, i) => ({ name, id: String(i) }))}
      change={(v) => change(Number(v))}
    />
  );
}
function RuleCard({
  r,
  s,
  prefs,
  profile,
  change,
  select,
}: {
  r: AutoRule;
  s: Server;
  prefs: Prefs;
  profile: string;
  change: (t: Tuning) => void;
  select: () => void;
}) {
  const t =
    prefs.tuning.find((x) => x.id === r.id) ?? suggestion(s, r, profile);
  const edit = (patch: Partial<Tuning>) => change({ ...t, ...patch });
  const [example, tryIt] = useState(
    r.trigger_type === 5
      ? "Event thanks @one @two @three @four @five @six"
      : "The blue lantern is ready",
  );
  const sample = tryExample(t, r.trigger_type, example);
  const current = s.native?.rules?.find((x) => x.id === r.id);
  const heading = triggers[r.trigger_type] ?? "Other trigger";
  let after = "";
  try {
    after = describe(s, proposal(s, prefs, r, t));
  } catch (e) {
    after = e instanceof Error ? e.message : "Review in Discord";
  }
  return (
    <article>
      <h3>
        {heading} · {r.name}
      </h3>
      <p>
        <b>Now</b> ·{" "}
        {current ? describe(s, r) : "Missing. A new rule needs approval."}
      </p>
      {r.actions
        .filter((a) => a.type === 2)
        .map((a, i) => (
          <p key={i}>
            Current readers ·{" "}
            {readers(s, a.metadata.channel_id ?? "", prefs.staff).text}
          </p>
        ))}
      {r.unsupported ? (
        <p>
          Open AutoMod in Discord to check this rule. A setting needs manual
          review.
        </p>
      ) : (
        <>
          {check(
            (current ? "Update " : "Create ") + r.name,
            prefs.selected.includes(r.id),
            select,
          )}
          {check("Enable rule", t.enabled, () => edit({ enabled: !t.enabled }))}
          {r.trigger_type === 5 && (
            <>
              <label>
                Unique mentions allowed
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={t.limit}
                  onChange={(e) =>
                    edit({
                      limit: Math.max(1, Math.min(50, Number(e.target.value))),
                    })
                  }
                />
              </label>
              {check("Detect mention raids", t.raid, () =>
                edit({ raid: !t.raid }),
              )}
            </>
          )}
          {r.trigger_type === 1 && (
            <label>
              Phrases · one per line
              <textarea
                value={t.words.join("\n")}
                onChange={(e) => {
                  const words = e.target.value.split("\n");
                  if (
                    words.length <= 1000 &&
                    words.every((w) => w.length <= 60)
                  )
                    edit({ words });
                }}
              />
            </label>
          )}
          {check("Block matching messages", t.block, () =>
            edit({ block: !t.block }),
          )}
          {check("Alert staff", t.alert, () => edit({ alert: !t.alert }))}
          {t.alert && (
            <>
              <Picker
                label="Alert destination"
                value={t.channel}
                items={[
                  { id: "", name: "Choose a private room" },
                  ...s.rooms
                    .filter((c) => c.type === 0)
                    .map((c) => ({ id: c.id, name: "#" + c.name })),
                ]}
                change={(channel) => edit({ channel })}
              />
              <p className="warn">{readers(s, t.channel, prefs.staff).text}</p>
            </>
          )}
          {[1, 5].includes(r.trigger_type) && (
            <details>
              <summary>Optional automatic timeout</summary>
              <p>
                Discord can silence a member by mistake. Leave this at zero for
                no timeout. Any active timeout needs separate approval.
              </p>
              <label>
                Seconds to silence
                <input
                  type="number"
                  min={0}
                  max={2419200}
                  value={t.seconds}
                  onChange={(e) =>
                    edit({
                      seconds: Math.max(
                        0,
                        Math.min(2419200, Math.trunc(Number(e.target.value))),
                      ),
                    })
                  }
                />
              </label>
            </details>
          )}
          <p>
            <b>Proposed</b> · {after}
          </p>
          {sample !== undefined && (
            <details>
              <summary>Try a harmless example</summary>
              <label>
                Practice message
                <input
                  value={example}
                  onChange={(e) => tryIt(e.target.value)}
                />
              </label>
              <p>
                {sample ? "Possible match" : "No simple match"} · Offline
                estimate only. Try an event thank-you with several different
                @names or a harmless phrase. Check for mistaken matches. Discord
                handles real mentions, allowed phrases, patterns and raid
                detection.
              </p>
            </details>
          )}
        </>
      )}
    </article>
  );
}
export function Protections({
  p,
  live,
  edit,
  go,
  busy,
  canCheck,
  ready,
  recheck,
}: Props) {
  const sample = p.mode === "Review" && p.base.id === "everyone";
  const s = sample
    ? practiceView(p.base)
    : live?.id === p.base.id
      ? live
      : p.base;
  const n = s.native,
    prefs = defaultPrefs(p);
  const update = (patch: Partial<Prefs>) =>
    edit((x) => {
      x.defense = { ...prefs, ...patch };
    });
  const choose = (id: string) =>
    update({ selected: toggle(prefs.selected, id) });
  const rules = candidates(s);
  const locked = p.mode === "Check Only";
  return (
    <section className="planner protections">
      <b>DISCORD SAFETY · OWNER CHECKLIST</b>
      <h2>Review your protections</h2>
      {locked && !p.review && <Baseline server={s} />}
      <p>
        {sample
          ? "Fictional example. Try the Club reminders rule below. No Discord connection or changes."
          : locked
            ? "Check Only. Explore possible changes here without applying them."
            : ready
              ? "Migration visit. Choices stay in your draft until you approve the exact preview."
              : "Review first. Real changes require a separate migration visit in Project."}
      </p>
      <p>
        {sample
          ? "Try trusting Moderator, then choose #staff-chat for alerts. Compare it with #general."
          : n
            ? canCheck && live
              ? "Checked during this visit. Check again after making changes in Discord."
              : "Saved results. Live settings may have changed."
            : "No Discord inventory yet. Use the steps below or scan a server you own."}
      </p>
      {!sample && (
        <button
          disabled={busy}
          onClick={canCheck ? recheck : () => go("Project")}
        >
          {canCheck ? "Check again" : "Open Project to check again"}
        </button>
      )}
      <button onClick={() => document.getElementById("automod")?.focus()}>
        Jump to AutoMod
      </button>
      <fieldset disabled={busy}>
        <legend>1. Check each safeguard</legend>
        {controls(s).map(([id, title, status, risk, path, guide]) => (
          <article key={id}>
            <h3>{title}</h3>
            <p>
              <b>
                {status === undefined
                  ? "Unknown"
                  : sample
                    ? "Example"
                    : canCheck && live
                      ? "Verified in scan"
                      : "Last scan"}
              </b>
              {status !== undefined
                ? " · " + status
                : " · Check manually in Discord."}
            </p>
            <p>{risk}</p>
            <details>
              <summary>Walk me through it · {title}</summary>
              <div className="steps" aria-label="Illustrated settings path">
                {["Server Settings", ...path.split(" → ")].map((x, i) => (
                  <span key={i}>
                    <b>{i + 1}</b> {x}
                  </span>
                ))}
              </div>
              <p>{guide}</p>
              <p>
                Take note of the original value before changing it. Save and
                check again. If the menu is missing, use Discord on desktop as
                the server owner and check Community requirements.
              </p>
              {check(
                "Owner-confirmed · I checked " + title + " myself",
                prefs.confirmed.includes(id),
                () => update({ confirmed: toggle(prefs.confirmed, id) }),
              )}
            </details>
            {prefs.confirmed.includes(id) && (
              <small>
                Owner-confirmed separately. This does not replace a Discord
                check.
              </small>
            )}
            {(id === "verification" || id === "media") &&
              n?.[id] !== undefined && (
                <>
                  {choices(
                    "Proposed " + title,
                    id === "media" ? filters : levels,
                    prefs[id] ?? Math.max(n[id]!, 2),
                    (v) => update({ [id]: v }),
                  )}
                  {check("Include " + title, prefs.selected.includes(id), () =>
                    choose(id),
                  )}
                </>
              )}
            {id === "invites" &&
              n?.features &&
              check(
                n.features.includes("INVITES_DISABLED")
                  ? "Resume invites · old links can work again"
                  : "Pause invites · stops new arrivals until reopened",
                prefs.selected.includes("pause"),
                () => choose("pause"),
              )}
            {id === "raid" && n?.community && n.raidAlerts !== undefined && (
              <>
                {check(
                  "Route and enable raid alerts",
                  prefs.selected.includes("raid"),
                  () => choose("raid"),
                )}
                <Picker
                  label="Private safety alerts room"
                  items={[
                    { name: "Choose a private room", id: "" },
                    ...s.rooms
                      .filter((c) => c.type === 0)
                      .map((c) => ({ name: "#" + c.name, id: c.id })),
                  ]}
                  value={prefs.destination ?? ""}
                  change={(destination) =>
                    update({ destination: destination || undefined })
                  }
                />
                {prefs.destination && (
                  <p className="warn">
                    {readers(s, prefs.destination, prefs.staff).text}
                  </p>
                )}
              </>
            )}
            {id === "onboarding" &&
              n?.community &&
              n.onboardingKnown &&
              !s.onboarding &&
              onboardingStatus({ ...s, onboarding: true }).ready &&
              check(
                "Enable existing questions and defaults",
                prefs.selected.includes(id),
                () => choose(id),
              )}
            {!locked && ["external", "invites", "hooks"].includes(id) && (
              <RoleFix
                p={p}
                edit={edit}
                go={go}
                bit={id === "external" ? 50 : id === "hooks" ? 29 : 0}
              />
            )}
            {["external", "bots", "hooks", "invites"].includes(id) && (
              <button onClick={() => go("Visual editor")}>
                Review role and category permissions
              </button>
            )}
          </article>
        ))}
      </fieldset>
      <fieldset disabled={busy}>
        <legend id="automod" tabIndex={-1}>
          2. Choose an AutoMod starting point
        </legend>
        <Picker
          label="Enforcement profile"
          items={["Relaxed", "Balanced", "Strict"].map((name) => ({
            name,
            id: name,
          }))}
          value={p.profile}
          change={(v) =>
            edit((x) => {
              x.profile = v;
              x.defense = { ...prefs, tuning: [], selected: [] };
            })
          }
        />
        <p>
          Balanced is recommended. It blocks clear spam and excessive mentions
          and sends uncertain phrases to staff. Relaxed favors alerts. Strict
          blocks more matches. Switching profiles resets your proposed actions
          and selections. It never adds a timeout.
        </p>
        <p>
          Check for overlap with moderation bots. A second blocker may punish
          twice. Review every exemption. Anyone who can get a skipped role can
          avoid that rule.
        </p>
        <details>
          <summary>Trusted staff and alert readers</summary>
          <p>
            Alerts can copy message content. Only roles with moderation or
            management powers are eligible. Confirm only staff roles you
            control, including trusted administrators and their bots. Never
            choose self-selected or ordinary member roles. Use a private synced
            room.
          </p>
          {s.roles
            .filter((r) => staffRole(s, r.id))
            .map((r) => (
              <React.Fragment key={r.id}>
                {check(
                  "Trust " + r.name + " to read alerts",
                  prefs.staff.includes(r.id),
                  () => update({ staff: toggle(prefs.staff, r.id) }),
                )}
              </React.Fragment>
            ))}
        </details>
        {!n?.rules && (
          <p>
            Rule list unknown. Check Manage Server permission and scan again. No
            rules will be created from missing data.
          </p>
        )}
        {n?.rules && (
          <p>
            Use each checkbox to choose what to update. Disable a rule only if
            staff can cover the gap. Existing timeout settings are shown
            separately.
          </p>
        )}
        {rules.map((r) => (
          <RuleCard
            key={r.id}
            s={s}
            r={r}
            prefs={prefs}
            profile={p.profile}
            select={() => choose(r.id)}
            change={(t) =>
              update({
                tuning: [...prefs.tuning.filter((x) => x.id !== t.id), t],
              })
            }
          />
        ))}
      </fieldset>
      <h3>3. Review before applying</h3>
      <p>
        {prefs.selected.length} selected. A security preview is separate from a
        layout migration. Check the exact actions and who can read alerts before
        approval.
      </p>
      {!locked && !sample && (
        <button
          className="primary"
          disabled={busy || !prefs.selected.length || !ready}
          onClick={() => go("Migrate")}
        >
          Fix it for me · review in Migrate
        </button>
      )}
      {!ready && !sample && (
        <p>
          Check Only and offline plans cannot apply fixes. Start a migration
          visit with a deep scan from a saved owner project to continue.
        </p>
      )}
    </section>
  );
}

function RoleFix({
  p,
  edit,
  go,
  bit,
}: Pick<Props, "p" | "edit" | "go"> & { bit: number }) {
  const [role, set] = useState("");
  const flag = mask(bit);
  const eligible = p.draft.roles.filter(
    (r) =>
      !r.managed &&
      BigInt(r.permissions) & flag &&
      !(BigInt(r.permissions) & (~known | 8n)),
  );
  if (!eligible.length && !role) return null;
  return (
    <details>
      <summary>Fix it for me · remove a role grant in the draft</summary>
      <p>
        This removes {list(flag)} from one role across the server. Other roles
        and room overrides can still grant it. Review any losses in Compare and
        apply layout changes separately in Migrate. Managed, administrator and
        unfamiliar roles need manual review.
      </p>
      <Picker
        label={"Remove " + list(flag) + " from"}
        value={role}
        items={[{ id: "", name: "Choose a role" }, ...eligible]}
        change={set}
      />
      <button
        disabled={!eligible.some((r) => r.id === role)}
        onClick={() =>
          edit((x) => {
            const r = x.draft.roles.find((r) => r.id === role)!;
            r.permissions = String(BigInt(r.permissions) & ~flag);
          })
        }
      >
        Remove grant in draft
      </button>
      {role && !eligible.some((r) => r.id === role) && (
        <button onClick={() => go("Compare")}>Check proposed removal</button>
      )}
    </details>
  );
}
