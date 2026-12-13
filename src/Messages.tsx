import React, { useState } from "react";
import type { Project } from "./model";
import {
  config,
  draft,
  links,
  observedChange,
  put,
  suggestions,
  titles,
  type Posts,
} from "./posts";
import { path } from "./handoff";
type Props = {
  p: Project;
  slot: string;
  ready: boolean;
  busy: boolean;
  work: (fn: () => Promise<void>) => void;
  edit: (fn: (x: Project) => void) => void;
};
type Preview = {
  digest: string;
  destination: string;
  before?: string;
  after: string;
  changed: boolean;
  verb: string;
};
export function Messages({ p, slot, ready, busy, work, edit }: Props) {
  const [i, select] = useState(0),
    [preview, show] = useState<Preview>(),
    [label, match] = useState(""),
    [ack, agree] = useState(false),
    [message, note] = useState(""),
    [recovery, identify] = useState("");
  const a = p.posts,
    d = draft(p, i),
    r = a?.receipts[i],
    o = a?.owners[i],
    s = p.draft,
    l = links(p);
  const rooms = s.rooms.filter((c) => c.type === 0);
  function reset() {
    show(undefined);
    match("");
    agree(false);
    note("");
    identify("");
  }
  function change(fn: (x: Project, b: Posts) => void) {
    reset();
    edit((x) => fn(x, config(x)));
  }
  function post(action: string) {
    work(async () => {
      const result = await window.desktop.call("publish", {
        slot,
        index: i,
        action,
        digest: preview?.digest,
        message: recovery || undefined,
      });
      if (result.waiting) {
        note(result.waiting);
        return;
      }
      if (result.receipt) {
        change((_, b) => put(b.receipts, i, result.receipt));
      }
      if (result.preview) {
        reset();
        show(result.preview);
      }
      if (result.label) match(result.label);
      note(result.message ?? "");
    });
  }
  const update = (x: Project, v: string) => {
    while (x.messages.length <= i) x.messages.push("");
    x.messages[i] = v;
  };
  const text = (v: string) => <div className="post-text">{v}</div>;
  if (p.review)
    return (
      <section>
        <h2>Review shared wording</h2>
        {!p.messages.length && <p>No message text was shared.</p>}
        {p.messages.map((v, j) => (
          <label key={j}>
            {titles[j]}
            <textarea
              maxLength={2000}
              value={v}
              onChange={(e) => edit((x) => (x.messages[j] = e.target.value))}
            />
          </label>
        ))}
      </section>
    );
  const stale = (j: number) => draft(p, j).stale || observedChange(p, j);
  return (
    <section>
      <h2>Channel messages</h2>
      <p>
        Post as yourself so you can edit the message in Discord later. Start
        with one room. Check who can see it before sharing names or links.
      </p>
      <nav aria-label="Message type">
        {titles.map((name, j) => (
          <button
            key={j}
            disabled={busy}
            aria-pressed={i === j}
            onClick={() => {
              reset();
              select(j);
            }}
          >
            {name}
            {a?.receipts[j]?.pending
              ? " · Check delivery"
              : stale(j)
                ? " · Review changes"
                : ""}
          </button>
        ))}
      </nav>
      <fieldset disabled={busy} className="post-fields">
        <label>
          Destination for {titles[i]}{" "}
          <select
            disabled={!!r || !!o}
            value={a?.destinations[i] ?? ""}
            onChange={(e) =>
              change((_, b) => put(b.destinations, i, e.target.value || null))
            }
          >
            <option value="">Choose a text room</option>
            {rooms.map((c) => (
              <option key={c.id} value={c.id}>
                {path(s, c)}
              </option>
            ))}
          </select>
        </label>
        {stale(i) && (
          <p className="warn">
            Review changes. The wording, rules, service or linked rooms and
            roles differ. Check names written by hand. Use Compare if Discord
            and your draft disagree.
          </p>
        )}
        <details>
          <summary>Personalize names and verification</summary>
          <p>
            Names in braces follow your selections across messages. Your other
            words stay as you wrote them. Use only a service you have actually
            set up.
          </p>
          {(["rules", "verification", "help"] as const).map((k) => (
            <label key={k}>
              {"{" + k + "}"} room{" "}
              <select
                value={l[k] ?? ""}
                onChange={(e) =>
                  change((_, b) => (b[k] = e.target.value || undefined))
                }
              >
                <option value="">Use suggested room</option>
                {rooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {path(s, c)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            {"{role}"} after verification{" "}
            <select
              value={l.role ?? ""}
              onChange={(e) =>
                change((_, b) => (b.role = e.target.value || undefined))
              }
            >
              <option value="">Use Bot guides selection</option>
              {s.roles
                .filter((x) => !x.managed && x.id !== s.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.id}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {"{service}"} verification name{" "}
            <input
              maxLength={100}
              value={a?.service ?? ""}
              placeholder={l.service || "Enter the service or process"}
              onChange={(e) =>
                change((_, b) => (b.service = e.target.value || undefined))
              }
            />
          </label>
          <p>
            Leave the name blank to follow Bot guides. Use {"{server}"} for the
            server name.
          </p>
          {text(suggestions[i])}
          <button
            onClick={() =>
              change((x) =>
                update(
                  x,
                  [x.messages[i], suggestions[i]].filter(Boolean).join("\n"),
                ),
              )
            }
            disabled={
              (p.messages[i]?.length ?? 0) + suggestions[i].length + 1 > 2000
            }
          >
            Append example to my words
          </button>
        </details>
        <div className="grid">
          <div>
            <label>
              {titles[i]} wording
              <textarea
                rows={6}
                maxLength={2000}
                value={p.messages[i] ?? ""}
                onChange={(e) => change((x) => update(x, e.target.value))}
              />
            </label>
            <small>Add a name at the end</small>
            <div className="row">
              {[
                "server",
                "rules",
                "verification",
                "role",
                "service",
                "help",
              ].map((k) => (
                <button
                  key={k}
                  disabled={(p.messages[i]?.length ?? 0) + k.length + 3 > 2000}
                  onClick={() =>
                    change((x) =>
                      update(x, (x.messages[i] ?? "") + " {" + k + "}"),
                    )
                  }
                >
                  {"{" + k + "}"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3>Final text {d.room && "in #" + d.room.name}</h3>
            {text(d.body)}
            <small>
              {d.body.length} / 2,000 · Discord may style text differently.
            </small>
            {d.issues.map((v, j) => (
              <p className="warn" key={j}>
                {v}
              </p>
            ))}
          </div>
        </div>
        {d.saved && (
          <article>
            <b>
              {o
                ? "Last marked as posted by you"
                : "Original bot " +
                  r?.bot +
                  " · Post " +
                  (r?.id ?? "unconfirmed")}
            </b>
            {text(d.saved.text)}
            {r?.prior && (
              <details>
                <summary>Previous wording for recovery</summary>
                {text(r.prior)}
                <button onClick={() => change((x) => update(x, r.prior!))}>
                  Load previous text into editor
                </button>
              </details>
            )}
          </article>
        )}
        {!r && (
          <>
            <button
              className="primary"
              disabled={!d.canCopy}
              onClick={() =>
                work(async () => {
                  await window.desktop.call("copy", d.body);
                  note("Copied. Check the room before pasting.");
                })
              }
            >
              Copy message
            </button>
            <p>
              {o
                ? "In Discord, open your existing post → More → Edit Message. Paste the reviewed wording and save. The bot will never edit your post."
                : "Paste into the chosen room yourself. Mark it only after you send it. This locks the destination to prevent a second post."}
            </p>
            <button
              disabled={!!d.issues.length || (!!o && !d.stale)}
              onClick={() =>
                change((_, b) =>
                  put(b.owners, i, {
                    room: d.room!.id,
                    text: d.body,
                    stamp: d.stamp,
                  }),
                )
              }
            >
              {o ? "I edited my original post" : "I posted this myself"}
            </button>
          </>
        )}
        {!o && (
          <article>
            <h3>
              {r ? "Check the bot’s post" : "Optional · Post with the bot"}
            </h3>
            <p>
              You cannot edit a bot’s post in Discord. Only the same bot can
              edit its message. We check just the designated post. No chat
              history is collected. Bot posts disable mentions. Check for an
              existing post yourself first.
            </p>
            {!ready ? (
              <p>
                Save an owner project and use Project → Migration visit on a
                practice server. Complete the scan first.
              </p>
            ) : r?.pending ? (
              <>
                <p className="warn">
                  Delivery uncertain. Check Discord first. Do not post again.
                </p>
                {!r.id && (
                  <label>
                    Message ID from Discord (Developer Mode → Copy Message ID)
                    <input
                      value={recovery}
                      onChange={(e) => identify(e.target.value)}
                    />
                  </label>
                )}
                <button
                  disabled={!r.id && !/^\d{16,21}$/.test(recovery)}
                  onClick={() => post("recover")}
                >
                  Check delivery without sending
                </button>
              </>
            ) : (
              <>
                <button
                  disabled={!!d.issues.length}
                  onClick={() => post("preview")}
                >
                  Check Discord and preview
                </button>
                {preview && (
                  <>
                    <h3>{preview.verb}</h3>
                    <p>
                      {preview.destination} · Plan {preview.digest.slice(0, 16)}
                    </p>
                    {preview.changed && (
                      <p className="warn">
                        Discord has different wording. Copy any custom changes
                        back into your draft and review again before replacing
                        it.
                      </p>
                    )}
                    {preview.before && (
                      <>
                        <b>Currently on Discord</b>
                        {text(preview.before)}
                        {preview.changed && (
                          <button
                            onClick={() =>
                              change((x) => update(x, preview.before!))
                            }
                          >
                            Start with Discord’s wording instead
                          </button>
                        )}
                      </>
                    )}
                    <b>Proposed text</b>
                    {text(preview.after)}
                    {!label ? (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            checked={ack}
                            onChange={(e) => agree(e.target.checked)}
                          />{" "}
                          I checked the destination, audience and final wording.{" "}
                          {preview.before
                            ? "Keep this exact post."
                            : "There is no existing post to update."}
                        </label>
                        <button disabled={!ack} onClick={() => post("approve")}>
                          {preview.before === preview.after
                            ? "Record matching text"
                            : "Approve this post"}
                        </button>
                      </>
                    ) : (
                      <>
                        <p>
                          Match request {label} and this plan in your bot’s
                          private message. React with ✅ within three minutes
                          only if both match.
                        </p>
                        <button onClick={() => post("send")}>
                          Verify approval and publish
                        </button>
                      </>
                    )}
                    <button onClick={reset}>Discard preview</button>
                  </>
                )}
              </>
            )}
          </article>
        )}
      </fieldset>
      <div role="status">{message}</div>
    </section>
  );
}
