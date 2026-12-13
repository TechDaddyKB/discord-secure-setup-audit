import { Picker, toggle } from "./controls";
import React, { useState } from "react";
import {
  bit,
  flags,
  list,
  mask,
  severity,
  type Library,
  type LibraryState,
} from "./catalog";
import { operations, report } from "./audits";
import { type Project, type Server, view, send, history } from "./model";
import { resolve, type Role } from "./permissions";
import {
  methods,
  profile,
  scenarios,
  sensitive,
  splitPreview,
  uncertain,
} from "./roles";
import { Categories } from "./Categories";

export type Props = {
  labels?: Record<string, string>;
  p: Project;
  lib: Library;
  live?: Server;
  edit: (fn: (p: Project) => void) => void;
};
export function Updates({
  connected,
  data,
  update,
}: {
  connected: boolean;
  data: LibraryState;
  update: (d: LibraryState) => void;
}) {
  const [failed, error] = useState(false);
  const { current, offer } = data;
  return (
    <article>
      <b>Security library v{current.version}</b> · {data.message}
      {offer && (
        <>
          <h3>Version {offer.version}</h3>
          <p>{offer.changes}</p>
          {offer.rules.map((r) => {
            const old = current.rules.find((x) => x.bit === r.bit);
            return old?.level === r.level && old.why === r.why ? null : (
              <p key={r.bit}>
                {list(bit(r.bit))} · {severity[old?.level ?? 0] || "New"} →{" "}
                {severity[r.level]} · {r.why}
              </p>
            );
          })}
          <p>
            New high or critical risks pause affected work. Your plans, prior
            reports and Discord stay as they are.
          </p>
          <p>
            It’s safe to wait. Finish, recover or safely stop all migrations and
            end your visit first. A paused run needs its original rules.
          </p>
          <button
            disabled={connected}
            onClick={async () => {
              try {
                update(
                  await window.desktop.call("installRules", offer.version),
                );
              } catch {
                error(true);
              }
            }}
          >
            Install verified rules
          </button>
          {failed && (
            <p role="alert">
              Rules unchanged. Check for unfinished visits or migrations. Open
              older migration projects and try again.
            </p>
          )}
        </>
      )}
    </article>
  );
}
export function Queue({
  p,
  lib,
  live,
  connected,
  request,
}: Omit<Props, "edit"> & {
  connected: boolean;
  request: (id: string, ack: boolean) => void;
}) {
  const [ack, select] = useState("");
  const rows = operations(p, lib, live);
  if (!rows.length) return null;
  return (
    <>
      <h3>Review changes separately · rules v{lib.version}</h3>
      <p>
        Leave any item unchecked to skip it. A review never applies changes.
        Connect in Review mode and stay connected to confirm one item with its
        dependencies.
      </p>
      {rows.map((row) => {
        const { blocked, review, tips, risk, id } = row;
        const needs = !!(review.length || risk.length);
        const status = blocked.length
          ? "Blocked"
          : review.length
            ? "Paused for fresh review"
            : risk.length
              ? "Check assignment"
              : "Ready for review";
        return (
          <article key={id}>
            <b>
              {row.title} · {status}
            </b>
            {row.dependencies
              .filter((k) => rows.some((x) => x.id === k))
              .map((k) => (
                <p key={k}>
                  Also includes {rows.find((x) => x.id === k)?.title}
                </p>
              ))}
            {[...new Set([...blocked, ...review, ...tips])].map((x) => (
              <p key={x}>{x}</p>
            ))}
            {risk.length > 0 && (
              <p className="warn">
                We cannot verify who gets {[...new Set(risk)].join(", ")}.
                Anyone who gets these roles may gain the access shown. Check
                role menus and bots first.
              </p>
            )}
            {needs && !blocked.length && (
              <label>
                <input
                  type="checkbox"
                  checked={ack === id}
                  onChange={(e) => select(e.target.checked ? id : "")}
                />{" "}
                I understand this risk and want to review this item in Discord.
              </label>
            )}
            {!blocked.length && (
              <button
                disabled={!connected || (needs && ack !== id)}
                onClick={() => request(id, ack === id)}
              >
                Review {row.title} only
              </button>
            )}
          </article>
        );
      })}
    </>
  );
}
function RoleCard({
  a,
  p,
  lib,
  edit,
  labels,
}: Props & { a: ReturnType<typeof profile> }) {
  const { r, conflict, evidence, suggested, assigners, split, high } = a;
  const s = p.draft,
    locked = p.mode === "Check Only";
  const [chosen, select] = useState<number[]>([]),
    [move, transfer] = useState(0n);
  const change = (fn: (r: Role) => void) =>
    edit((x) => fn(x.draft.roles.find((y) => y.id === r.id)!));
  const eligible =
    BigInt(r.permissions) &
    mask(...lib.rules.filter((x) => x.level >= 2).map((x) => x.bit));
  return (
    <article>
      <h3>
        {r.name} · {high ? "Check first" : "Routine"}
      </h3>
      <p>{evidence.join(" · ")}</p>
      <p>
        Suggested · {suggested.join(", ")}
        <br />
        Confirmed · {r.purpose.join(", ") || "Waiting for you"}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = String(new FormData(e.currentTarget).get("purposes"))
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
          change((y) => (y.purpose = [...new Set(values)]));
        }}
      >
        <label>
          Purposes for {r.name}, separated by commas{" "}
          <input
            key={r.purpose.join()}
            maxLength={145}
            name="purposes"
            defaultValue={(r.purpose.length ? r.purpose : suggested).join(", ")}
          />
        </label>
        <button>Confirm purposes</button>
      </form>
      {conflict && (
        <p className="warn">
          This role can do more than its purpose suggests. Even an unused badge
          can become a master key. Review the powers below.
        </p>
      )}
      {lib.rules
        .filter((x) => BigInt(r.permissions) & bit(x.bit))
        .map((x) => (
          <p key={x.bit}>
            {severity[x.level]} · {list(bit(x.bit))} · {x.why}
          </p>
        ))}
      {r.id === s.id ? (
        <p>Everyone gets this role.</p>
      ) : (
        <>
          <p>
            From settings ·{" "}
            {r.managed
              ? "Discord or an integration manages this role."
              : "Higher roles with management power include " +
                (assigners.join(", ") || "none found") +
                ". Combined roles can also qualify."}
          </p>
          <fieldset>
            <legend>
              Who hands it out? Your answers are separate from Discord settings.
            </legend>
            {methods.map((m) => (
              <label key={m}>
                <input
                  type="checkbox"
                  checked={r.sources?.includes(m) ?? false}
                  onChange={() =>
                    change((y) => (y.sources = toggle(y.sources ?? [], m)))
                  }
                />
                {m}
              </label>
            ))}
          </fieldset>
          {uncertain(r) && (
            <p className="warn">
              Assignment still needs verification. Check automation and menus.
            </p>
          )}
          {split && (
            <p>
              Consider separating trusted work from other benefits. Keep them
              together if everyone needs both.
            </p>
          )}
          {!!eligible && !r.managed && (
            <details>
              <summary>Preview a separate staff role</summary>
              <p>
                The original role keeps its color and benefits. Select powers to
                move and the people who still need them. Room exceptions stay in
                place. This rehearsal makes no assignments.
              </p>
              {flags
                .filter(([n]) => eligible & bit(n))
                .map(([n, label]) => (
                  <label key={n}>
                    <input
                      type="checkbox"
                      checked={!!(move & bit(n))}
                      onChange={() => transfer(move ^ bit(n))}
                    />
                    Move {label}
                  </label>
                ))}
              {!s.members ? (
                <p>
                  Run a deep audit to choose people and see individual effects.
                </p>
              ) : (
                <>
                  {s.members.map(
                    (m, i) =>
                      m.roles.includes(r.id) && (
                        <label key={i}>
                          <input
                            type="checkbox"
                            checked={chosen.includes(i)}
                            onChange={() => select(toggle(chosen, i))}
                          />
                          Member {i + 1} ·{" "}
                          {m.ref && (labels?.[m.ref] ?? m.ref.slice(0, 6))}{" "}
                          {m.bot ? "bot" : ""}
                        </label>
                      ),
                  )}
                  <p>{chosen.length} selected for staff</p>
                  {!!move &&
                    splitPreview(s, r, move, chosen).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                </>
              )}
            </details>
          )}
        </>
      )}
      {!locked && !r.managed && (
        <details>
          <summary>Advanced · edit server permissions in the draft</summary>
          <p>
            Giving a power here can affect every room. Review the effects in
            Compare.
          </p>
          {flags.map(([n, label]) => (
            <label key={n}>
              <input
                type="checkbox"
                checked={!!(BigInt(r.permissions) & bit(n))}
                onChange={() =>
                  change(
                    (y) =>
                      (y.permissions = String(BigInt(y.permissions) ^ bit(n))),
                  )
                }
              />
              {label}
            </label>
          ))}
        </details>
      )}
    </article>
  );
}
function Roles(props: Props) {
  const { p, lib, edit } = props,
    s = p.draft;
  const [all, show] = useState(false),
    [selected, select] = useState<string[]>([]);
  const profiles = s.roles
    .map((r) => profile(s, r, lib))
    .sort((a, b) => Number(b.high) - Number(a.high));
  const shown = profiles.filter((a) => all || a.high);
  return (
    <section>
      <h2>What are your roles for?</h2>
      <p>
        Start with powerful roles and private rooms. A suggestion stays separate
        until you confirm it. You can type your own purposes.
      </p>
      <label>
        <input type="checkbox" checked={all} onChange={() => show(!all)} />{" "}
        Review every role ({profiles.length})
      </label>
      {!shown.length && (
        <p>
          No priority roles found. Choose Review every role to see the rest.
        </p>
      )}
      {shown
        .filter((x) => !x.r.purpose.length)
        .map((a) => (
          <label key={a.r.id}>
            <input
              type="checkbox"
              checked={selected.includes(a.r.id)}
              onChange={() => select(toggle(selected, a.r.id))}
            />
            {a.r.name} → {a.suggested.join(", ")}
          </label>
        ))}
      <button
        disabled={
          !shown.some((a) => selected.includes(a.r.id) && !a.r.purpose.length)
        }
        onClick={() => {
          edit((x) => {
            for (const a of shown)
              if (selected.includes(a.r.id) && !a.r.purpose.length)
                x.draft.roles.find((r) => r.id === a.r.id)!.purpose =
                  a.suggested;
          });
          select([]);
        }}
      >
        Confirm selected suggestions
      </button>
      {shown.map((a) => (
        <RoleCard {...props} key={a.r.id} a={a} />
      ))}
    </section>
  );
}
function summary(v: bigint) {
  return [
    [view, "see"],
    [history, "read earlier messages"],
    [send, "post"],
    [bit(4), "manage rooms"],
  ]
    .map(([b, label]) => (v & BigInt(b) ? "Can " : "Cannot ") + label)
    .join(" · ");
}
function Simulator({ p, live, lib, labels }: Props) {
  const [room, pick] = useState(""),
    [ids, set] = useState<string[]>([]),
    [thread, mode] = useState("Room"),
    [joined, join] = useState(false);
  const s = p.draft,
    observed = live ?? p.base;
  const c = s.rooms.find((x) => x.id === room) ?? s.rooms[0];
  if (!c) return <p>Add a room to try access.</p>;
  const old = observed.rooms.find((x) => x.id === c.id);
  const actual = (live ?? s).threads?.filter((t) => t.parent === c.id) ?? [];
  const chosen = actual[Number(thread)];
  const t =
    thread === "Room"
      ? undefined
      : {
          private: chosen?.private ?? thread === "Private",
          locked: chosen?.locked,
          joined,
        };
  const names = (server: Server, ids: string[]) =>
    ids
      .map(
        (id) => server.roles.find((r) => r.id === id)?.name ?? "Missing role",
      )
      .join(", ") || "@everyone";
  const explain = (a: ReturnType<typeof resolve>) => (
    <>
      <p>
        {a.unknown.length
          ? "Uncertain · " + a.unknown.join(", ")
          : summary(a.value)}
      </p>
      <details>
        <summary>Why?</summary>
        {a.why.map((x, i) => (
          <p key={i}>{x}</p>
        ))}
        <p>
          Effective room flags ·{" "}
          {list(
            a.value & mask(...flags.filter((x) => x[2]).map((x) => x[0])),
          ) || "None"}
        </p>
      </details>
    </>
  );
  const possibilities = scenarios(s, c);
  const danger = mask(
    ...lib.rules.filter((x) => x.level >= 3).map((x) => x.bit),
  );
  return (
    <section>
      <h2>Who can get in?</h2>
      <Picker
        label="Room or category"
        items={s.rooms}
        value={c.id}
        change={(id) => {
          pick(id);
          mode("Room");
        }}
      />
      <h3>Current · {live ? "return visit" : "original scan"}</h3>
      <p>
        Member numbers are local to one sample. A new visit can change them.
      </p>
      {!old || !observed.members ? (
        <p>
          No matching member sample. Run a deep scan for individual results.
        </p>
      ) : (
        observed.members.map((m, i) => {
          const a = resolve(observed, old, m.roles, m);
          return (
            <details key={i}>
              <summary>
                Member {i + 1} ·{" "}
                {m.ref && (labels?.[m.ref] ?? m.ref.slice(0, 6))} ·{" "}
                {names(observed, m.roles)} ·{" "}
                {a.unknown.length
                  ? "Check coverage"
                  : a.value & view &&
                      (sensitive(observed, old) || a.value & danger)
                    ? "Sensitive access"
                    : summary(a.value)}
              </summary>
              {explain(a)}
            </details>
          );
        })
      )}
      <h3>Potential · draft</h3>
      <p>
        Tests menu, bot and automatic roles alone, in pairs, together and with
        sampled roles. Check whether these paths can actually overlap. Other
        combinations may exist.
      </p>
      {!possibilities.length && (
        <p>
          No visible path found from known answers. Unknown assignments remain
          open.
        </p>
      )}
      {possibilities.map((x, i) => (
        <details key={i}>
          <summary>
            {names(s, x.roles)} · {x.path}
          </summary>
          {explain(resolve(s, c, x.roles, x.m))}
        </details>
      ))}
      <h3>Hypothetical · draft</h3>
      <p>Everyone is included. Try any roles without assigning them.</p>
      {s.roles
        .filter((r) => r.id !== s.id)
        .map((r) => (
          <label key={r.id}>
            <input
              type="checkbox"
              checked={ids.includes(r.id)}
              onChange={() => set(toggle(ids, r.id))}
            />
            {r.name}
          </label>
        ))}
      <Picker
        label="Simulate"
        value={thread}
        change={mode}
        items={[
          { id: "Room", name: "Room" },
          { id: "Public", name: "Public thread" },
          { id: "Private", name: "Private thread" },
          ...actual.map((x, i) => ({ id: String(i), name: x.name })),
        ]}
      />
      {t?.private && (
        <label>
          <input
            type="checkbox"
            checked={joined}
            onChange={() => join(!joined)}
          />
          Already in this private thread
        </label>
      )}
      {explain(resolve(s, c, ids, undefined, t))}
    </section>
  );
}
export function Security(props: Props) {
  const { p, edit, lib } = props,
    [tab, go] = useState("Role purposes");
  return (
    <>
      <p>
        Security library v{lib.version} · Planning only. Nothing here edits
        Discord.
      </p>
      <nav aria-label="Security audit tools">
        {[
          "Role purposes",
          "Who has access",
          "Category policies",
          "Audit history",
        ].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => go(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === "Role purposes" ? (
        <Roles {...props} />
      ) : tab === "Who has access" ? (
        <Simulator {...props} />
      ) : tab === "Category policies" ? (
        <Categories {...props} />
      ) : (
        <section>
          <h2>Audit history</h2>
          <button
            onClick={() =>
              edit((x) =>
                (x.reports ??= []).push(
                  report(x, x.draft, lib, "Draft review"),
                ),
              )
            }
          >
            Save a draft report
          </button>
          {p.decisions?.map((d, i) => (
            <p key={i}>
              Reviewed {d.date} · {d.summary} · v{d.version}. Review again if
              risk increases. No lasting authorization.
            </p>
          ))}
          {p.reports?.map((r, i) => (
            <details key={i}>
              <summary>
                {r.date} · {r.source} · rules v{r.version} · {r.findings.length}{" "}
                findings
              </summary>
              {r.findings.map((f, j) => (
                <p key={j}>{f}</p>
              ))}
            </details>
          ))}
        </section>
      )}
    </>
  );
}
