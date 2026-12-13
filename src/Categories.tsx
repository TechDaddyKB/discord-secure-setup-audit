import React, { useState } from "react";
import type { Props } from "./Security";
import { Picker, toggle } from "./controls";
import { bit, flags } from "./catalog";
import { changeRule, view, send, history, type Rule, type Room } from "./model";
import { resolve, gaps } from "./permissions";
import {
  approve,
  restoration,
  restorePolicy,
  applyPreset,
  proposal,
  choice,
  drift,
  setCategory,
} from "./policy";
import { sensitive } from "./roles";

export function Settings({
  p,
  room,
  update,
}: {
  p: Props["p"];
  room: Room;
  update: (rows: Rule[]) => void;
}) {
  const [advanced, show] = useState(false),
    [role, pick] = useState("");
  const s = p.draft,
    r = s.roles.find((x) => x.id === role) ?? s.roles[0];
  const result = resolve(s, room, [r.id]);
  return (
    <>
      <Picker
        label="Whose access?"
        value={r.id}
        change={pick}
        items={s.roles}
      />
      <p>
        Inherit leaves the choice to server permissions and other roles.
        Administrator always gets in. Test combinations in Who has access.
      </p>
      <label>
        <input
          type="checkbox"
          checked={advanced}
          onChange={() => show(!advanced)}
        />{" "}
        Advanced room permissions
      </label>
      {flags
        .filter(
          ([n, , channel]) =>
            channel && (advanced || [10, 11, 16, 4].includes(n)),
        )
        .map(([n, name]) => (
          <label key={n}>
            {name}{" "}
            <select
              disabled={p.mode === "Check Only"}
              value={choice(room.permission_overwrites, r.id, n)}
              onChange={(e) => {
                const next = structuredClone(room);
                changeRule(next, r.id, bit(n), e.target.value);
                update(next.permission_overwrites);
              }}
            >
              {["Inherit", "Allow", "Deny"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>{" "}
            ·{" "}
            {result.unknown.length
              ? "Check data"
              : result.value & bit(n)
                ? "Yes"
                : "No"}
          </label>
        ))}
    </>
  );
}
function Category({ p, edit, live, c }: Props & { c: Room }) {
  const s = p.draft,
    locked = p.mode === "Check Only",
    policy = p.policies?.find((x) => x.id === c.id);
  const suggested = p.proposedPolicies?.find((x) => x.id === c.id);
  const [name, title] = useState(
    suggested?.name ??
      policy?.name ??
      (sensitive(s, c)
        ? "Private team"
        : /welcome|entrance/i.test(c.name)
          ? "Welcome"
          : "Community"),
  );
  const [template, link] = useState(
    suggested?.template ?? policy?.template ?? "",
  );
  const source = live ?? p.base,
    now = source.rooms.find((x) => x.id === c.id);
  const diff = policy && now ? drift(policy, source, now) : [];
  const planned = policy ? drift(policy, s, c) : [];
  const safe = c.type === 4 && c.policy === "ordinary" && !gaps(s, c).length;
  const family = policy && restoration(p, policy, live);
  const save = (rows: Rule[]) =>
    edit((x) =>
      setCategory(
        x.draft,
        x.draft.rooms.find((y) => y.id === c.id)!,
        rows,
      ),
    );
  return (
    <article>
      <h3>{c.name}</h3>
      {suggested && (
        <article>
          <b>Reviewer’s proposed policy</b>
          <p>
            Compare this suggestion with the draft below. Confirming saves the
            draft access you see. It never approves a Discord change.
          </p>
          {drift(suggested, s, c).map((line, i) => (
            <p key={i}>Draft compared with suggestion · {line}</p>
          ))}
          <button
            onClick={() =>
              edit(
                (x) =>
                  (x.proposedPolicies = x.proposedPolicies?.filter(
                    (y) => y.id !== c.id,
                  )),
              )
            }
          >
            Dismiss suggested policy
          </button>
        </article>
      )}
      <p>
        {policy
          ? "Approved purpose · " + policy.name
          : "Suggested from the name and current visibility. Confirm only after checking each audience."}
      </p>
      <label>
        Category purpose{" "}
        <input
          maxLength={120}
          value={name}
          onChange={(e) => title(e.target.value)}
        />
      </label>
      <p>
        Who should see this category, read past messages, post or manage rooms?
        Review the draft below. Each row assumes one role plus everyone.
      </p>
      <table>
        <thead>
          <tr>
            {["Role", "See", "History", "Post", "Manage"].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.roles.map((r) => {
            const a = resolve(s, c, [r.id]);
            return (
              <tr key={r.id}>
                <td>{r.name}</td>
                {[view, history, send, 16n].map((b) => (
                  <td key={String(b)}>
                    {a.unknown.length ? "?" : a.value & b ? "Yes" : "No"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {safe ? (
        <details>
          <summary>Edit this category and its synced rooms</summary>
          <Settings p={p} room={c} update={save} />
        </details>
      ) : (
        <p>
          Review exceptions individually. Template changes are disabled here.
        </p>
      )}
      {safe && (
        <p>
          Suggested starting point ·{" "}
          {sensitive(s, c)
            ? "Block View channel for everyone, then allow only the roles that need access."
            : /welcome/i.test(c.name)
              ? "Allow viewing and reserve posting for helpers where onboarding permits."
              : "Keep viewing and posting available for your intended members. Limit room management to staff."}
        </p>
      )}
      {safe && (
        <Picker
          label="Linked template"
          value={template}
          items={[{ id: "", name: "Independent" }, ...(p.presets ?? [])]}
          change={link}
        />
      )}
      <p>
        When linking, different settings stay local. Review them under Shared
        templates.
      </p>
      {policy && (
        <>
          <p>
            Compared with approved access ·{" "}
            {live ? "latest visit" : "original settings"}
          </p>
          {!now ? (
            <p>Category missing from this scan.</p>
          ) : diff.length ? (
            diff.map((x, i) => (
              <p className="warn" key={i}>
                Server difference · {x}
              </p>
            ))
          ) : (
            <p>No category differences found.</p>
          )}
          {planned.map((x, i) => (
            <p key={i}>Draft difference · {x}</p>
          ))}
          {family ? (
            <p>
              Restore for {family.map((r) => r.name).join(", ")}.{" "}
              {live
                ? "Use the latest room rules as the before picture in Compare."
                : ""}
            </p>
          ) : (
            <p>
              Review missing data, changed room groups and exceptions before
              restoring. Check Only cannot edit rules.
            </p>
          )}
          <button
            disabled={!family || locked}
            onClick={() => edit((x) => restorePolicy(x, policy, live))}
          >
            Restore approved room rules in draft
          </button>
          <p>
            Restoring room rules leaves server role powers alone. Review any
            remaining differences in Role purposes.
          </p>
          {now && !!diff.length && (
            <button
              disabled={!name.trim() || !!gaps(source, now).length}
              onClick={() =>
                edit((x) => approve(x, source, now, name, template))
              }
            >
              Accept scanned access as revised policy
            </button>
          )}
        </>
      )}
      <button
        disabled={!name.trim() || !!gaps(s, c).length}
        onClick={() =>
          edit((x) => {
            approve(x, x.draft, c, name, template);
            x.proposedPolicies = x.proposedPolicies?.filter(
              (y) => y.id !== c.id,
            );
          })
        }
      >
        {policy ? "Approve revised draft policy" : "Confirm intended access"}
      </button>
      {safe && !locked && (
        <button
          disabled={!name.trim()}
          onClick={() => {
            const id = crypto.randomUUID();
            edit((x) =>
              (x.presets ??= []).push({
                id,
                name: name + " · " + ((p.presets?.length ?? 0) + 1),
                rules: c.permission_overwrites.filter((x) => !x.type),
              }),
            );
            link(id);
          }}
        >
          Create shared template from role rules
        </button>
      )}
    </article>
  );
}
function Bulk({ p, edit, lib, id }: Props & { id: string }) {
  const preset = p.presets!.find((x) => x.id === id)!;
  const [selected, pick] = useState<string[]>([]),
    [restore, reset] = useState<string[]>([]);
  const links = (p.policies ?? [])
    .filter((x) => x.template === id)
    .map((x) => proposal(p, x, restore))
    .filter((x) => !!x);
  const example = p.draft.rooms.find((c) => c.type === 4)!;
  const grouped = new Map(
    links.flatMap((x) => x.custom.map((y) => [y.key, y] as const)),
  );
  return (
    <article>
      <h3>{preset.name}</h3>
      <p>
        Edit these defaults first. Nothing moves until you select categories and
        stage the update.
      </p>
      <Settings
        p={p}
        room={{ ...example, permission_overwrites: preset.rules }}
        update={(rows) => {
          pick([]);
          reset([]);
          edit((x) => (x.presets!.find((y) => y.id === id)!.rules = rows));
        }}
      />
      {!links.length && (
        <p>
          Choose this template in a category and confirm intended access to link
          it.
        </p>
      )}
      {[...grouped.values()].map((x) => (
        <label key={x.key}>
          <input
            type="checkbox"
            checked={restore.includes(x.key)}
            onChange={() => {
              pick([]);
              reset(toggle(restore, x.key));
            }}
          />{" "}
          Restore template for matching exceptions in selected categories ·{" "}
          {x.label}
        </label>
      ))}
      {links.map((x) => (
        <article key={x.cat.id}>
          <label>
            <input
              type="checkbox"
              disabled={!!x.blocked.length || p.mode === "Check Only"}
              checked={selected.includes(x.cat.id)}
              onChange={() => pick(toggle(selected, x.cat.id))}
            />
            {x.cat.name} ·{" "}
            {x.rooms.map((c) => "#" + c.name).join(", ") || "No synced rooms"}
          </label>
          {x.custom.map((y) => {
            const risk = lib.rules.find((r) => r.bit === y.bit);
            return (
              <p key={y.key} className="warn">
                {restore.includes(y.key)
                  ? "Restore selected · "
                  : "Local choice · "}
                {y.label}.{" "}
                {risk?.why ??
                  ([10, 16].includes(y.bit)
                    ? "Check private history before opening access."
                    : "Check whether this still suits the group.")}
              </p>
            );
          })}
          {[...x.blocked, ...x.changes].map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {!x.changes.length && <p>No access changes.</p>}
        </article>
      ))}
      <button
        disabled={!selected.length || p.mode === "Check Only"}
        onClick={() => {
          edit((x) => applyPreset(x, selected, restore));
          pick([]);
          reset([]);
        }}
      >
        Stage selected updates for Compare
      </button>
    </article>
  );
}
export function Categories(props: Props) {
  const { p } = props,
    cats = p.draft.rooms.filter((c) => c.type === 4);
  const [id, pick] = useState("");
  const c = cats.find((x) => x.id === id) ?? cats[0];
  if (!c) return <p>Add a category in Visual editor.</p>;
  return (
    <section>
      <h2>Category policies</h2>
      <p>
        A scan never replaces your approved choices. Change ordinary rooms
        together. Keep personal exceptions out of shared templates.
      </p>
      <Picker label="Category" value={c.id} items={cats} change={pick} />
      <Category {...props} c={c} key={c.id} />
      <h2>Shared templates</h2>
      {p.presets?.map((t) => (
        <Bulk {...props} id={t.id} key={t.id} />
      ))}
    </section>
  );
}
