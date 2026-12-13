import React from "react";
import type { Project } from "./model";
import {
  bots,
  choices,
  fields,
  mapping,
  path,
  roleLabel,
  rows,
  source,
} from "./handoff";
import {
  catalog,
  practice,
  ticketKeys,
  ticketChecks,
  identity,
  jobs,
  keys,
  reviewed,
  stale,
  type Handoff,
  type Job,
} from "./services";
type Props = {
  p: Project;
  edit: (fn: (p: Project) => void) => void;
  connected: boolean;
  busy: boolean;
  save: (shared: boolean) => void;
  copy: (id: string) => void;
  go: (tab: string) => void;
};
export function JobChoices({
  h,
  update,
  s,
}: {
  h: Handoff;
  update: (fn: (data: Handoff) => void) => void;
  s: Project["base"];
}) {
  return (
    <>
      <div className="row">
        {keys.map((j) => (
          <label key={j}>
            <input
              type="checkbox"
              checked={!!h.tasks[j] && h.tasks[j]?.method !== "Skip"}
              onChange={(e) =>
                update((data) => {
                  data.tasks[j] = {
                    ...mapping(s, j),
                    method: e.target.checked ? "Suggest" : "Skip",
                  };
                })
              }
            />
            {jobs[j][0]}
          </label>
        ))}
      </div>
      <details>
        <summary>
          Budget, websites and access ·{" "}
          {h.paid ? "Paid options allowed" : "Free only"} ·{" "}
          {h.web ? "Web checks allowed" : "No external checks"}
        </summary>
        {(
          [
            ["web", "Allow an external verification website"],
            ["paid", "Consider paid plans"],
            ["accessible", "Require an accessible alternative"],
            ["moderation", "Consider moderation powers after review"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={h[k]}
              onChange={(e) =>
                update((data) => {
                  data[k] = e.target.checked;
                  for (const t of Object.values(data.tasks)) {
                    delete t.confirmed;
                    delete t.configured;
                    delete t.tested;
                    delete t.ticketResult;
                    delete t.ticketChecks;
                  }
                })
              }
            />
            {label}
          </label>
        ))}
      </details>
    </>
  );
}
export function Bots({ p, edit, connected, busy, save, copy, go }: Props) {
  const s = source(p),
    h = choices(p),
    all = rows(p);
  const update = (fn: (data: Handoff) => void) =>
    edit((x) => {
      x.handoff ??= choices(x);
      fn(x.handoff);
    });
  const patch = (j: Job, value: Partial<NonNullable<Handoff["tasks"][Job]>>) =>
    update((data) => {
      const task = (data.tasks[j] ??= mapping(s, j));
      Object.assign(
        task,
        {
          ticketResult: undefined,
          ticketChecks: undefined,
          confirmed: false,
          configured: undefined,
          tested: undefined,
        },
        value,
      );
    });
  return (
    <div className="handoff">
      <section>
        <h2>What should keep working after setup?</h2>
        <h3>Help when direct messages are off</h3>
        <p>
          {s.id === "everyone" && s.rooms.some((c) => c.name === "ask-for-help")
            ? "Check #ask-for-help with a newcomer account. "
            : "Check that a newcomer can request help before receiving a role. "}
          Ask only for a simple request in public. Staff can confirm agreement
          and grant just the entry role. Check private staff rooms stay hidden.
        </p>
        <p>
          Choose one helper for each job. Start with Discord, then check a bot
          you already have. Only look for a new one if a job is missing. Choose
          Research to compare providers. Expand Setup, member test and removal
          for their instructions. No installation or dashboard access happens
          here.
        </p>
        <p>
          <b>
            {s.id === "everyone"
              ? "Practice layout · no live results"
              : "Last recorded Discord layout · scan again after changes"}
          </b>{" "}
          · {s.name}
        </p>
        <JobChoices h={h} update={update} s={s} />
        <ol>
          {all
            .filter((x) => x.active)
            .map((r) => (
              <li key={r.j}>
                <b>{r.title}</b> → {r.service} ·{" "}
                {r.prepared ? "Prepared" : "Needs attention"}
              </li>
            ))}
        </ol>
        <p>
          First lock down staff logs. Keep manual approval available. Let only
          one service grant Member. A dashboard may be off even when its bot is
          present. Unverified recipes are for practice only.
        </p>
        <div className="row">
          <button onClick={() => go("Protections")}>
            Review Discord protections
          </button>
          <button onClick={() => go("Visual editor")}>
            Prepare rooms and roles
          </button>
        </div>
      </section>
      {all
        .filter((r) => r.active)
        .map((r) => {
          const { j, t } = r,
            needs = fields(j);
          return (
            <section key={j}>
              <h3>
                {r.title} · {r.service}
              </h3>
              <div className="row">
                <label>
                  How to handle {r.title}
                  <select
                    value={t.method}
                    onChange={(e) =>
                      patch(j, {
                        method: e.target.value as typeof t.method,
                        bot: undefined,
                      })
                    }
                  >
                    {[
                      "Suggest",
                      "Discord",
                      "Installed",
                      "Research",
                      "Manual",
                      "Skip",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Responsible for {r.title}
                  <select
                    value={t.responsible}
                    onChange={(e) =>
                      update((d) => {
                        d.tasks[j]!.responsible = e.target
                          .value as typeof t.responsible;
                      })
                    }
                  >
                    <option>Owner</option>
                    <option>Staff</option>
                  </select>
                </label>
                {r.method === "Research" &&
                  catalog.some((c) => c.job === j) && (
                    <label>
                      Compare providers for {r.title}
                      <select
                        value={t.research ?? r.provider?.name ?? ""}
                        onChange={(e) =>
                          patch(j, { research: e.target.value || undefined })
                        }
                      >
                        <option value="">Choose a provider</option>
                        {catalog
                          .filter((c) => c.job === j)
                          .map((c) => (
                            <option key={c.name}>{c.name}</option>
                          ))}
                      </select>
                    </label>
                  )}
                {r.method === "Installed" && (
                  <label>
                    Installed bot for {r.title}
                    <select
                      value={t.bot ?? r.bot?.id ?? ""}
                      onChange={(e) => patch(j, { bot: e.target.value })}
                    >
                      <option value="">Choose by bot user ID</option>
                      {bots(s).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} · {b.botId}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {needs.room && r.method !== "Discord" && (
                <div className="row">
                  <label>
                    Room for {r.title}
                    <select
                      value={t.room ?? ""}
                      onChange={(e) =>
                        patch(j, { room: e.target.value || undefined })
                      }
                    >
                      <option value="">Choose a text room</option>
                      {s.rooms
                        .filter((c) => c.type === 0)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {path(s, c)}
                          </option>
                        ))}
                    </select>
                  </label>
                  {r.room && (
                    <button onClick={() => copy(r.room!.id)}>
                      Copy room ID
                    </button>
                  )}
                </div>
              )}
              {j === "tickets" && (
                <label>
                  Private category for new tickets
                  <select
                    value={t.category ?? ""}
                    onChange={(e) =>
                      patch(j, { category: e.target.value || undefined })
                    }
                  >
                    <option value="">Choose a bot-managed category</option>
                    {s.rooms
                      .filter((c) => c.type === 4 && c.policy === "bot")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.id}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {needs.role && (
                <div className="row">
                  <label>
                    Role for {r.title}
                    <select
                      value={t.role ?? ""}
                      onChange={(e) =>
                        patch(j, { role: e.target.value || undefined })
                      }
                    >
                      <option value="">Choose a role</option>
                      {s.roles
                        .filter((x) => !x.managed && x.id !== s.id)
                        .map((x) => (
                          <option value={x.id} key={x.id}>
                            {roleLabel(x)}
                          </option>
                        ))}
                    </select>
                  </label>
                  {r.role && (
                    <button onClick={() => copy(r.role!.id)}>
                      Copy role ID
                    </button>
                  )}
                </div>
              )}
              {j === "tickets" && r.method === "Installed" && (
                <fieldset disabled={connected || !r.canRecordTicket}>
                  <legend>New ticket test after the setup bot leaves</legend>
                  <p>
                    Use harmless text. Check every step by direct link. This
                    report covers fresh tickets only.
                  </p>
                  {ticketKeys.map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        disabled={t.ticketResult === "Failed"}
                        checked={
                          r.canRecordTicket && !!t.ticketChecks?.includes(k)
                        }
                        onChange={(e) => {
                          const next = new Set(t.ticketChecks);
                          if (e.target.checked) next.add(k);
                          else next.delete(k);
                          patch(j, {
                            ticketChecks: [...next],
                            confirmed: t.confirmed,
                          });
                        }}
                      />
                      {ticketChecks[k]}
                    </label>
                  ))}
                  <label>
                    <input
                      type="checkbox"
                      checked={r.canRecordTicket && t.ticketResult === "Failed"}
                      onChange={(e) =>
                        patch(j, {
                          ticketResult: e.target.checked ? "Failed" : undefined,
                        })
                      }
                    />
                    A check failed. Close intake. Clear this after repair to
                    start a fresh test.
                  </label>
                </fieldset>
              )}
              {r.blockers.map((x) => (
                <p key={x}>
                  <strong>Wait · </strong>
                  {x}
                </p>
              ))}
              {r.notes.map((x) => (
                <p key={x}>{x}</p>
              ))}
              <details>
                <summary>Setup, member test and removal</summary>
                <p>{r.instructions}</p>
                {r.provider && (
                  <p>
                    Provider research · {r.provider.cost} {r.provider.review}
                  </p>
                )}
                {needs.role && (
                  <p>
                    Put a resident role manager just above the role it gives out
                    and below all staff. Never use the temporary helper for
                    this.
                  </p>
                )}
                {r.steps ? (
                  <p>{r.steps}</p>
                ) : (
                  r.bot && (
                    <p>
                      Ask the provider which fields set the destination,
                      trigger, grant and failure action. Check data deletion
                      terms. Stop if a required field is unavailable.
                    </p>
                  )
                )}
                <p>
                  <b>After the temporary bot leaves</b> · {r.test}
                </p>
                <p>
                  <b>To undo</b> · {r.undo} Recheck access before removing the
                  service.
                </p>
              </details>
              <label>
                <input
                  type="checkbox"
                  checked={!!t.duplicate}
                  onChange={(e) => patch(j, { duplicate: e.target.checked })}
                />
                I confirmed another service is doing this job too
              </label>
              {r.bot && (
                <label>
                  <input
                    type="checkbox"
                    checked={!!t.confirmed}
                    onChange={(e) =>
                      patch(j, { confirmed: e.target.checked, bot: r.bot!.id })
                    }
                  />
                  I checked this application and bot identity, capabilities,
                  privacy, price and effective access
                </label>
              )}
              <p>
                Discord settings ·{" "}
                {r.checked
                  ? "Matching checks found in saved layout"
                  : "Not confirmed"}{" "}
                · {r.prepared ? "Prepared" : "Needs attention"}
              </p>
              <label>
                <input
                  type="checkbox"
                  disabled={!r.prepared}
                  checked={!!r.configured}
                  onChange={(e) =>
                    update((d) => {
                      d.tasks[j]!.configured = e.target.checked
                        ? r.stamp
                        : undefined;
                      delete d.tasks[j]!.tested;
                    })
                  }
                />
                I finished setup · {r.title}
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={connected || !r.configured}
                  checked={!!r.tested}
                  onChange={(e) =>
                    update((d) => {
                      d.tasks[j]!.tested = e.target.checked
                        ? r.stamp
                        : undefined;
                    })
                  }
                />
                I confirmed the helper left and a regular member passed the test
                · {r.title}
              </label>
            </section>
          );
        })}
      <section>
        <h2>Take the guide with you</h2>
        <p>
          The private book is an unencrypted web page with names, IDs and access
          details. Keep it safe. Share only the separate checklist. Open either
          file offline and print from your browser.
        </p>
        <div className="row">
          <button
            className="primary"
            disabled={busy}
            onClick={() => save(false)}
          >
            Save private setup book
          </button>
          <button disabled={busy} onClick={() => save(true)}>
            Save shareable checklist
          </button>
        </div>
        <details>
          <summary>Compare 15 candidates · practice results and limits</summary>
          <p>
            Reviewed {reviewed} by Tech Daddy Digital.{" "}
            {stale()
              ? "Review expired. Check current terms."
              : "Recheck at least quarterly."}{" "}
            No tested vendor version. Confirm identity, permission requests,
            retention and pricing with the provider before authorizing. Never
            enter credentials here.
          </p>
          {catalog.map((c) => (
            <article key={c.name}>
              <h3>
                {c.name} · {jobs[c.job][0]}
              </h3>
              <p>
                {c.cost} {c.review} {!stale() && practice(c)}
              </p>
              <p>
                {identity(c)} · {!stale() && c.site}
              </p>
              <p>
                {!stale() && c.policy
                  ? "Data terms · " + c.policy
                  : "Confirm privacy and deletion terms with the provider."}
              </p>
            </article>
          ))}
        </details>
      </section>
    </div>
  );
}
