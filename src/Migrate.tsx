import React, { useState, useEffect } from "react";
import {
  modes,
  options,
  type Options,
  type Review,
  type Instruction,
  type LogView,
  type Outcome,
} from "./migration";
import { Picker, toggle } from "./controls";
import type { Project, Server } from "./model";
import type { Library } from "./catalog";
import { operations } from "./audits";

type Props = {
  p: Project;
  slot: string;
  live?: Server;
  lib: Library;
  ready: boolean;
  busy: boolean;
  go: (tab: string) => void;
  work: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
};
const explain: Record<string, string> = {
  "Keep current access":
    "Give current regular members the access role without checking them. Low disruption, but any unverified account can keep access.",
  "Verify everyone":
    "Remove the membership role until people verify. High disruption. Arrange help outside closed rooms first.",
  "Verify selected groups":
    "Keep only people with the trusted roles below. Check who assigns those roles. Everyone else loses this role.",
  "Phase in · return visit":
    "Recommended for most established communities. Give people time to verify. Come back after the deadline to review who still needs access. The date never runs a change.",
  "Phase in · resident bot":
    "Give people time to verify. Configure the deadline separately on a trusted resident bot. Test its role checks and fallback before relying on it.",
};
export function Migrate({
  p,
  slot,
  live,
  lib,
  ready,
  busy,
  go,
  work,
  refresh,
}: Props) {
  const [o, set] = useState<Options>(() => options.parse({})),
    [preview, show] = useState<Review>(),
    [logs, history] = useState<LogView[]>([]),
    [message, say] = useState(""),
    [pass, password] = useState(""),
    [timeouts, permit] = useState(false),
    [ack, approve] = useState(false),
    [risk, confirm] = useState(false),
    [remote, accessible] = useState(false),
    [undo, pick] = useState<string[]>([]),
    [challenge, match] = useState("");
  const update = (patch: Partial<Options>) => set({ ...o, ...patch });
  const rows = operations(p, lib, live);
  const roles = p.draft.roles.filter((r) => !r.managed && r.id !== p.draft.id);
  const managed = p.draft.rooms.filter(
    (c) =>
      c.type === 0 &&
      p.draft.rooms.some(
        (cat) => cat.id === c.parent_id && cat.policy === "bot",
      ),
  );
  const exception = managed.find((c) => c.id === o.exceptionRoom);
  const grants = p.draft.roles.filter(
    (r) =>
      !r.managed &&
      exception?.permission_overwrites.some(
        (x) => !x.type && x.id === r.id && BigInt(x.allow) & 1024n,
      ),
  );
  const phased = p.migration.startsWith("Phase in");
  const planMessage =
    "We’re updating server permissions. Chat and voice may be interrupted. Please wait for the all-clear and contact staff privately if you need help.";
  useEffect(() => {
    let mounted = true;
    window.desktop
      .call("migration", { cmd: "history", slot })
      .then((x) => {
        if (mounted) history(x.logs);
      })
      .catch(() => {
        if (mounted)
          say(
            "Could not read local run history. Check your saved project before continuing.",
          );
      });
    return () => {
      mounted = false;
    };
  }, [slot]);
  function request(cmd: Instruction["cmd"], id?: string, selected?: string[]) {
    work(async () => {
      const a: Instruction = {
        slot,
        cmd,
        id,
        options: o,
        pass,
        timeout: timeouts,
        ack,
        history: risk,
        remote,
        selected,
      };
      const x: Outcome = await window.desktop.call("migration", a);
      if (x.logs) history(x.logs);
      if (x.review) {
        show(x.review);
        permit(false);
        approve(false);
        confirm(false);
        accessible(false);
        match("");
      }
      if (x.label) match(x.label);
      if (cmd === "cancel" || (x.logs && !x.review)) {
        show(undefined);
        password("");
        match("");
        pick([]);
      }
      say(x.waiting ?? x.message ?? "");
      if (x.refresh) {
        set(options.parse({}));
        await refresh();
      }
    });
  }
  return (
    <section className="planner">
      <b>OWNER ONLY · INTERNAL TESTING</b>
      <h2>Apply and recover</h2>
      <p>
        Use a practice server. Review the backup and changes before approving.
        Ask other administrators to pause edits. Only the owner should approve a
        change.
      </p>
      {!ready && (
        <>
          <p>
            Open Project and start a migration visit. Use a dedicated bot at the
            top of Roles with Server Members Intent. Match the owner message and
            save the encrypted project first.
          </p>
          <button onClick={() => go("Project")}>Open Project</button>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <fieldset disabled={busy || !ready}>
        {!preview ? (
          <>
            <legend>1. Select the work</legend>
            {p.defense?.selected.length ? (
              <article>
                <b>Security settings · {p.defense.selected.length} selected</b>
                <p>
                  Apply these separately from layout changes. Review the before
                  and after values, alert readers and exemptions first.
                </p>
                <button className="primary" onClick={() => request("protect")}>
                  Preview security fixes
                </button>
              </article>
            ) : null}
            {!!managed.length && (
              <details>
                <summary>Repair one bot-managed room</summary>
                <p>
                  Use this only when a role can read a private ticket by
                  mistake. Pick the exact room and role. This separate preview
                  blocks View Channel for that role alone. It leaves personal
                  rules and other rooms untouched. Check protected staff below
                  first.
                </p>
                <Picker
                  label="Existing bot-managed room"
                  value={o.exceptionRoom}
                  change={(exceptionRoom) =>
                    update({ exceptionRoom, exceptionRole: "" })
                  }
                  items={[
                    { id: "", name: "Choose one ticket" },
                    ...managed.map((c) => ({
                      id: c.id,
                      name: "#" + c.name + " · " + c.id,
                    })),
                  ]}
                />
                <Picker
                  label="Unwanted View Channel grant"
                  value={o.exceptionRole}
                  change={(exceptionRole) => update({ exceptionRole })}
                  items={[
                    { id: "", name: "Choose one role" },
                    ...grants.map((r) => ({
                      id: r.id,
                      name: r.name + " · " + r.id,
                    })),
                  ]}
                />
                <button
                  disabled={!o.exceptionRole}
                  onClick={() => request("repair")}
                >
                  Preview just this repair
                </button>
                <p>
                  Another role or a personal grant may still open this room.
                  Review current readers in Security audit. For future rooms,
                  change the provider’s ticket template in Bot guides and test a
                  new ticket separately.
                </p>
              </details>
            )}
            {rows.map((row) => (
              <label key={row.id}>
                <input
                  type="checkbox"
                  checked={o.selected.includes(row.id)}
                  onChange={() =>
                    update({ selected: toggle(o.selected, row.id) })
                  }
                />
                {row.title}
                {row.blocked.length
                  ? " · Review required · " + row.blocked.join(", ")
                  : ""}
              </label>
            ))}
            {rows.length > 0 ? (
              <button
                onClick={() =>
                  update({
                    selected: o.selected.length ? [] : rows.map((r) => r.id),
                  })
                }
              >
                {o.selected.length
                  ? "Clear selection"
                  : "Select all for preview"}
              </button>
            ) : (
              <p>
                No layout edits. You can still recover a run or plan member
                access.
              </p>
            )}
            <p>
              Required categories, roles and synced rooms join the preview.
              Leave conflicts unchecked and review independent changes first.
            </p>
            <details>
              <summary>Member verification · optional</summary>
              <p>
                {explain[p.migration]} Choose another approach in Membership. No
                roles are assigned unless you choose one below. Separate
                encrypted recovery records expire in {p.retention ?? 30} days.
              </p>
              <Picker
                label="Membership role"
                value={o.members}
                items={[{ id: "", name: "Leave members unchanged" }, ...roles]}
                change={(members) => update({ members })}
              />
              {phased && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={o.finish}
                      onChange={(e) => update({ finish: e.target.checked })}
                    />
                    Return visit · finish verification using separate verified
                    roles
                  </label>
                  {!o.finish && (
                    <label>
                      Return date{" "}
                      <input
                        type="date"
                        value={o.deadline}
                        onChange={(e) => update({ deadline: e.target.value })}
                      />
                    </label>
                  )}
                </>
              )}
              {(o.finish || p.migration === "Verify selected groups") && (
                <>
                  <p>Keep access for members with any of these roles</p>
                  {roles
                    .filter((r) => r.id !== o.members)
                    .map((r) => (
                      <label key={r.id}>
                        <input
                          type="checkbox"
                          checked={o.trusted.includes(r.id)}
                          onChange={() =>
                            update({ trusted: toggle(o.trusted, r.id) })
                          }
                        />
                        {r.name}
                      </label>
                    ))}
                  <p>
                    Qualifying accounts in this scan ·{" "}
                    {live?.members
                      ?.flatMap((m, i) =>
                        !m.bot &&
                        !m.owner &&
                        m.roles.some((r) => o.trusted.includes(r))
                          ? ["Member " + (i + 1)]
                          : [],
                      )
                      .join(", ") || "None"}
                  </p>
                </>
              )}
              <p>
                Keep a private support route and manual staff approval
                available. Check each account’s other roles. Removing a badge
                may leave another way in.
              </p>
            </details>
            <details>
              <summary>Essential moderation roles</summary>
              <p>
                Select staff who must keep posting. The app also protects
                administrators, bots and roles with moderation powers. Check
                service integrations manually.
              </p>
              {roles.map((r) => (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={o.protected.includes(r.id)}
                    onChange={() =>
                      update({ protected: toggle(o.protected, r.id) })
                    }
                  />
                  {r.name}
                </label>
              ))}
            </details>
            <Picker
              label="2. Migration mode"
              value={o.mode}
              items={modes.map((name) => ({ name, id: name }))}
              change={(mode) => update({ mode: mode as Options["mode"] })}
            />
            <p>
              Start live to keep the server running. Defer moves that close
              access. Try Limited Maintenance for affected categories. Use Full
              Maintenance only if everyone needs a pause. Staff and emergency
              access must keep working.
            </p>
            {o.mode !== modes[0] && (
              <article>
                <b>Warn your members first</b>
                <p>{planMessage}</p>
                <button
                  onClick={() => window.desktop.call("copy", planMessage)}
                >
                  Copy optional announcement
                </button>
                <p>
                  Save a kit on another device first. It’s required for Full
                  Maintenance. Check your voice rooms, bots and webhooks during
                  the pause.
                </p>
              </article>
            )}
            <label>
              <input
                type="checkbox"
                checked={o.pilot}
                onChange={(e) => update({ pilot: e.target.checked })}
              />
              Start with a small pilot when possible · recommended
            </label>
            <button className="primary" onClick={() => request("plan")}>
              Check live settings and preview
            </button>
            <details>
              <summary>Recover on another device</summary>
              <p>
                Connect to the same server. Your kit describes planned
                restrictions. Compare with Discord before lifting any.
              </p>
              <label>
                Kit passphrase{" "}
                <input
                  type="password"
                  value={pass}
                  onChange={(e) => password(e.target.value)}
                />
              </label>
              <button
                disabled={pass.length < 12}
                onClick={() => request("openKit")}
              >
                Open Emergency Kit
              </button>
            </details>
          </>
        ) : (
          <>
            <legend>3. Check the exact plan</legend>
            <h3>
              {preview.name} · {preview.guild}
            </h3>
            <b>
              {preview.action} · {preview.mode}
            </b>
            <p>Plan fingerprint · {preview.digest.slice(0, 16)}</p>
            <p>
              {preview.count} remaining operations.{" "}
              {preview.pilot
                ? "Only the marked pilot will run. Inspect rooms and bots before continuing or undoing it."
                : "Each batch of up to five is checked before continuing."}{" "}
              A separate encrypted local backup is checked before writes.
            </p>
            {[...preview.warnings, ...preview.lines].map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            {preview.maintenance && (
              <article>
                <h3>Emergency Recovery Kit</h3>
                <p>
                  Save the encrypted backup and its phone guide somewhere
                  accessible on another device. Use a separate passphrase of at
                  least 12 characters. Keep it available. The kit cannot confirm
                  which changes ran.
                </p>
                <label>
                  New kit passphrase{" "}
                  <input
                    type="password"
                    value={pass}
                    onChange={(e) => password(e.target.value)}
                  />
                </label>
                <button
                  disabled={pass.length < 12}
                  onClick={() => request("kit", preview.id)}
                >
                  Save and validate kit
                </button>
                {preview.kit && (
                  <label>
                    <input
                      type="checkbox"
                      checked={remote}
                      onChange={(e) => accessible(e.target.checked)}
                    />
                    I can open both files from another device.
                  </label>
                )}
              </article>
            )}
            {preview.history && (
              <label className="warn">
                <input
                  type="checkbox"
                  checked={risk}
                  onChange={(e) => confirm(e.target.checked)}
                />
                I explicitly approve sharing old history with the new readers
                shown. Undo cannot take back what they read. I considered
                creating empty rooms.
              </label>
            )}
            {preview.timeout && (
              <label className="warn">
                <input
                  type="checkbox"
                  checked={timeouts}
                  onChange={(e) => permit(e.target.checked)}
                />
                I separately approve automatic timeouts for the rules and
                durations shown. Mistakes can silence innocent members.
              </label>
            )}
            {challenge && (
              <p className="warn">
                Match {challenge} and the fingerprint in Discord. React with ✅
                only if the scope is correct, then confirm again.
              </p>
            )}
            <label>
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => approve(e.target.checked)}
              />
              I approve the listed changes, risks and any temporary restrictions
              on member, voice and integration access. I have a staff recovery
              contact.
            </label>
            <button onClick={() => request("cancel")}>Discard preview</button>
            <button
              className="primary"
              disabled={
                (preview.timeout && !timeouts) ||
                !preview.count ||
                !ack ||
                (preview.history && !risk) ||
                (preview.mode === modes[2] && (!remote || !preview.kit))
              }
              onClick={() => request("run", preview.id)}
            >
              {challenge
                ? "Confirm matching request"
                : preview.pilot
                  ? "Approve pilot"
                  : "Approve actual changes"}
            </button>
          </>
        )}
      </fieldset>
      <h3>Run history and recovery</h3>
      <p>
        Check again after interruptions. Unverified means Discord may have
        applied a request. Never repeat a creation blindly. Check later staff
        edits. Lift remaining restrictions before undoing permanent changes. New
        rooms and roles stay for manual review.
      </p>
      {logs.map((x) => (
        <article key={x.id}>
          <b>
            {x.action} · {x.mode} · {x.date}
          </b>
          <p>
            {x.state} {x.deadline && "Return on " + x.deadline}
          </p>
          {x.summary.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {x.steps.map((op) => (
            <label key={op.id}>
              {op.canUndo && (
                <input
                  type="checkbox"
                  checked={undo.includes(op.id)}
                  onChange={() => pick(toggle(undo, op.id))}
                />
              )}{" "}
              {op.status} · {op.title}
              {op.status === "Conflict"
                ? " · Compare staff edits before replanning."
                : op.status === "Failed"
                  ? " · Check the cause, then recheck the server."
                  : op.status === "Unverified"
                    ? " · Check whether Discord applied this before continuing."
                    : op.status === "Pending"
                      ? " · Waiting for previous checks."
                      : " · Check in Discord."}
            </label>
          ))}
          <fieldset disabled={busy || !ready || !!preview}>
            {x.state !== "Complete" && !x.state.startsWith("Stopped") && (
              <>
                <button onClick={() => request("resume", x.id)}>
                  {x.state.startsWith("Pilot verified")
                    ? "Accept pilot and preview remaining batches"
                    : "Recheck and resume"}
                </button>
                <button onClick={() => request("stop", x.id)}>
                  Keep completed work and stop
                </button>
              </>
            )}
            {(x.action === "Migration" || x.action === "Security") && (
              <>
                {x.state !== "Complete" && x.mode !== modes[0] && (
                  <button onClick={() => request("restore", x.id)}>
                    Check remaining restrictions
                  </button>
                )}
                <button
                  onClick={() =>
                    request(
                      "undo",
                      x.id,
                      undo.filter((id) => x.steps.some((s) => s.id === id)),
                    )
                  }
                >
                  Preview{" "}
                  {undo.some((id) => x.steps.some((s) => s.id === id))
                    ? "selected undo"
                    : "session undo"}
                </button>
              </>
            )}
          </fieldset>
        </article>
      ))}
    </section>
  );
}
