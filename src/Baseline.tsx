import React from "react";
import type { Server } from "./model";
import { baseline } from "./scanSummary";

const join = (items?: string[]) =>
  items === undefined ? "unknown" : items.join(", ") || "none";
export function Baseline({ server: s }: { server: Server }) {
  const a = React.useMemo(() => baseline(s), [s]);
  const info = s.native?.inspection;
  const room = (id: string) =>
    s.rooms.find((c) => c.id === id)?.name ?? "unknown room";
  return (
    <section aria-label="Check Only findings">
      <h3>What the scan found</h3>
      <p>
        {info ? new Date(info.observed).toLocaleString() : "Time unknown"} ·{" "}
        {s.roles.length} roles · {a.categories.length} categories · {a.rooms}{" "}
        channels and other entries · {a.people ?? "unknown"} people ·{" "}
        {a.bots ?? "unknown"} bots
      </p>
      <p className="warn">
        Permission estimates only. No messages were read. Check archived
        threads, private membership and how roles are handed out separately.
        Missing details are unknown.
      </p>
      {!!(a.unknown.length + a.incomplete.length + a.unsupported.length) && (
        <p className="warn">
          Partial coverage. Preserve these settings.{" "}
          {!!a.unknown.length && (
            <>Unfamiliar permissions on {join(a.unknown)}. </>
          )}
          {!!a.incomplete.length && (
            <>Check room rules for {join(a.incomplete)}. </>
          )}
          {!!a.unsupported.length && (
            <>Unsupported entries · {join(a.unsupported)}.</>
          )}
        </p>
      )}
      <article>
        <h3>First, check who can bypass privacy</h3>
        <p>
          Besides the owner, {a.admins ?? "an unknown number of"} people have
          Administrator. Administrator bots · {join(a.adminBots)}. Roles with
          full control · {join(a.adminRoles)}. Confirm who still needs this
          power before changing room access.
        </p>
        <p>
          Members outside ownership, Administrator and Manage Server with
          permission to post and use commands and external apps together in a
          text area · {a.external ?? "unknown"}. Review public app responses.
        </p>
        <p>
          A visitor without roles can read history in {join(a.entry)}. They can
          post in {join(a.post)}. Check the path to staff help before gating
          access.
        </p>
      </article>
      <article>
        <h3>Before you sync</h3>
        <p>
          {a.sync.length} rooms differ from their category. Outside a category ·{" "}
          {join(a.loose)}. These estimates apply to each room separately.
          Nothing has been moved.
        </p>
        {a.sync.map((r, i) => (
          <p key={i}>
            <b>#{r.name}</b> · {r.detail}
          </p>
        ))}
      </article>
      <details>
        <summary>Category access and age checks</summary>
        <p>
          History estimates apply to the category rules. Rooms with differences
          can have a different audience. A role name does not switch on
          Discord’s age check. Verify each text room meant for adults.
        </p>
        {a.categories.map((c, i) => (
          <article key={i}>
            <b>{c.name}</b>
            <p>
              {c.synced} of {c.rooms} synced · {c.people ?? "unknown"} people
              with history permission · Bots with history permission ·{" "}
              {join(c.bots)}
            </p>
            <p>
              Text area age checks · {c.on} on, {c.off} off, {c.missing} unknown
            </p>
          </article>
        ))}
      </details>
      <details>
        <summary>Integrations and webhook destinations</summary>
        <p>
          Confirm which services still need access before removing any. Check
          their own dashboards for delivery. Credentials and invite codes are
          excluded.
        </p>
        <p>Integrations · {info?.integrations?.length ?? "unknown"}</p>
        {info?.integrations?.map((x) => (
          <p key={x.id}>
            {x.type} ·{" "}
            {s.roles.find(
              (r) =>
                (x.bot && r.botId === x.bot) || (x.role && r.id === x.role),
            )?.name ?? "unmatched"}{" "}
            ·{" "}
            {x.enabled === undefined
              ? "status unknown"
              : x.enabled
                ? "enabled"
                : "disabled"}
          </p>
        ))}
        <p>Webhooks · {info?.webhooks?.length ?? "unknown"}</p>
        {info?.webhooks?.map((x) => (
          <p key={x.id}>
            #{room(x.channel)} ·{" "}
            {x.type === 1
              ? "incoming"
              : x.type === 2
                ? "channel follower"
                : x.type === 3
                  ? "application"
                  : "unknown type"}
          </p>
        ))}
      </details>
      <p>
        To keep a copy, open Project → Encrypted projects &amp; backups and
        choose Full recovery backup. Include the member sample to reopen access
        counts. A backup cannot restore conversations or provider settings.
      </p>
    </section>
  );
}

export function AccessPreview({
  before,
  after,
}: {
  before: Server;
  after: Server;
}) {
  const [open, toggle] = React.useState(false);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Compare category history access</summary>
      {open && (
        <>
          <p>
            Estimates use the saved member sample. Check individual rooms with
            separate rules. Owners and administrators bypass private rooms. A
            new category has no history yet. No changes have been sent by this
            preview.
          </p>
          <div className="grid">
            {[before, after].map((server, i) => {
              const a = baseline(server);
              return (
                <section key={i}>
                  <h3>{i ? "Proposed access" : "Original access"}</h3>
                  <p>
                    Other people with Administrator · {a.admins ?? "unknown"}.
                    Administrator bots · {join(a.adminBots)}.
                  </p>
                  {!!(
                    a.unknown.length +
                    a.unsupported.length +
                    a.incomplete.length
                  ) && (
                    <p className="warn">
                      Partial coverage. Unfamiliar roles or permissions,
                      incomplete rooms or special entries need a separate check
                      in Discord.
                    </p>
                  )}
                  {a.categories.map((c, k) => (
                    <p key={k}>
                      <b>{c.name}</b> · {c.synced}/{c.rooms} synced · People{" "}
                      {c.people ?? "unknown"} · Bots {join(c.bots)}
                    </p>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      )}
    </details>
  );
}
