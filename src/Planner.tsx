import { JobChoices } from "./Bots";
import { choices as serviceChoices } from "./handoff";
import React, { useState } from "react";
import { Picker, toggle } from "./controls";
import {
  initial,
  activities,
  enabled,
  templates,
  memberships,
  membershipHelp,
  outline,
  recommendation,
  selectActivity,
  type Design,
  type Activity,
} from "./design";
import { buildDraft, order, roleNames } from "./templates";
import { onboardingStatus, type Project } from "./model";
import {
  addEntrance,
  bindRole,
  binding,
  checkEntrance,
  configure,
  redesign,
} from "./layout";
import type { Props } from "./Guided";

type Form = { d: Design; save: (d: Design) => void; existing?: boolean };
const choices = (labels: string[]) =>
  labels.map((name) => ({ name, id: name }));
function Starting({ d, save }: Form) {
  const first = d.templates[0];
  return (
    <>
      <Picker
        label="Starting template"
        value={first}
        items={choices(Object.keys(templates))}
        change={(x) =>
          save({
            ...d,
            templates: [x],
            extras: [],
            omit: [],
            announcements: "Ask",
          })
        }
      />
      <p>
        Choose the closest match. Custom Server starts with the basics. Changing
        the starting template resets activity choices.
      </p>
      <details>
        <summary>Combine templates · {d.templates.length} selected</summary>
        {Object.keys(templates)
          .filter((t) => t !== first && t !== "Custom Server")
          .map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                checked={d.templates.includes(t)}
                onChange={() =>
                  save({
                    ...d,
                    templates: toggle(d.templates, t),
                    announcements: "Ask",
                  })
                }
              />
              {t}
            </label>
          ))}
      </details>
      <p>
        Included ·{" "}
        {enabled(d)
          .map((k) => activities[k])
          .join(", ") || "Basic rooms only"}
        .
      </p>
    </>
  );
}
function Membership({ d, save, existing }: Form) {
  const recommended = recommendation(d);
  function suggest(change: Partial<Design>) {
    const next = { ...d, ...change };
    save({ ...next, membership: recommendation(next) });
  }
  return (
    <>
      <Picker
        label="Who should chat before verification?"
        value={d.publicChat}
        items={choices(["Everyone", "Lobby only", "Members only"])}
        change={(v) => suggest({ publicChat: v as Design["publicChat"] })}
      />
      <label>
        <input
          type="checkbox"
          checked={d.verification}
          onChange={(e) => suggest({ verification: e.target.checked })}
        />
        I want an automatic verification check
      </label>
      <label>
        <input
          type="checkbox"
          checked={d.staff}
          onChange={(e) => suggest({ staff: e.target.checked })}
        />
        Trusted staff can help with approvals and moderation
      </label>
      <p>
        Suggested · <b>{recommended}</b>. {membershipHelp[recommended]} Changing
        an answer updates the suggestion. You can choose another plan below.
      </p>
      <Picker
        label="Membership choice"
        value={d.membership}
        items={choices(memberships)}
        change={(v) => save({ ...d, membership: v as Design["membership"] })}
      />
      <p>{membershipHelp[d.membership]}</p>
      <details>
        <summary>Compare all four options</summary>
        {memberships.map((m) => (
          <p key={m}>
            <b>{m}</b> · {membershipHelp[m]}
          </p>
        ))}
      </details>
      <label>
        <input
          type="checkbox"
          disabled={existing}
          checked={d.onboarding}
          onChange={(e) => save({ ...d, onboarding: e.target.checked })}
        />
        Use Community Onboarding
      </label>
      <p>
        On a Community server, people can choose interests and rooms as they
        join. Standard setup needs seven defaults, five where everyone can see
        and chat. Advanced mode also counts questions.
      </p>
      {existing ? (
        <p>Keep existing onboarding. Review its defaults in Discord.</p>
      ) : d.onboarding ? (
        <p className="warn">
          Five new welcome chats will be public, even with private membership.
          Only #rules and #welcome have separate posting rules. Turn this off
          for a quiet entrance.
        </p>
      ) : (
        <p>
          Without onboarding, the entrance stays read-only. Hybrid adds a
          separate public lobby.
        </p>
      )}
    </>
  );
}
function Features({ d, save }: Form) {
  const active = enabled(d);
  return (
    <>
      <details>
        <summary>
          Customize activities and services · {active.length} selected
        </summary>
        {(Object.keys(activities) as Activity[]).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={active.includes(k)}
              onChange={(e) =>
                save({
                  ...selectActivity(d, k, e.target.checked),
                  announcements: "Ask",
                })
              }
            />
            {activities[k]}
          </label>
        ))}
      </details>
      <p>{active.map((k) => activities[k]).join(" · ") || "Just the basics"}</p>
      {active.includes("events") && (
        <label>
          <input
            type="checkbox"
            checked={d.privateEvents}
            onChange={(e) =>
              save({
                ...d,
                privateEvents: e.target.checked,
                announcements: "Ask",
              })
            }
          />
          Keep events and their announcements private
        </label>
      )}
      <Picker
        label="How strict should moderation be?"
        value={d.moderation}
        items={choices(["Relaxed", "Balanced", "Strict"])}
        change={(v) => save({ ...d, moderation: v as Design["moderation"] })}
      />
      <label>
        <input
          type="checkbox"
          checked={d.alerts}
          onChange={(e) => save({ ...d, alerts: e.target.checked })}
        />
        Prepare a private room for AutoMod alerts
      </label>
    </>
  );
}
function Decision({ d, save }: Form) {
  const plan = outline(d);
  return plan.separate ? (
    <p>
      Private event notices stay separate from stream alerts because the
      audiences differ.
    </p>
  ) : plan.ask ? (
    <fieldset>
      <legend>One announcement room or two?</legend>
      <p>
        Both feeds have the same readers and posting rules. Sharing reduces
        clutter. Separate rooms let people mute just one feed.
      </p>
      <Picker
        label="Stream and event announcements"
        value={d.announcements}
        change={(v) =>
          save({ ...d, announcements: v as Design["announcements"] })
        }
        items={[
          { id: "Ask", name: "Choose before continuing…" },
          { id: "Separate", name: "Separate rooms" },
          { id: "Share", name: "Share #announcements" },
        ]}
      />
    </fieldset>
  ) : null;
}
export function Summary({ d }: { d: Design }) {
  const plan = outline(d);
  const merged = plan.spaces.filter((x) => x.sources.length > 1);
  return (
    <>
      <h3>Preview the proposed layout</h3>
      <p>
        {d.templates.join(" + ")} · {d.membership} · {d.moderation} moderation
      </p>
      <p>
        {new Set(plan.spaces.map((x) => x.category)).size} categories ·{" "}
        {plan.spaces.length} rooms · {plan.roleKeys.length} roles above
        @everyone
      </p>
      {plan.unresolved && (
        <p className="warn">
          This preview shows two rooms until you choose how to handle
          announcements.
        </p>
      )}
      {merged.length > 0 && (
        <article>
          <b>Combined once</b>
          <p>
            One membership plan and one set of moderation rules cover these
            templates. Each matching role and category policy appears once.
          </p>
          {merged.map((x) => (
            <p key={x.name}>
              #{x.name} · {x.sources.join(" + ")}
            </p>
          ))}
        </article>
      )}
      {plan.roleKeys.includes("Subscriber") &&
        plan.roleKeys.includes("GuildLead") && (
          <p>
            Subscriber and Guild Lead have different access. Their discussions
            stay in separate categories.
          </p>
        )}
      <p>
        Suggested role order, highest first ·{" "}
        {[
          ...order
            .filter((k) => plan.roleKeys.includes(k))
            .map((k) => roleNames[k]),
          "@everyone",
        ].join(" → ")}
        . Give staff Member too if they need member chat. Role order alone never
        opens a room. The Moderator role opens staff rooms. Review moderation
        powers separately.
      </p>
      <div className="template-list">
        {[...new Set(plan.spaces.map((x) => x.category))].map((cat) => (
          <article key={cat}>
            <b>{cat}</b>
            {plan.spaces
              .filter((x) => x.category === cat)
              .map((x) => (
                <p key={x.name}>
                  {x.mode === "voice" ? "Voice · " : "#"}
                  {x.name} ·{" "}
                  {roleNames[x.audience] ??
                    (x.audience === "everyone" ? "Everyone" : "Owner")}{" "}
                  ·{" "}
                  {x.mode === "read"
                    ? "read only"
                    : x.mode === "voice"
                      ? "talk"
                      : "chat"}
                </p>
              ))}
          </article>
        ))}
      </div>
      <details open>
        <summary>Safety and services to set up</summary>
        <ul>
          {plan.advice.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p>
          These are suggestions. Nothing is installed or published.
          Administrators can still enter private rooms.
        </p>
      </details>
    </>
  );
}
export function Planner({
  start,
  disabled,
}: {
  start: (x: Project) => void;
  disabled: boolean;
}) {
  const [name, title] = useState("My community"),
    [d, save] = useState(() => initial()),
    [step, show] = useState(0);
  const form = { d, save },
    plan = outline(d);
  const draft =
    step === 3 && !plan.unresolved && name.trim()
      ? buildDraft(name, d)
      : undefined;
  const [selection, select] = useState<Project["handoff"]>();
  if (draft) draft.handoff = selection ?? serviceChoices(draft);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const moving = React.useRef(false);
  React.useLayoutEffect(() => {
    if (moving.current) heading.current?.focus();
    moving.current = false;
  }, [step]);
  function move(i: number) {
    if (i < 3) select(undefined);
    moving.current = true;
    show(i);
  }
  return (
    <section className="planner">
      <b>01 / Start fresh · Step {step + 1} of 4</b>
      <h2 ref={heading} tabIndex={-1}>
        {
          [
            "Plan a server",
            "Welcome new members",
            "Choose activities and safety",
            "Review your draft",
          ][step]
        }
      </h2>
      {step === 0 && (
        <>
          <label>
            Server name{" "}
            <input
              value={name}
              maxLength={100}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <Starting {...form} />
        </>
      )}
      {step === 1 && <Membership {...form} />}
      {step === 2 && (
        <>
          <Features {...form} />
          <Decision {...form} />
        </>
      )}
      {step === 3 && (
        <>
          <Decision {...form} />
          <Summary d={d} />
          {draft?.handoff && (
            <details>
              <summary>What should keep working after setup?</summary>
              <p>
                Choose the jobs now. Use Bot guides in your draft for exact
                rooms and providers. Going back resets these suggestions.
              </p>
              <JobChoices
                h={draft.handoff}
                s={draft.draft}
                update={(fn) => {
                  const next = structuredClone(draft.handoff!);
                  fn(next);
                  select(next);
                }}
              />
            </details>
          )}
          {draft?.draft.onboarding && (
            <p>{onboardingStatus(draft.draft).message}</p>
          )}
          <p>
            Build a local plan, then customize it in Visual editor. No Discord
            connection is needed.
          </p>
        </>
      )}
      <div className="row">
        {step > 0 && <button onClick={() => move(step - 1)}>Back</button>}
        {step < 3 ? (
          <button
            className="primary"
            disabled={!name.trim() || (step === 2 && plan.unresolved)}
            onClick={() => move(step + 1)}
          >
            {
              ["Choose membership", "Choose activities", "Preview my plan"][
                step
              ]
            }
          </button>
        ) : (
          <button
            className="primary"
            disabled={
              disabled ||
              !draft ||
              (d.onboarding && !onboardingStatus(draft.draft).ready)
            }
            onClick={() => draft && start(draft)}
          >
            Build my draft
          </button>
        )}
      </div>
    </section>
  );
}
export function Redesign({ p, edit }: Props) {
  const d = redesign(p),
    plan = outline(d),
    s = p.draft;
  const form = {
    d,
    existing: s.onboarding,
    save: (next: Design) =>
      edit((x) => {
        configure(x, {
          design: next,
          template: next.templates[0],
          done: [],
          skipped: [],
        });
        if (next.membership !== d.membership) x.membership = next.membership;
        if (next.moderation !== d.moderation) x.profile = next.moderation;
      }),
  };
  return (
    <fieldset>
      <legend>Design a layout</legend>
      <Starting {...form} />
      <details>
        <summary>Membership and onboarding · {d.membership}</summary>
        <Membership {...form} />
      </details>
      <Features {...form} />
      <Decision {...form} />
      <details>
        <summary>Review rooms, roles and services</summary>
        <Summary d={d} />
      </details>
      {!plan.unresolved && (
        <>
          <p>
            Match each role or create a new one. A matching name alone does not
            prove who holds a role. Existing roles keep their powers and
            position. New roles start without server powers. Review their order
            and assignments before use.
          </p>
          {order
            .filter((k) => plan.roleKeys.includes(k))
            .map((k) => (
              <Picker
                key={k}
                label={"Role for " + roleNames[k]}
                value={binding(p, k) ?? ""}
                change={(v) => edit((x) => bindRole(x, k, v))}
                items={[
                  { id: "", name: "Choose a role…" },
                  {
                    id: "create",
                    name: "Create a new " + roleNames[k] + " role",
                  },
                  ...s.roles
                    .filter(
                      (r) =>
                        r.id !== s.id &&
                        !r.managed &&
                        !(BigInt(r.permissions) & 8n) &&
                        !plan.roleKeys.some(
                          (key) => key !== k && binding(p, key) === r.id,
                        ),
                    )
                    .map((r) => ({
                      id: r.id,
                      name: r.name + " · rank " + r.position,
                    })),
                ]}
              />
            ))}
          {plan.roleKeys
            .filter((k) => !binding(p, k))
            .map((k) => (
              <p key={k} className="warn">
                Waiting for {roleNames[k]} ·{" "}
                {plan.spaces
                  .filter((x) => x.audience === k)
                  .map((x) => "#" + x.name)
                  .join(", ")}
              </p>
            ))}
          {d.onboarding && !s.onboarding && checkEntrance(s) && (
            <p className="warn">
              We found older defaults or missing information. Check onboarding
              in Discord before planning a new entrance.
            </p>
          )}
          {d.onboarding && !s.onboarding && !checkEntrance(s) && (
            <article>
              <p>
                Create seven empty welcome rooms with five public chats.
                Existing rooms and history stay untouched. Confirm Community
                settings in Discord.
              </p>
              <button onClick={() => edit(addEntrance)}>
                Add new onboarding entrance to draft
              </button>
            </article>
          )}
          {s.onboarding && (
            <p>
              {onboardingStatus(s).message} The template skips the welcome area
              to preserve your current setup.
            </p>
          )}
          <p>
            Only accepted additions and moves change your draft. Changing
            answers updates the plan’s membership and moderation notes and
            resets questions. Earlier edits and messages stay in place. Review
            them before use.
          </p>
        </>
      )}
    </fieldset>
  );
}
