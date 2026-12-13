import React, { useLayoutEffect, useRef, useState } from "react";
import {
  categories,
  get,
  inside,
  mismatch,
  pendingDesign,
  preferences,
  rooms,
  tasks,
} from "./layout";
import {
  follows,
  rules,
  type Server,
  type Project,
  view,
  send,
  history,
  type Room,
} from "./model";
import { driftRows, freshCopy, impact, reconcile } from "./changes";
import type { Props } from "./Guided";
import { AccessPreview } from "./Baseline";
import { resolve, unfamiliarRole } from "./permissions";
import { effects } from "./policy";

function Tree({
  s,
  other,
  title,
}: {
  s: Server;
  other: Server;
  title: string;
}) {
  return (
    <section className="plan-tree">
      <h3>{title}</h3>
      {[...categories(s), undefined].map((cat) => {
        const items = cat
          ? inside(s, cat)
          : rooms(s).filter((c) => !follows(s, c));
        if (!cat && !items.length) return null;
        const old = cat && get(other, cat.id);
        return (
          <div key={cat?.id ?? "loose"}>
            <b>
              {cat?.name ?? "Uncategorized"}{" "}
              {cat && !old
                ? "· New category"
                : cat && old && rules(old) !== rules(cat)
                  ? "· Access changed"
                  : ""}
            </b>
            {items.map((c) => {
              const prev = get(other, c.id),
                label = !prev
                  ? "New"
                  : prev.parent_id !== c.parent_id
                    ? "Moved"
                    : rules(c) !== rules(prev)
                      ? "Rules changed"
                      : mismatch(s, c)
                        ? "Review rules"
                        : "";
              return (
                <p key={c.id} className={label ? "change" : ""}>
                  #{c.name} {label && <strong>· {label}</strong>}
                </p>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
export function LayoutCompare({
  p,
  live,
  edit,
  go,
}: Props & { live?: Server }) {
  const l = preferences(p),
    pending = tasks(p).filter((t) => !l.done.includes(t.key));
  const waiting = pendingDesign(p);
  const conflicts = live ? driftRows(p, live) : [];
  return (
    <>
      {!p.review && p.mode === "Review" && (
        <AccessPreview before={p.base} after={p.draft} />
      )}
      <div className="grid">
        <Tree title="Original layout" s={p.base} other={p.draft} />
        <Tree title="Proposed layout" s={p.draft} other={p.base} />
      </div>
      {conflicts.length > 0 && live && (
        <section>
          <h3>Changes made in Discord</h3>
          <p>
            Resolve only the items you recognize. Either choice uses the latest
            settings as the new starting point for that item. Skip it to leave
            the conflict on hold.
          </p>
          {conflicts.map((row) => (
            <article key={row.key}>
              <b>{row.name} · server difference</b>
              <p>{row.summary}</p>
              {p.mode !== "Check Only" && (
                <>
                  <button
                    disabled={!row.canAdopt}
                    onClick={() =>
                      edit((x) => reconcile(x, live, row.key, true))
                    }
                  >
                    Use Discord settings
                  </button>
                  <button
                    disabled={!row.canKeep}
                    onClick={() =>
                      edit((x) => reconcile(x, live, row.key, false))
                    }
                  >
                    Keep my draft for review
                  </button>
                </>
              )}
              {!row.canAdopt && (
                <p>
                  Missing or incompatible data. Recheck this item in Discord.
                </p>
              )}
            </article>
          ))}
        </section>
      )}
      <details open={pending.length + waiting.length > 0}>
        <summary>
          Waiting for a decision · {pending.length + waiting.length}
        </summary>
        {waiting.map((line) => (
          <p key={line}>Waiting · {line}</p>
        ))}
        {pending.map((t) => (
          <p key={t.key}>
            {l.skipped.includes(t.key) ? "Skipped" : "Waiting"} · {t.title}
          </p>
        ))}
        <button onClick={() => go("Guided")}>Resume questions</button>
      </details>
      <details>
        <summary>All access differences by room</summary>
        {p.draft.rooms.map((c) => {
          const old = get(p.base, c.id);
          if (!old) return null;
          const lines = effects(p.base, p.draft, old, c);
          if (!lines.length) return null;
          return (
            <article key={c.id}>
              <b>{c.name}</b>
              {lines.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </article>
          );
        })}
      </details>
    </>
  );
}
function TextAccess({ before, next }: { before: Server; next: Server }) {
  const moved = next.rooms.filter((c) => {
    const prior = get(before, c.id);
    return (
      prior &&
      c.type === 0 &&
      (prior.parent_id !== c.parent_id || rules(prior) !== rules(c))
    );
  });
  if (moved.length !== 1) return null;
  const room = moved[0],
    old = get(before, room.id)!;
  function describe(s: Server, c: Room, id: string) {
    if (!s.roles.some((r) => r.id === id)) return "Role absent";
    const { value, unknown } = resolve(s, c, [id]);
    const estimate =
      unknown.length === 1 &&
      unknown[0] === "Unfamiliar role permission" &&
      !unfamiliarRole(s);
    if (unknown.length && !estimate)
      return "Uncertain. Check permissions first.";
    const prefix = estimate
      ? "Estimate only. Check the unfamiliar @everyone setting in Discord. "
      : "";
    if (!(value & view))
      return prefix + "Hidden. Cannot post or read old messages.";
    return (
      prefix +
      ("Can read new messages. " +
        (value & send ? "Can post." : "Cannot post.") +
        (value & history
          ? " Can read old messages."
          : " Cannot read old messages."))
    );
  }
  const ids = new Set([...before.roles, ...next.roles].map((r) => r.id));
  return (
    <section aria-label="Who can read and post">
      <h3>Who can read and post in #{room.name}?</h3>
      <p>
        Each role includes @everyone. Check combined roles and personal
        exceptions separately. Owners and administrators can see every room.
      </p>
      {[...ids].map((id) => {
        const role =
          next.roles.find((r) => r.id === id) ??
          before.roles.find((r) => r.id === id)!;
        return (
          <article key={id}>
            <h4>{role.name}</h4>
            <p>
              <b>Before</b> · {describe(before, old, id)}
            </p>
            <p>
              <b>After</b> · {describe(next, room, id)}
            </p>
          </article>
        );
      })}
    </section>
  );
}
export function ReviewChange({
  before,
  next,
  commit,
  cancel,
}: {
  before: Project;
  next: Project;
  commit: (x: Project) => void;
  cancel: (skip: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("h2")?.focus();
    return () => dialog.close();
  }, []);
  const [agreed, agree] = useState(false),
    [expand, allow] = useState(false);
  const result = impact(before, next);
  const fresh = result.fresh ? freshCopy(before, next) : undefined;
  const other = fresh && impact(before, fresh);
  const extra = !!result.outside.length;
  return (
    <dialog
      ref={ref}
      aria-labelledby="change-title"
      onCancel={(e) => {
        e.preventDefault();
        cancel(false);
      }}
    >
      <b>DRAFT PREVIEW</b>
      <h2 id="change-title" tabIndex={-1}>
        {extra
          ? "Expand the selected area?"
          : result.exposed.length
            ? "Protect older conversations"
            : "Review the change"}
      </h2>
      <p>Nothing has changed yet. Only the local draft will change.</p>
      {result.exposed.length > 0 && (
        <p className="warn">
          New readers could see private history in{" "}
          {result.exposed.map((c) => "#" + c.name).join(", ")}. You cannot take
          back messages someone has read. Sharing history requires fresh owner
          confirmation in Discord before any live change.
        </p>
      )}
      {fresh && (
        <article>
          <b>Recommended · start empty</b>
          <p>
            Keep the original room and its rules intact. Add a fresh room synced
            to {result.fresh!.target.name}. Old messages stay behind. Review any
            separate rules on the original.
          </p>
          {other?.outside.length ? (
            <p>
              Also add to your selection ·{" "}
              {other.outside.map((x) => x[1]).join(", ")}
            </p>
          ) : null}
          <button className="primary" onClick={() => commit(fresh)}>
            {other?.outside.length
              ? "Expand and create an empty room"
              : "Create an empty room instead"}
          </button>
        </article>
      )}
      <TextAccess before={before.draft} next={next.draft} />
      <h3>Proposed changes</h3>
      <p>{[...result.direct.values()].join(" · ")}</p>
      {result.details.map((x) => (
        <p key={x}>{x}</p>
      ))}
      {extra && (
        <label>
          <input
            type="checkbox"
            checked={expand}
            onChange={(e) => allow(e.target.checked)}
          />
          Include these additional areas ·{" "}
          {result.outside
            .map(([id, name]) => id.split(":")[0] + " " + name)
            .join(", ")}
        </label>
      )}
      {result.exposed.length > 0 && (
        <label>
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => agree(e.target.checked)}
          />
          I understand who could read the old messages. Keep the original
          history in this proposal.
        </label>
      )}
      <div className="row">
        <button onClick={() => cancel(false)}>Cancel</button>
        <button onClick={() => cancel(true)}>Defer change</button>
        <button
          disabled={(extra && !expand) || (!!result.exposed.length && !agreed)}
          onClick={() => commit(next)}
        >
          Keep proposed change
        </button>
      </div>
    </dialog>
  );
}
