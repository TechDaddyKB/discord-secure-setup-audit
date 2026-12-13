import React, { useState } from "react";
import { Picker, toggle } from "./controls";
import { follows, strategies, type Project } from "./model";
import { templates } from "./templates";
import { children, effects, setCategory } from "./policy";
import {
  movable,
  addTemplateRoom,
  available,
  categories,
  configure,
  decide,
  desired,
  get,
  impacts,
  place,
  planRoom,
  preferences,
  recommend,
  rooms,
  tasks,
  templatePlacement,
  type Task,
} from "./layout";

export type Props = {
  p: Project;
  edit: (change: (x: Project) => void) => void;
  go: (tab: string) => void;
};
const descriptions = [
  "Keep names and positions. Fix separate rules without moving other rooms.",
  "Group related rooms and check overlapping roles. Keep familiar names and links.",
  "Choose a template and audience. Match existing rooms first, then fill gaps.",
  "Choose just the rooms, categories or shared roles you want to change.",
];
function Selection({ p, edit }: Props) {
  const s = p.draft,
    l = preferences(p);
  function select(key: string) {
    edit((x) => configure(x, { selected: toggle(l.selected, key) }));
  }
  return (
    <fieldset>
      <legend>What can change? · {l.selected.length} selected</legend>
      <p>
        Pick one room to change only that room. A category edit can affect every
        synced child. We’ll ask before including anything else.
      </p>
      <div className="scope-list">
        {[...categories(s), undefined].map((cat) => (
          <div key={cat?.id ?? "loose"}>
            {cat ? (
              <label>
                <input
                  type="checkbox"
                  checked={l.selected.includes("room:" + cat.id)}
                  onChange={() => select("room:" + cat.id)}
                />
                <strong>{cat.name}</strong> · category settings
              </label>
            ) : (
              <b>Uncategorized</b>
            )}
            {rooms(s)
              .filter((c) => follows(s, c)?.id === cat?.id)
              .map((c) => (
                <label className="child" key={c.id}>
                  <input
                    type="checkbox"
                    checked={l.selected.includes("room:" + c.id)}
                    onChange={() => select("room:" + c.id)}
                  />
                  #{c.name}
                </label>
              ))}
          </div>
        ))}
      </div>
      <details>
        <summary>Shared roles and templates</summary>
        {s.roles
          .filter((r) => !r.managed)
          .map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                checked={l.selected.includes("role:" + r.id)}
                onChange={() => select("role:" + r.id)}
              />
              {r.name}
            </label>
          ))}
        {p.presets?.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              checked={l.selected.includes("template:" + t.id)}
              onChange={() => select("template:" + t.id)}
            />
            {t.name}
          </label>
        ))}
      </details>
    </fieldset>
  );
}
function Question({ p, edit, go, task }: Props & { task: Task }) {
  const s = p.draft,
    l = preferences(p),
    c = task.room ? get(s, task.room) : undefined,
    cat = task.category ? get(s, task.category) : undefined;
  const [action, choose] = useState(task.plan ? "suggest" : "keep"),
    [target, pick] = useState(""),
    [audience, setAudience] = useState(
      s.roles.some((r) => r.id === l.audience && !r.managed)
        ? l.audience
        : s.id,
    ),
    [mapping, map] = useState("");
  const options = c
    ? categories(s).filter(
        (x) =>
          available(s, x, c) && !x.permission_overwrites.some((r) => r.type),
      )
    : [];
  const manual = options.find((x) => x.id === target) ?? options[0];
  const plan = c
    ? action === "news"
      ? planRoom(s, c, "news")
      : action === "move" && manual
        ? {
            room: c.id,
            target: manual,
            create: false,
            reason: "Replace this room’s rules with the destination rules.",
          }
        : action === "suggest"
          ? task.plan
          : undefined
    : undefined;
  const planned =
    cat && action === "audience"
      ? desired(s, cat, "verified", audience)
      : undefined;
  const item = task.create,
    newCat = item && templatePlacement(s, item);
  const linked = cat && p.policies?.find((y) => y.id === cat.id)?.template;
  const note = c && plan && !plan.blocked ? impacts(p, c, plan.target) : [];
  const hold =
    plan?.blocked ||
    (c &&
      action === "move" &&
      (!manual || !movable(s, c)) &&
      "Check exceptions in Security audit before moving.");
  return (
    <article>
      <h3>{task.title}</h3>
      <p>{task.why}</p>
      {c && (
        <>
          <Picker
            label="Your choice"
            value={action}
            change={choose}
            items={[
              ...(task.plan
                ? [{ id: "suggest", name: "Use the suggestion" }]
                : []),
              { id: "keep", name: "Keep this room in place" },
              { id: "news", name: "Make only this room read-only" },
              { id: "move", name: "Choose another category" },
            ]}
          />
          {action === "move" && (
            <Picker
              label="Move to"
              value={manual?.id ?? ""}
              items={options}
              change={pick}
            />
          )}
          {plan && !hold && (
            <>
              <strong>
                {plan.create ? "Create " : "Use "}
                {plan.target.name} · sync #{c.name}
              </strong>
              <p>{plan.reason}</p>
              {note.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </>
          )}
          {hold && <p className="warn">{hold} Skip this item to continue.</p>}
        </>
      )}
      {cat && (
        <>
          <Picker
            label="Audience"
            value={action}
            change={choose}
            items={[
              { id: "keep", name: "Keep current access" },
              { id: "audience", name: "Choose who can see and post" },
            ]}
          />
          {planned && (
            <>
              <Picker
                label="Who can participate?"
                value={audience}
                items={s.roles
                  .filter((r) => !r.managed)
                  .map((r) => ({
                    id: r.id,
                    name:
                      r.name === "Member"
                        ? "Verified members · Member"
                        : r.name,
                  }))}
                change={setAudience}
              />
              <p>
                Other roles lose their separate view and posting settings.
                Administrators still have access. Personal exceptions stay in
                place.
              </p>
              <p>
                Synced rooms ·{" "}
                {children(s, cat)
                  .map((y) => "#" + y.name)
                  .join(", ") || "None"}
              </p>
              {linked && (
                <p>This becomes a local adjustment to your linked template.</p>
              )}
              {effects(s, s, cat, planned).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </>
          )}
        </>
      )}
      {item && newCat && (
        <>
          <Picker
            label="Room to use"
            value={mapping}
            change={map}
            items={[
              { id: "", name: "Create #" + item.name },
              ...rooms(s)
                .filter((r) => r.type === item.type && movable(s, r))
                .map((r) => ({ id: r.id, name: "Keep #" + r.name })),
            ]}
          />
          <p>
            {get(s, newCat.id) ? "Use" : "Create"} {newCat.name}.{" "}
            {mapping
              ? "Keep the existing link and history."
              : "Start with an empty room."}
          </p>
          {mapping &&
            impacts(p, get(s, mapping)!, newCat).map((x) => <p key={x}>{x}</p>)}
        </>
      )}
      <div className="row">
        <button
          className="primary"
          disabled={!!hold}
          onClick={() =>
            edit((x) => {
              if (plan) place(x, plan);
              if (item) addTemplateRoom(x, item, mapping);
              if (cat && planned)
                setCategory(
                  x.draft,
                  get(x.draft, cat.id)!,
                  planned.permission_overwrites,
                );
              decide(x, task.key, "done");
            })
          }
        >
          {plan || item || planned ? "Accept in draft" : "Keep as is"}
        </button>
        <button
          onClick={() => {
            if (task.role) go("Security audit");
            else {
              edit((x) =>
                configure(x, { focus: cat?.id ?? (c && follows(s, c)?.id) }),
              );
              go("Visual editor");
            }
          }}
        >
          Adjust
        </button>
        <button onClick={() => edit((x) => decide(x, task.key, "skip"))}>
          Skip this question
        </button>
      </div>
    </article>
  );
}
export function Guided(props: Props) {
  const { p, edit } = props,
    s = p.draft,
    l = preferences(p),
    advice = recommend(p.base);
  const all = tasks(p),
    pending = all.filter(
      (t) => !l.done.includes(t.key) && !l.skipped.includes(t.key),
    );
  const later = all.filter(
    (t) => l.skipped.includes(t.key) || l.done.includes(t.key),
  );
  if (p.mode === "Check Only")
    return (
      <section>
        <h2>Check Only</h2>
        <p>
          Suggested strategy · {advice.strategy}. {advice.reason}
        </p>
        <p>
          Use Compare and Security audit to inspect access. No layout edits are
          enabled.
        </p>
      </section>
    );
  return (
    <section className="planner">
      <b>PLAN YOUR LAYOUT</b>
      <h2>How much would you like to change?</h2>
      <p>
        Recommended · <strong>{advice.strategy}</strong>. {advice.reason}
      </p>
      <Picker
        label="Strategy"
        value={l.strategy}
        items={strategies.map((x) => ({ id: x, name: x }))}
        change={(v) =>
          edit((x) => configure(x, { strategy: v as typeof l.strategy }))
        }
      />
      <p>
        {descriptions[strategies.indexOf(l.strategy)]} Switching strategies
        keeps draft edits. Nothing is deleted.
      </p>
      {l.strategy === strategies[3] && <Selection {...props} />}
      {l.strategy === strategies[2] && (
        <fieldset>
          <legend>Design a layout</legend>
          <Picker
            label="What brings people here?"
            value={l.template}
            items={Object.keys(templates).map((name) => ({ id: name, name }))}
            change={(v) => edit((x) => configure(x, { template: v }))}
          />
          <Picker
            label="Who should join community rooms?"
            value={l.audience}
            items={[
              ...(!s.roles.some((r) => r.id === l.audience && !r.managed)
                ? [{ id: l.audience, name: "Choose a role…" }]
                : []),
              ...s.roles.filter((r) => !r.managed),
            ]}
            change={(v) => edit((x) => configure(x, { audience: v }))}
          />
          <label>
            <input
              type="checkbox"
              checked={l.voice}
              onChange={(e) =>
                edit((x) => configure(x, { voice: e.target.checked }))
              }
            />
            Include a voice lounge
          </label>
          <details>
            <summary>Preview the proposed layout</summary>
            {all
              .filter((t) => t.room || t.create)
              .map((t) => (
                <p key={t.key}>
                  {t.create
                    ? "New #" + t.create.name
                    : "Keep #" + get(s, t.room!)?.name}{" "}
                  →{" "}
                  {t.create?.category ??
                    t.plan?.target.name ??
                    "current category"}
                </p>
              ))}
          </details>
        </fieldset>
      )}
      <p aria-live="polite">
        {pending.length} waiting · {l.skipped.length} skipped · {l.done.length}{" "}
        decided
      </p>
      {pending[0] ? (
        <Question
          {...props}
          key={JSON.stringify([
            pending[0].key,
            l.strategy,
            l.template,
            l.audience,
            l.voice,
          ])}
          task={pending[0]}
        />
      ) : (
        <p>
          {l.strategy === strategies[3] && !l.selected.length
            ? "Choose an area above to begin."
            : "No more questions here. Open Compare to review access and anything on hold."}
        </p>
      )}
      {later.length > 0 && (
        <details>
          <summary>Revisit decisions</summary>
          {later.map((t) => (
            <button
              key={t.key}
              onClick={() => edit((x) => decide(x, t.key, "revisit"))}
            >
              {l.skipped.includes(t.key) ? "Skipped" : "Decided"} · {t.title}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
