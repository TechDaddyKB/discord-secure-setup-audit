import React, { useState } from "react";
import { Settings } from "./Categories";
import { Picker, toggle } from "./controls";
import {
  access,
  changeRule,
  follows,
  history,
  send,
  view,
  type Room,
} from "./model";
import { bit, flags, list } from "./catalog";
import {
  movable as canMove,
  available,
  categories,
  configure,
  decide,
  get,
  inside,
  mismatch,
  place,
  preferences,
  rooms,
} from "./layout";
import { children, effects, setCategory } from "./policy";
import type { Props } from "./Guided";
import { gaps } from "./permissions";

function Add({ edit, p }: Props) {
  const [name, set] = useState(""),
    [role, rename] = useState("");
  if (p.mode === "Check Only") return null;
  return (
    <details>
      <summary>Add categories and roles</summary>
      <label>
        New private category{" "}
        <input
          maxLength={80}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button
        disabled={!name.trim()}
        onClick={() => {
          edit((x) => {
            const cat: Room = {
              id: crypto.randomUUID(),
              type: 4,
              name: name.trim(),
              parent_id: null,
              policy: "ordinary",
              permission_overwrites: [],
            };
            changeRule(cat, x.draft.id, view, "Deny");
            x.draft.rooms.push(cat);
            configure(x, { focus: cat.id });
          });
          set("");
        }}
      >
        Add category
      </button>
      <label>
        New role{" "}
        <input
          maxLength={80}
          value={role}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <button
        disabled={!role.trim()}
        onClick={() => {
          edit((x) =>
            x.draft.roles.push({
              id: crypto.randomUUID(),
              name: role.trim(),
              position: 1,
              managed: false,
              purpose: [],
              permissions: "0",
            }),
          );
          rename("");
        }}
      >
        Add role without extra permissions
      </button>
    </details>
  );
}
export function Editor(
  props: Props & { roles: string[]; pick: (ids: string[]) => void },
) {
  const { p, edit, roles, pick } = props,
    s = p.draft,
    cats = categories(s),
    locked = p.mode === "Check Only",
    l = preferences(p);
  const [over, hover] = useState(""),
    [power, select] = useState("");
  const cat = cats.find((c) => c.id === l.focus) ?? cats[0];
  const role = s.roles.find((r) => r.id === power) ?? s.roles[0];
  const movable = (c: Room) => !locked && canMove(s, c);
  const move = (c: Room, target: Room) => {
    if (!movable(c) || !available(s, target, c)) return;
    edit((x) => {
      place(x, { room: c.id, target, create: false, reason: "Manual move" });
      decide(x, "room:" + c.id, "done");
    });
  };
  return (
    <>
      <div className="row">
        <h2>Rooms and access</h2>
        <b>{l.strategy}</b>
      </div>
      <p>
        Drag a room onto a category or choose Move and sync. Check the preview
        before keeping the change. Synced rooms always use their category’s
        rules.
      </p>
      <Add {...props} />
      <details>
        <summary>Try a combination of roles</summary>
        <p>
          Everyone is included. This estimate leaves out personal rules. Use
          Security audit for individual access.
        </p>
        {s.roles
          .filter((x) => x.id !== s.id)
          .map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                checked={roles.includes(r.id)}
                onChange={() => pick(toggle(roles, r.id))}
              />
              {r.name}
            </label>
          ))}
        {s.members && (
          <p>
            {
              s.members.filter((m) => roles.every((id) => m.roles.includes(id)))
                .length
            }{" "}
            sampled members hold at least these roles.
          </p>
        )}
      </details>
      <div className="workspace">
        <section className="tree">
          <h3>Channels</h3>
          {[...cats, undefined].map((parent) => {
            const items = parent
              ? inside(s, parent)
              : rooms(s).filter((c) => !follows(s, c));
            if (!parent && !items.length) return null;
            return (
              <div
                key={parent?.id ?? "loose"}
                className={over === parent?.id ? "drop" : ""}
                onDragOver={(e) => {
                  if (parent && !locked && parent.policy === "ordinary") {
                    e.preventDefault();
                    hover(parent.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    !(e.relatedTarget instanceof Node) ||
                    !e.currentTarget.contains(e.relatedTarget)
                  )
                    hover("");
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  hover("");
                  const child = get(
                    s,
                    e.dataTransfer.getData("application/x-room"),
                  );
                  if (child && child.type !== 4 && parent) move(child, parent);
                }}
              >
                {parent ? (
                  <button
                    className="branch"
                    aria-pressed={cat?.id === parent.id}
                    onClick={() =>
                      edit((x) => configure(x, { focus: parent.id }))
                    }
                  >
                    {parent.name} · {items.length}
                  </button>
                ) : (
                  <b>Uncategorized</b>
                )}
                {items.map((c) => {
                  const bits = access(s, c, roles);
                  return (
                    <article
                      key={c.id}
                      draggable={movable(c)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("application/x-room", c.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => hover("")}
                    >
                      <strong>#{c.name}</strong>
                      <br />
                      <small>
                        {bits & view
                          ? bits & send
                            ? "Can post"
                            : "Can view"
                          : "Hidden"}
                        {bits & history ? " · History" : ""} ·{" "}
                        {mismatch(s, c)
                          ? "Check rules"
                          : parent?.policy === "ordinary"
                            ? "Synced"
                            : "Exception"}
                      </small>
                      {movable(c) ? (
                        <label>
                          Move and sync{" "}
                          <select
                            aria-label={"Move and sync #" + c.name + " in " + (parent?.name ?? "Uncategorized")}
                            value=""
                            onChange={(e) => {
                              const dest = get(s, e.target.value);
                              if (dest) move(c, dest);
                            }}
                          >
                            <option value="">Choose category…</option>
                            {cats
                              .filter((x) => available(s, x, c))
                              .map((x) => (
                                <option value={x.id} key={x.id}>
                                  {x.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      ) : (
                        !locked && (
                          <small>
                            {" "}
                            · Check onboarding, personal rules, missing data or
                            bot management first.
                          </small>
                        )
                      )}
                    </article>
                  );
                })}
              </div>
            );
          })}
        </section>
        <div className="inspector">
          {cat && (
            <section key={cat.id}>
              <b>CATEGORY SETTINGS</b>
              <h2>{cat.name}</h2>
              <p>
                {children(s, cat).length} synced rooms follow these settings.{" "}
                {p.policies?.find((x) => x.id === cat.id)?.template
                  ? "Linked template · individual edits stay local."
                  : ""}
              </p>
              <label>
                Category rules{" "}
                <select
                  disabled={locked}
                  value={cat.policy}
                  onChange={(e) =>
                    edit(
                      (x) =>
                        (get(x.draft, cat.id)!.policy = e.target
                          .value as Room["policy"]),
                    )
                  }
                >
                  <option value="ordinary">Ordinary · keep rooms synced</option>
                  {s.onboarding &&
                    !cats.some(
                      (y) => y.id !== cat.id && y.policy === "entry",
                    ) && <option value="entry">Welcome · onboarding</option>}
                  <option value="bot">Bot-managed</option>
                </select>
              </label>
              {cat.policy === "ordinary" && !gaps(s, cat).length ? (
                <>
                  <Settings
                    p={p}
                    room={cat}
                    update={(rows) =>
                      edit((x) => {
                        setCategory(x.draft, get(x.draft, cat.id)!, rows);
                        decide(x, "category:" + cat.id, "done");
                      })
                    }
                  />
                  {!locked && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = e.currentTarget,
                          name = String(new FormData(form).get("room")).trim();
                        if (name)
                          edit((x) =>
                            x.draft.rooms.push({
                              ...structuredClone(cat),
                              type: 0,
                              parent_id: cat.id,
                              name,
                              id: crypto.randomUUID(),
                            }),
                          );
                        form.reset();
                      }}
                    >
                      <label>
                        New text room{" "}
                        <input name="room" required maxLength={90} />
                      </label>
                      <button disabled={!available(s, cat)}>
                        Add synced room
                      </button>
                    </form>
                  )}
                </>
              ) : (
                <p>
                  Review onboarding, personal or bot settings separately. Verify
                  the resident bot’s access before reorganizing.
                </p>
              )}
              {get(p.base, cat.id) &&
                effects(p.base, s, get(p.base, cat.id)!, cat).map((x, i) => (
                  <p key={i} className="warn">
                    {x}
                  </p>
                ))}
            </section>
          )}
          <section>
            <h3>Server roles</h3>
            <Picker
              label="Edit role"
              items={s.roles}
              value={role.id}
              change={select}
            />
            <p>
              {role.managed
                ? "Discord manages this role."
                : "Changes affect every category that uses this role."}{" "}
              Current powers · {list(BigInt(role.permissions)) || "None"}
            </p>
            <details>
              <summary>Advanced server permissions</summary>
              {flags.map(([n, label]) => (
                <label key={n}>
                  <input
                    type="checkbox"
                    disabled={locked || role.managed}
                    checked={!!(BigInt(role.permissions) & bit(n))}
                    onChange={() =>
                      edit((x) => {
                        x.draft.roles.find(
                          (r) => r.id === role.id,
                        )!.permissions = String(
                          BigInt(role.permissions) ^ bit(n),
                        );
                        decide(x, "role:" + role.id, "done");
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </details>
            <p>
              Confirm purposes, assignment paths and linked policies in Security
              audit.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
