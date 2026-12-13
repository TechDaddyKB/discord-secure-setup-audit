import React, { useState, useEffect } from "react";
import { type Project, compare } from "./model";
import { Picker, toggle } from "./controls";
import type { Library } from "./catalog";
import {
  prepare,
  privacy,
  profiles,
  reviewFile,
  checkpoint,
  log,
  type Privacy,
} from "./transfer";
import { finish, suggestions, stage, preview } from "./proposals";
import { operations } from "./audits";

type Props = {
  p: Project;
  slot: string;
  password: string;
  lib: Library;
  saved: boolean;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  say: (msg: string) => void;
  edit: (fn: (x: Project) => void) => void;
  forget: () => void;
};
const api = window.desktop;
const fields: Record<keyof Privacy, string> = {
  roles: "Role names",
  categories: "Category and template names",
  server: "Server name",
  rooms: "Channel names",
  identifiers: "Discord server, role and channel IDs",
  counts: "Aggregate member count",
  messages: "Message templates",
  comments: "Review comments",
};
const date = (value: number | string) => new Date(value).toLocaleString();
function Check({
  value,
  change,
  label,
}: {
  value: boolean;
  change: (v: boolean) => void;
  label: string;
}) {
  return (
    <label>
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => change(e.target.checked)}
      />
      {label}
    </label>
  );
}
function Share(props: Props) {
  const { p, lib, password, run, say, slot, edit, saved, busy } = props;
  const [profile, setProfile] = useState(profiles[0]),
    [options, change] = useState(privacy()),
    [ref, renew] = useState(() => crypto.randomUUID());
  const outgoing = p.review ? undefined : prepare(p, options, lib, ref);
  const kind = p.review ? "return" : "plan";
  const packet = reviewFile(outgoing?.packet ?? p, kind);
  return (
    <section>
      <h3>
        {p.review ? "Return your suggestions" : "Share a plan for review"}
      </h3>
      {outgoing && (
        <>
          <Picker
            label="Who will review it?"
            items={profiles.map((name) => ({ id: name, name }))}
            value={profile}
            change={(x) => {
              setProfile(x);
              change(privacy(x));
            }}
          />
          {(Object.keys(fields) as (keyof Privacy)[]).map((k) => (
            <Check
              key={k}
              label={fields[k]}
              value={options[k]}
              change={(v) => change({ ...options, [k]: v })}
            />
          ))}
          <p>
            Role purposes and permission settings are included. Personal rules,
            audit history, member details, recovery records and private notes
            stay out. Keep the original project to match returned suggestions.
          </p>
        </>
      )}
      {p.review && (
        <p>
          Use the editors to propose changes. Write your suggestions in Review
          comments. Your private notes and local history stay here. This file
          gives no authority to change Discord.
        </p>
      )}
      <p className="warn">
        Read the exact contents below. Custom purposes, names, comments, message
        templates and even a distinctive layout can identify a community. Remove
        secrets and personal details before sharing. Channel topics are never
        included.
      </p>
      <p>
        Sending {packet.draft.roles.length} roles, {packet.draft.rooms.length}{" "}
        categories and rooms, {packet.policies?.length ?? 0} policies,{" "}
        {packet.presets?.length ?? 0} templates and{" "}
        {packet.review?.findings.length} findings. No member list.
      </p>
      <textarea
        readOnly
        aria-label="Share preview"
        value={JSON.stringify(packet, null, 2)}
      />
      {!saved && outgoing && (
        <p>Save locally first to keep the private matching information.</p>
      )}
      <button
        disabled={busy || password.length < 12 || (!!outgoing && !saved)}
        onClick={() =>
          run(async () => {
            const ok = await api.call(
              "export",
              packet,
              password,
              slot,
              { kind },
              outgoing?.sent,
            );
            if (ok && outgoing) {
              edit((x) => {
                (x.sent ??= []).push(outgoing.sent);
                log(x, "Sent a " + profile + " plan");
              });
              renew(crypto.randomUUID());
            }
            say(
              ok
                ? outgoing
                  ? "Plan exported. Keep this project for the reply."
                  : "Review returned to an encrypted file."
                : "Export canceled.",
            );
          })
        }
      >
        {p.review ? "Save return review" : "Save review"}
      </button>
    </section>
  );
}
function Inbox({
  props,
  input,
  close,
}: {
  props: Props;
  input: Project;
  close: () => void;
}) {
  const { p, edit, lib, say } = props;
  const [accepted, choose] = useState<number[]>([]),
    [override, allow] = useState(false);
  const rows = suggestions(p, input);
  const conflict = rows.some((r, i) => r.conflict && accepted.includes(i));
  let issue = "",
    lines: string[] = [];
  try {
    const next = stage(p, rows, accepted, override);
    lines = preview(p, next);
    for (const row of operations(next, lib))
      lines.push(
        ...[...row.blocked, ...row.review, ...row.tips].map(
          (x) => row.title + " · " + x,
        ),
        ...row.risk.map((x) => x + " · Verify assignment in Compare."),
      );
  } catch (e) {
    issue = e instanceof Error ? e.message : "Review this selection.";
  }
  const sent = p.sent!.find((x) => x.id === input.review!.id)!;
  return (
    <section>
      <h3>Review returned suggestions</h3>
      <p>
        Sent {date(sent.date)}. Nothing is selected yet. Checked suggestions
        enter the draft together. Unchecked suggestions are rejected when you
        finish. You can reopen the returned file.
      </p>
      {input.comments && (
        <article>Reviewer comments · {input.comments}</article>
      )}
      <button
        onClick={() => choose(rows.flatMap((r, i) => (r.conflict ? [] : [i])))}
      >
        Select all without conflicts
      </button>
      <button onClick={() => choose([])}>Reject all</button>
      {!rows.length && <p>No new changes.</p>}
      {rows.map((r, i) => {
        let impact: string[];
        try {
          impact = preview(p, stage(p, rows, [i], true));
        } catch {
          impact = ["Check dependencies before accepting."];
        }
        return (
          <article key={i}>
            <Check
              label={r.label}
              value={accepted.includes(i)}
              change={() => {
                allow(false);
                choose(toggle(accepted, i));
              }}
            />
            {r.conflict && (
              <strong className="warn">
                Conflict · your draft differs from the sent plan.
              </strong>
            )}
            <p>Sent · {r.before}</p>
            <p>Now · {r.current}</p>
            <p>Proposed · {r.after}</p>
            {impact.map((x) => (
              <p key={x}>{x}</p>
            ))}
          </article>
        );
      })}
      {conflict && (
        <Check
          label="Use selected suggestions over my conflicting draft choices"
          value={override}
          change={allow}
        />
      )}
      <h3>Combined effect</h3>
      <p>
        Policy suggestions wait in Category policies for your confirmation.
        Template edits stay separate until you stage their updates.
      </p>
      {lines.map((x, i) => (
        <p key={i}>{x}</p>
      ))}
      {issue && <p role="alert">{issue}</p>}
      <button
        disabled={!!issue || p.mode === "Check Only" || !rows.length}
        onClick={() => {
          const next = finish(p, input, accepted, override);
          edit((x) => Object.assign(x, next));
          close();
          say(
            "Review recorded. Open Compare to check the draft. Discord has not changed.",
          );
        }}
      >
        Accept {accepted.length} and reject {rows.length - accepted.length}
      </button>
      <button onClick={close}>Close without deciding</button>
    </section>
  );
}
function Recovery({ p, slot, edit, run, saved, say, forget }: Props) {
  const [rows, show] =
      useState<{ created: number; expires: number; count: number }[]>(),
    [days, setDays] = useState(String(p.retention ?? 30));
  const refresh = async (action?: string) =>
    show(await api.call("records", slot, p.base.id, action, Number(days)));
  useEffect(() => {
    if (saved) {
      const load = () => refresh().catch(() => show(undefined));
      load();
      const timer = setInterval(load, 60000);
      return () => clearInterval(timer);
    }
  }, [saved, slot]);
  return (
    <section>
      <h3>Keep a way back</h3>
      <p>
        A configuration backup remembers settings without the member list. Open
        Compare to check changes before considering a restore. No messages are
        backed up.
      </p>
      <button
        onClick={() =>
          edit((x) => {
            checkpoint(x, x.draft);
            log(x, "Saved draft configuration");
          })
        }
      >
        Save draft configuration
      </button>
      {p.backups?.map((b, i) => (
        <details key={i}>
          <summary>
            Configuration {i + 1} · {date(b.date)}
          </summary>
          <p>
            {b.settings.roles.length} roles · {b.settings.rooms.length}{" "}
            categories and rooms
          </p>
          {compare(p.draft, b.settings).map((x, i) => (
            <p key={i}>{x}</p>
          ))}
          <textarea
            readOnly
            aria-label="Saved settings"
            value={JSON.stringify(b.settings, null, 2)}
          />
        </details>
      ))}
      <h3>Member privacy</h3>
      <p>
        Remove sampled roles and in-memory usernames from this project. Separate
        undo records stay encrypted. To check individual access again, run a
        deep scan.
      </p>
      <button onClick={forget}>Remove member sample</button>
      <p>
        Optional undo records hold previous assignments and member IDs. They
        expire after 30 days by default. Shortening or deleting them can make
        those assignments impossible to restore. Exported copies elsewhere
        cannot be deleted here.
      </p>
      <label>
        Days to keep new undo records{" "}
        <input
          type="number"
          min="1"
          max="3650"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </label>
      <button
        disabled={!Number.isInteger(+days) || +days < 1 || +days > 3650}
        onClick={() => edit((x) => (x.retention = Number(days)))}
      >
        Save retention
      </button>
      {!rows ? (
        <p>Save and unlock this project to check recovery records.</p>
      ) : !rows.length ? (
        <p>No active member recovery records.</p>
      ) : (
        <>
          {rows.map((r, i) => (
            <p key={i}>
              {r.count} previous assignment{r.count === 1 ? "" : "s"} · saved{" "}
              {date(r.created)} · expires {date(r.expires)}
            </p>
          ))}
          <button
            disabled={Number(days) !== (p.retention ?? 30)}
            onClick={() => {
              if (
                confirm(
                  "Shorten existing deadlines? Expired assignments will be removed immediately.",
                )
              )
                run(async () => {
                  await refresh("shorten");
                  say("Earlier deadlines applied.");
                });
            }}
          >
            Shorten existing deadlines
          </button>
          <button
            onClick={() => {
              if (
                confirm(
                  "Delete all local undo records? Previous member assignments may be lost permanently.",
                )
              )
                run(async () => {
                  await refresh("delete");
                  say("Local undo records deleted.");
                });
            }}
          >
            Delete undo records
          </button>
        </>
      )}
      {p.proposedPolicies?.map((y) => (
        <p key={y.id}>
          Check the proposed policy for{" "}
          {p.draft.rooms.find((r) => r.id === y.id)?.name} in Security audit →
          Category policies.
        </p>
      ))}
      <details>
        <summary>Project history</summary>
        {p.history?.map((h, i) => (
          <p key={i}>
            {date(h.date)} · {h.event}
          </p>
        ))}
      </details>
    </section>
  );
}
export function Files(props: Props) {
  const { p, password, run, say, slot, busy, saved } = props;
  const [full, select] = useState(false),
    [members, retain] = useState(false),
    [backups, include] = useState(false),
    [input, read] = useState<Project>();
  if (p.review) return <Share {...props} />;
  return (
    <>
      <section>
        <h3>Move or back up your project</h3>
        <label>
          Export type{" "}
          <select
            value={full ? "full" : "portable"}
            onChange={(e) => select(e.target.value === "full")}
          >
            <option value="portable">Portable project</option>
            <option value="full">Full recovery backup</option>
          </select>
        </label>
        <p>
          Includes identifiers, private notes, findings, audit history and
          previous review mappings. Protect the password separately. No bot
          credentials or execution approvals.
        </p>
        <Check
          label="Include optional member sample"
          value={members}
          change={retain}
        />
        {!members && (
          <p>
            Run a deep scan on the other computer to check individual access.
          </p>
        )}
        {full ? (
          <p className="warn">
            Includes all saved settings and unexpired undo records, even with
            the sample unchecked. These contain member IDs and previous roles.
            Import keeps the original expiration dates. The app cannot erase
            copies you store elsewhere.
          </p>
        ) : (
          <Check
            label="Include configuration backups"
            value={backups}
            change={include}
          />
        )}
        <button
          disabled={busy || password.length < 12 || (full && !saved)}
          onClick={() =>
            run(async () =>
              say(
                (await api.call("export", p, password, slot, {
                  kind: full ? "full" : "portable",
                  members,
                  backups,
                }))
                  ? "Encrypted backup exported."
                  : "Export canceled.",
              ),
            )
          }
        >
          Export encrypted backup
        </button>
      </section>
      <details>
        <summary>Share a sanitized plan</summary>
        <Share {...props} />
      </details>
      <section>
        <h3>Receive a review</h3>
        <p>
          Use the password for the returned file. Compare suggestions with your
          original invitation and current draft.
        </p>
        <button
          disabled={busy || password.length < 12 || !p.sent?.length}
          onClick={() =>
            run(async () => {
              const reply = await api.call("import", password);
              if (!reply) {
                say("Import canceled.");
                return;
              }
              suggestions(p, reply);
              read(reply);
              say("Review opened offline.");
            })
          }
        >
          Open returned review
        </button>
        {input && (
          <Inbox props={props} input={input} close={() => read(undefined)} />
        )}
      </section>
      <Recovery {...props} />
    </>
  );
}
