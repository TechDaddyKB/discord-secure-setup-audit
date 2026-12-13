import { Security, Queue, Updates } from "./Security";
import { report, operations, scope } from "./audits";
import type { LibraryState } from "./catalog";
import type { Placement } from "../desktop/discord";
import { assess } from "./review";
import { Files } from "./Files";
import { checkpoint, log, track } from "./transfer";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  access,
  changeRule,
  view,
  send,
  history,
  sync,
  follows,
  rules,
  external,
  type Project,
  type Server,
} from "./model";
import { generate, memberships, templates } from "./templates";
declare global {
  interface Window {
    desktop: {
      call: (action: string, ...args: any[]) => Promise<any>;
      notice: (fn: (msg: { message: string; ended: boolean }) => void) => void;
    };
  }
}
const api = window.desktop;
function choose(
  label: string,
  value: string,
  opts: string[],
  fn: (v: string) => void,
) {
  return (
    <label>
      {label}{" "}
      <select value={value} onChange={(e) => fn(e.target.value)}>
        {opts.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function tick(label: string, v: boolean, fn: (v: boolean) => void) {
  return (
    <label>
      <input
        type="checkbox"
        checked={v}
        onChange={(e) => fn(e.target.checked)}
      />{" "}
      {label}
    </label>
  );
}
function App() {
  const [memberLabels, showLabels] = useState<Record<string, string>>({});
  const [library, setLibrary] = useState<LibraryState>();
  useEffect(() => {
    api.call("library").then((data) => {
      setLibrary(data);
      api
        .call("library", true)
        .then(() => api.call("library"))
        .then(setLibrary);
    });
  }, []);
  const [recoveryCode, enterCode] = useState(""),
    [recoveryState, setRecovery] = useState<"offer" | "active" | "later">(
      "offer",
    ),
    [preview, setPreview] = useState<string[]>([]);
  const [newPass, typePassword] = useState("");
  const [original, rememberOriginal] = useState<Project>();
  const [p, set] = useState<Project>(),
    [tab, go] = useState("Guided"),
    [msg, say] = useState(""),
    [saved, save] = useState(""),
    [secure, protect] = useState<boolean>(),
    [projects, list] = useState<{ id: string; updated: number }[]>([]),
    [last, recent] = useState(""),
    [slot, id] = useState<string>(crypto.randomUUID()),
    [pass, key] = useState(""),
    [portable, password] = useState(""),
    [retain, keep] = useState(false);
  const [name, title] = useState("My community"),
    [features, featuresSet] = useState(["General Community"]),
    [membership, join] = useState("Verified"),
    [onboarding, onboard] = useState(false);
  const [token, secret] = useState(""),
    [guild, target] = useState(""),
    [label, match] = useState(""),
    [placement, place] = useState<Placement>(),
    [warning, warn] = useState(""),
    [interrupted, interrupt] = useState(false),
    [retry, again] = useState(false),
    [snapshot, snapshotSet] = useState<Server>(),
    [visitMode, visitCheck] = useState(true),
    [connected, connect] = useState(false),
    [deep, depth] = useState(false),
    [live, stay] = useState(false),
    [timeout, minutes] = useState(15),
    [remember, persist] = useState(false),
    [check, only] = useState(true),
    [consent, agree] = useState(false);
  const [capture, record] = useState(false);
  const [roles, pick] = useState<string[]>([]),
    [busy, wait] = useState(false);
  async function run(fn: () => Promise<void>) {
    wait(true);
    say("Working…");
    try {
      await fn();
    } catch (e) {
      say(String(e).replace(/^.*Error: /, ""));
    } finally {
      wait(false);
    }
  }
  function resetVisit() {
    connect(false);
    match("");
    place(undefined);
    warn("");
    persist(false);
    agree(false);
    secret("");
    again(false);
    api.call("status").then((x) => {
      minutes(x.minutes);
      interrupt(x.interrupted);
    });
  }
  useEffect(() => {
    api.call("status").then((x) => {
      interrupt(x.interrupted);
      protect(x.secure);
      minutes(x.minutes);
      recent(x.last);
    });
    api.notice((m) => {
      if (m.ended) {
        resetVisit();
        say(m.message);
      } else warn(m.message);
    });
    const active = () => api.call("activity");
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    return () => {
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
    };
  }, []);
  useEffect(() => {
    if (!p) return;
    if (p === original && retain === !!p.draft.members) {
      save("Saved locally · encrypted");
      return;
    }
    if ((!secure && !pass) || (pass && pass.length < 12)) {
      save("Unsaved · set a passphrase of at least 12 characters.");
      return;
    }
    save("Saving…");
    let current = true;
    api
      .call("save", p, pass, slot, retain)
      .then((result) => {
        if (!current) return;
        if (result.recovery) setRecovery("active");
        recent(slot);
        save("Saved locally · encrypted");
      })
      .catch(() => {
        if (current) save("Save failed. Export a backup before closing.");
      });
    return () => {
      current = false;
    };
  }, [p, slot, pass, secure, retain]);
  useEffect(() => {
    if (!p) api.call("projects").then(list);
  }, [p]);
  useEffect(() => {
    let current = true;
    setPreview([]);
    if (tab === "Compare" && p)
      api
        .call("preview", p)
        .then((lines) => {
          if (current) setPreview(lines);
        })
        .catch(() => say("Preview unavailable. Check the draft."));
    return () => {
      current = false;
    };
  }, [p, tab]);
  if (secure === undefined || !library)
    return <main role="status">Checking secure storage…</main>;
  const lib = library.current;
  function start(x: Project, uid = crypto.randomUUID() as string) {
    if (!x.review && !x.backups && !x.history) {
      checkpoint(x, x.base);
      log(x, "Started project");
    }
    if (!x.reports?.length)
      x.reports = [report(x, x.draft, lib, "Initial audit")];
    rememberOriginal(undefined);
    typePassword("");
    snapshotSet(undefined);
    setRecovery("offer");
    enterCode("");
    save("Saving…");
    set(x);
    pick([]);
    id(uid);
    go("Guided");
    say("");
  }
  async function resume(uid: string) {
    const { data, recovery } = await api.call("resume", pass, uid);
    start(data);
    rememberOriginal(data);
    keep(!!data.draft.members);
    if (recovery) setRecovery("active");
    id(uid);
  }
  function edit(fn: (x: Project) => void) {
    if (!p) return;
    const x = structuredClone(p);
    fn(x);
    track(p, x);
    rememberOriginal(undefined);
    say("");
    set(x);
  }
  function toggle(v: string[], k: string) {
    return v.includes(k) ? v.filter((x) => x !== k) : [...v, k];
  }
  const s = p?.draft,
    locked = p?.mode === "Check Only";
  const status = (
    <>
      <div role="status">{msg}</div>
      {p && <small>{saved}</small>}
    </>
  );
  async function visitTask(fn: () => Promise<void>) {
    await run(async () => {
      try {
        await fn();
      } catch (e) {
        const state = await api.call("status");
        if (!state.active) resetVisit();
        throw e;
      }
    });
  }
  const session = connected && (
    <button
      disabled={busy}
      onClick={() =>
        visitTask(async () => {
          say(await api.call("leave"));
          resetVisit();
        })
      }
    >
      End visit &amp; remove bot
    </button>
  );
  const visitStatus = connected && placement && (
    <section aria-label="Temporary visit">
      <b>
        {placement.name} · {visitMode ? "Check Only" : "Review"} ·{" "}
        {placement.bot}
      </b>
      <p>
        {placement.recommended
          ? "Top role confirmed."
          : "Move this bot to the top in Server Settings → Roles. It cannot manage these roles at or above it: " +
            placement.higher.join(", ")}
      </p>
      <details>
        <summary>Integration-managed roles</summary>
        <p>
          Discord protects these roles even with Administrator.{" "}
          {placement.managed.join(", ")}
        </p>
      </details>
      <button
        disabled={busy}
        onClick={() =>
          visitTask(async () => {
            place(await api.call("check"));
            say("Membership and role placement checked.");
          })
        }
      >
        Check Again
      </button>
      {!timeout && (
        <p className="warn">
          Idle cleanup is off. The bot keeps Administrator until you end this
          visit.
        </p>
      )}
      {label && (
        <>
          <h2>Match visit {label}</h2>
          <p>
            Open the private message from your own bot. Only if this number and
            server match, react to that message with ✅ within three minutes. Do
            not share a password or token.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              visitTask(async () => {
                const slotId = p ? slot : crypto.randomUUID();
                const data = await api.call(
                  "scan",
                  deep,
                  deep && capture ? slotId : undefined,
                  p?.retention ?? 30,
                );
                if (data.waiting) {
                  say(data.waiting);
                  return;
                }
                const server = data.server as Server;
                if (p) {
                  if (server.id !== p.base.id)
                    throw Error("This visit belongs to another server.");
                  snapshotSet(server);
                  edit((x) => {
                    checkpoint(x, server);
                    log(x, "Saved configuration after visit");
                    (x.reports ??= []).push(
                      report(x, server, lib, "Server scan"),
                    );
                  });
                  go("Compare");
                } else
                  start(
                    {
                      ...generate(
                        server.name,
                        [],
                        "Verified",
                        server.onboarding,
                      ),
                      mode: data.checkOnly ? "Check Only" : "Review",
                      base: server,
                      draft: structuredClone(server),
                    },
                    slotId,
                  );
                record(false);
                showLabels(data.labels ?? {});
                match("");
                if (!data.connected) resetVisit();
                say(data.result);
              })
            }
          >
            Verify reaction and scan
          </button>
        </>
      )}
    </section>
  );
  const recovery = p && saved.startsWith("Saved") && (
    <section aria-label="Project recovery">
      {recoveryState === "active" ? (
        <>
          <b>Recovery key enabled</b>
          <p>
            Back up the encrypted .vault file separately. The recovery key works
            with this local project, including future saves. Portable exports
            use their own password.
          </p>
          <button onClick={() => api.call("locate", slot)}>
            Show project file
          </button>
        </>
      ) : (
        <>
          <h2>Keep a spare key</h2>
          <p>
            We strongly recommend making one recovery key for this project. Save
            it somewhere separate from your encrypted file, or print it on a
            trusted printer. Anyone with both can read your project.
          </p>
          <p>
            The key can help if you forget your passphrase or lose access to
            this computer. It cannot replace a missing file or approve Discord
            changes. It stays on your device unless you save or print it
            elsewhere.
          </p>
          <div className="row">
            {(["save", "print"] as const).map((method) => (
              <button
                key={method}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const ok = await api.call("recovery", slot, method, pass);
                    if (ok) setRecovery("active");
                    say(
                      ok
                        ? "Recovery enabled. Store your key and file separately."
                        : "No key created. Try again or skip.",
                    );
                  })
                }
              >
                {method === "save" ? "Save recovery key" : "Print recovery key"}
              </button>
            ))}
            {recoveryState === "offer" && (
              <button disabled={busy} onClick={() => setRecovery("later")}>
                Skip for now
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
  const files = (
    <details open={!secure || tab === "Project"}>
      <summary>Encrypted projects &amp; backups</summary>
      <p>
        {secure
          ? "Your operating system protects local saves. Add a passphrase for extra protection."
          : "Secure system storage unavailable. Enter a local passphrase to save."}{" "}
        Set the local password before starting a project. Keep your passphrase
        safe. Only a previously created recovery key can restore a locked local
        file.
      </p>
      <label>
        Local passphrase{" "}
        <input
          type="password"
          maxLength={1024}
          autoComplete="off"
          disabled={!!p && !saved.startsWith("Unsaved")}
          value={p ? newPass : pass}
          onChange={(e) =>
            p ? typePassword(e.target.value) : key(e.target.value)
          }
        />
      </label>
      {p && saved.startsWith("Unsaved") && (
        <button
          disabled={newPass.length < 12}
          onClick={() => {
            key(newPass);
            typePassword("");
          }}
        >
          Enable encrypted saving
        </button>
      )}
      {!p && (
        <details>
          <summary>Recover a project</summary>
          <p>
            Set a new local passphrase above if needed. Enter the TDD2 line from
            your saved key, then select the matching local .vault file. We open
            a new copy and leave the original alone.
          </p>
          <label>
            Recovery key{" "}
            <input
              type="password"
              autoComplete="off"
              value={recoveryCode}
              onChange={(e) => enterCode(e.target.value)}
            />
          </label>
          <button
            disabled={
              busy ||
              !recoveryCode.trim() ||
              (!secure && pass.length < 12) ||
              (!!pass && pass.length < 12)
            }
            onClick={() =>
              run(async () => {
                const data = await api.call("recover", recoveryCode);
                if (data) start(data);
                else say("Recovery canceled.");
              })
            }
          >
            Choose surviving project file
          </button>
        </details>
      )}
      {!p && last && (
        <button
          onClick={() =>
            run(async () => {
              await resume(last);
            })
          }
        >
          Resume last project
        </button>
      )}
      {!p && projects.length > 0 && (
        <details>
          <summary>All local projects</summary>
          <p>
            Names stay encrypted. Select a save by date after entering its
            passphrase, if any.
          </p>
          {projects.map((item) => (
            <p key={item.id}>
              <button
                onClick={() =>
                  run(async () => {
                    await resume(item.id);
                  })
                }
              >
                Open {new Date(item.updated).toLocaleString()} ·{" "}
                {item.id.slice(0, 8)}
              </button>
            </p>
          ))}
        </details>
      )}
      {!p?.review &&
        tick(
          "Keep sampled member role combinations in encrypted local saves",
          retain,
          (v) => {
            rememberOriginal(undefined);
            keep(v);
          },
        )}
      <label>
        Portable file password{" "}
        <input
          type="password"
          value={portable}
          onChange={(e) => password(e.target.value)}
        />
      </label>
      {!p ? (
        <button
          disabled={portable.length < 12}
          onClick={() =>
            run(async () => {
              const uid = crypto.randomUUID();
              const x = await api.call("import", portable, uid);
              if (x) {
                if (x.review?.kind === "return")
                  throw Error(
                    "Open the owner's original project and choose Open returned review.",
                  );
                start(x, uid);
                password("");
              } else say("Import canceled.");
            })
          }
        >
          Open encrypted file
        </button>
      ) : (
        <Files
          key={slot}
          p={p}
          slot={slot}
          password={portable}
          lib={lib}
          saved={saved.startsWith("Saved")}
          busy={busy}
          run={run}
          edit={edit}
          say={say}
          forget={() => {
            keep(false);
            snapshotSet(undefined);
            showLabels({});
            edit((x) => {
              delete x.base.members;
              delete x.draft.members;
              log(x, "Removed member sample");
            });
          }}
        />
      )}
      <p>
        Use at least 12 characters. Send the password separately. Check names
        and free text before sharing. Never include secrets.
      </p>
    </details>
  );
  const connection = !p?.review && !connected && (
    <section>
      <b>02 / Existing server</b>
      <h2>Check permissions</h2>
      <p className="warn">
        Internal testing only. Administrator can see private rooms and change
        the whole server, even in Check Only. Use a dedicated bot you created,
        in one practice server only.
      </p>
      <details>
        <summary>How to prepare your bot</summary>
        <ol>
          <li>
            Open the Discord Developer Portal. Create an application and go to
            Bot. Keep its token private.
          </li>
          <li>
            Under Installation, select Guild Install, bot and Administrator. Use
            the install link for your server.
          </li>
          <li>
            Move its role above all others in Server Settings → Roles. This lets
            the bot manage lower roles, including staff. Administrator cannot
            bypass role order. Turn on Developer Mode in your user settings and
            copy the server ID.
          </li>
          <li>
            After the visit, confirm the bot is gone from Members. Remove it
            manually if necessary.
          </li>
        </ol>
      </details>
      <button onClick={() => api.call("guide")}>
        Open illustrated setup guide
      </button>
      {tick(
        "This bot is only for temporary visits. It does not moderate, verify or run another service.",
        consent,
        agree,
      )}
      <label>
        Server ID{" "}
        <input
          inputMode="numeric"
          value={p ? p.base.id : guild}
          readOnly={!!p}
          onChange={(e) => target(e.target.value.trim())}
        />
      </label>
      <label>
        Bot token{" "}
        <input
          autoComplete="off"
          type="password"
          value={token}
          onChange={(e) => secret(e.target.value.trim())}
        />
      </label>
      {!locked && tick("Check Only · no proposal approvals", check, only)}
      {tick(
        "Deep audit · enable Server Members Intent separately",
        deep,
        depth,
      )}
      <p>
        Choose a deep audit for personal rules or mixed roles. Usernames stay in
        memory for this project view. Encrypted saves omit member samples unless
        you opt in.
      </p>
      {deep &&
        tick(
          "Save a separate encrypted undo snapshot of all human member IDs and prior roles for " +
            (p?.retention ?? 30) +
            " days",
          capture,
          record,
        )}
      {tick(
        "Stay connected after scanning (offline planning recommended)",
        live,
        stay,
      )}
      <label>
        Idle minutes (0 turns off the timer){" "}
        <input
          type="number"
          min="0"
          max="1440"
          value={timeout}
          onChange={(e) => {
            minutes(Number(e.target.value));
            persist(false);
          }}
        />
      </label>
      {!timeout && (
        <p className="warn">
          Administrator stays active while you are away. Turn the timer back on
          by choosing 1 to 1440 minutes.
        </p>
      )}
      {tick(
        timeout
          ? "Remember this interval"
          : "Keep the timer off for future visits too",
        remember,
        persist,
      )}
      <p>
        Changing the interval is for this visit unless remembered. Turning a
        saved disabled timer back on also restores automatic cleanup.
      </p>
      <p>
        Each visit needs a new invitation. The bot leaves automatically after a
        scan unless you stay connected. Check the member list before closing
        Discord.
      </p>
      {((!p && !secure && pass.length < 12) ||
        (!!pass && pass.length < 12)) && (
        <p className="warn">
          Set a local passphrase of at least 12 characters under Encrypted
          projects &amp; backups first.
        </p>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          !consent ||
          !token ||
          !(p || guild) ||
          (!p && !secure && pass.length < 12) ||
          (!!pass && pass.length < 12) ||
          !Number.isInteger(timeout) ||
          timeout < 0 ||
          timeout > 1440
        }
        onClick={() =>
          run(async () => {
            secret("");
            const mode = !!locked || check;
            try {
              const result = await api.call(
                "connect",
                token,
                p ? p.base.id : guild,
                timeout,
                remember,
                mode,
                live,
                consent,
              );
              window.scrollTo(0, 0);
              place(result.placement);
              visitCheck(mode);
              match(result.label);
              connect(true);
              again(false);
              interrupt(false);
              say("Check your Discord direct messages.");
            } catch (e) {
              window.scrollTo(0, 0);
              again(true);
              throw e;
            }
          })
        }
      >
        {retry ? "Check Again · re-enter the token" : "Start temporary visit"}
      </button>
      {retry && (
        <p>
          Check the message above. Remove the bot from other servers first, then
          re-enter your token. Offline planning remains available.
        </p>
      )}
    </section>
  );
  return (
    <>
      <header>
        <img src="tdd-head.png" width="42" alt="Tech Daddy Digital" />
        <strong>Discord Secure Setup &amp; Audit</strong>
        <small>Development build · No server edits</small>
        {session}
      </header>
      <main>
        {interrupted && !connected && (
          <section role="alert">
            An earlier visit may not have ended. Open Server Settings → Members.
            Remove the management bot before inviting it elsewhere. Your next
            connection will check all memberships.
          </section>
        )}
        {warning && (
          <section className="idle-warning" role="alert">
            {warning}{" "}
            <button
              onClick={() => {
                warn("");
                api.call("activity");
              }}
            >
              Keep connected
            </button>
          </section>
        )}
        {visitStatus}
        {!p || !s ? (
          <>
            <img src="secure-setup.svg" width="68" alt="" />
            <h1>Who can see your channels?</h1>
            <p>
              Plan a new server or find permission surprises in one you own. Try
              the example first. It stays on this computer.
            </p>
            <button
              className="primary"
              disabled={busy || connected}
              onClick={() =>
                start(
                  generate(
                    "Lantern Club",
                    ["Gaming Community"],
                    "Verified",
                    false,
                    true,
                  ),
                )
              }
            >
              Explore a sample audit
            </button>
            {status}
            {!connected && files}
            <div className="grid">
              <section>
                <b>01 / Start fresh</b>
                <h2>Plan a server</h2>
                <label>
                  Server name{" "}
                  <input
                    maxLength={100}
                    value={name}
                    onChange={(e) => title(e.target.value)}
                  />
                </label>
                {choose(
                  "Starting template",
                  features[0],
                  Object.keys(templates),
                  (x) => featuresSet([x]),
                )}
                <details>
                  <summary>Combine activities</summary>
                  {Object.keys(templates)
                    .filter((x) => x !== features[0])
                    .map((x) => (
                      <div key={x}>
                        {tick(x, features.includes(x), () =>
                          featuresSet(toggle(features, x)),
                        )}
                      </div>
                    ))}
                  <p>
                    Shared rooms appear once. Review the combined list before
                    using it.
                  </p>
                </details>
                {choose("Who can join?", membership, memberships, join)}
                <p>
                  Open lets everyone participate. Choose Verified for a bot
                  check, Private for staff approval, or Hybrid for a public
                  lobby and protected rooms.
                </p>
                {tick("Use Community Onboarding", onboarding, onboard)}
                <p>
                  New members choose interests and channels. Standard setup
                  needs seven default channels, five open for chat.{" "}
                  {onboarding
                    ? "This makes the welcome area public even for private communities. Review it carefully."
                    : "Leave off to keep new arrivals quiet."}
                </p>
                <button
                  className="primary"
                  disabled={!name.trim() || busy || connected}
                  onClick={() =>
                    start(generate(name, features, membership, onboarding))
                  }
                >
                  Build my draft
                </button>
              </section>
              {connection}
            </div>
          </>
        ) : (
          <>
            <button
              disabled={busy || connected || saved.startsWith("Saving")}
              onClick={() => {
                if (
                  saved.startsWith("Saved") ||
                  confirm("Leave without saving?")
                ) {
                  api.call("forget");
                  rememberOriginal(undefined);
                  set(undefined);
                  snapshotSet(undefined);
                  showLabels({});
                  keep(false);
                  record(false);
                  password("");
                  key("");
                  say("");
                }
              }}
            >
              ← Projects
            </button>
            <h1>{s.name}</h1>
            {p.review && (
              <section>
                <h2>Offline review</h2>
                <p>
                  Use the editors to propose changes. Open Project to write
                  comments and save a return file. No Discord connection is
                  needed or available.
                </p>
                <details>
                  <summary>Shared findings · rules v{p.review.library}</summary>
                  {p.review.findings.map((x, i) => (
                    <p key={i}>{x}</p>
                  ))}
                </details>
              </section>
            )}
            <b>{p.mode}</b> · {s.coverage}
            <p>
              {s.roles.length} roles ·{" "}
              {s.rooms.filter((r) => r.type === 4).length} categories ·{" "}
              {s.rooms.filter((r) => r.type !== 4).length} rooms
            </p>
            {status}
            {(tab === "Project" ||
              (tab === "Guided" && recoveryState === "offer")) &&
              recovery}
            <nav>
              {[
                "Guided",
                "Security audit",
                "Visual editor",
                "Compare",
                "Membership",
                "Messages",
                "Project",
              ].map((x) => (
                <button key={x} aria-pressed={x === tab} onClick={() => go(x)}>
                  {x}
                </button>
              ))}
            </nav>
            {tab === "Guided" && (
              <>
                <section>
                  <h2>1. Start with roles</h2>
                  <p>
                    A role is a set of keys. People can hold several. A category
                    sets rules for its rooms. A synced room follows changes to
                    those rules. Administrator bypasses private room locks.
                  </p>
                  <h2>2. Review these findings</h2>
                  <p>
                    These checks are suggestions. A role is only as safe as the
                    people and bots who can hand it out.
                  </p>
                  <Updates data={library} update={setLibrary} />
                  <button onClick={() => go("Security audit")}>
                    Check role purposes and access
                  </button>
                  {report(p, s, lib, "Draft").findings.map((x, i) => (
                    <article key={i}>{x}</article>
                  ))}
                  <button
                    className="primary"
                    onClick={() => go("Visual editor")}
                  >
                    Review rooms and roles →
                  </button>
                </section>
                <section>
                  <h2>AutoMod</h2>
                  {choose(
                    "Suggested enforcement",
                    p.profile,
                    ["Relaxed", "Balanced", "Strict"],
                    (v) => edit((x) => (x.profile = v)),
                  )}
                  <p>
                    {
                      {
                        Relaxed: "Send alerts to staff for review.",
                        Balanced:
                          "Block clear spam and alert staff. Review false positives.",
                        Strict:
                          "Add mention limits and stronger keyword filters. Test legitimate links and exemptions first.",
                      }[p.profile]
                    }{" "}
                    Review existing rules in Server Settings → AutoMod before
                    adding a new one.
                  </p>
                </section>
              </>
            )}
            {tab === "Security audit" && (
              <Security
                labels={memberLabels}
                p={p}
                edit={edit}
                live={snapshot}
                lib={lib}
              />
            )}
            {tab === "Visual editor" && (
              <Editor
                s={s}
                locked={locked}
                edit={edit}
                roles={roles}
                pick={pick}
              />
            )}
            {tab === "Compare" && (
              <section>
                <h2>Before and after</h2>
                <p>
                  Single-role estimates. Check combinations and individual
                  overrides separately. Create a fresh room if the move exposes
                  old conversations.
                </p>
                <Queue
                  p={p}
                  lib={lib}
                  live={snapshot}
                  connected={
                    connected && !label && !visitMode && !locked && !busy
                  }
                  request={(id, ack) =>
                    visitTask(async () => {
                      const result = await api.call("review", p, id, ack);
                      if (result.approved)
                        edit((x) =>
                          (x.decisions ??= []).push({
                            date: new Date().toISOString(),
                            target: id,
                            version: lib.version,
                            summary: [
                              operations(p, lib).find((r) => r.id === id)
                                ?.title,
                              ...scope(p, lib, id, ack, snapshot).notes,
                            ].join(" · "),
                          }),
                        );
                      say(
                        result.waiting ??
                          (result.approved
                            ? "Review recorded. No server changes."
                            : result.label
                              ? "Match " +
                                result.label +
                                " in Discord, react with ✅ and review the same item again."
                              : "Review canceled."),
                      );
                    })
                  }
                />
                {preview.map((x, i) => (
                  <article key={i}>{x}</article>
                ))}
                <p>Nothing has been applied to Discord.</p>
                {snapshot && (
                  <p>
                    Compared with a fresh owner-verified scan. Your saved layout
                    and draft are unchanged. Conflicts below need review before
                    continuing.
                  </p>
                )}
                {connected &&
                  !label &&
                  !visitMode &&
                  !locked &&
                  !operations(p, lib, snapshot).some(
                    (x) => x.blocked.length || x.review.length || x.risk.length,
                  ) &&
                  preview.length > 0 && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        visitTask(async () => {
                          const result = await api.call("review", p);
                          say(
                            result.waiting ??
                              (result.approved
                                ? "This exact proposal was confirmed. No server changes were made."
                                : result.label
                                  ? "Match " +
                                    result.label +
                                    " in your private message. If all effects match, react with ✅ and confirm this same review again."
                                  : "Review canceled."),
                          );
                        })
                      }
                    >
                      Confirm proposal for review only
                    </button>
                  )}
                {assess(p.base, s, snapshot ?? p.base).map((x) => (
                  <p key={x.id}>
                    {x.name} · {x.result}
                  </p>
                ))}
                {!locked && (
                  <button
                    onClick={() => {
                      if (confirm("Discard all room and permission edits?"))
                        edit((x) => (x.draft = structuredClone(x.base)));
                    }}
                  >
                    Restore starting layout
                  </button>
                )}
              </section>
            )}
            {tab === "Membership" && (
              <section>
                <h2>How members get access</h2>
                <p>
                  Rules Screening limits participation. It does not grant
                  Member. Start with Discord’s own tools, then check your
                  existing bot. Give a verification bot only the roles it needs,
                  below staff.
                </p>
                {choose("Membership plan", p.membership, memberships, (v) =>
                  edit((x) => (x.membership = v)),
                )}
                {choose(
                  "Existing members",
                  p.migration,
                  [
                    "Keep current access",
                    "Verify everyone",
                    "Phase in · return visit",
                    "Phase in · resident bot",
                    "Verify selected groups",
                  ],
                  (v) => edit((x) => (x.migration = v)),
                )}
                {choose(
                  "If verification fails",
                  p.fallback,
                  [
                    "Manual staff approval",
                    "Ticket service",
                    "External contact",
                    "Wait for recovery",
                  ],
                  (v) => edit((x) => (x.fallback = v)),
                )}
                <p>
                  These choices are notes for your plan. Keep restricted rooms
                  closed during outages. For a phased change, return and review
                  unverified members before removing access. A date alone does
                  nothing.
                </p>
                <p>
                  Use a harmless alert-only room to investigate suspected
                  automation. Never automatically punish a person for visiting
                  it.
                </p>
              </section>
            )}
            {tab === "Messages" && (
              <section>
                <h2>Draft your channel messages</h2>
                <p>
                  Check the names before copying. Posting yourself lets you edit
                  the message later.
                </p>
                {p.messages.map((m, i) => (
                  <article key={i}>
                    <label>
                      {["Welcome", "Rules", "Verification", "Help"][i]}
                      <textarea
                        maxLength={2000}
                        value={m}
                        onChange={(e) =>
                          edit((x) => (x.messages[i] = e.target.value))
                        }
                      />
                    </label>
                    <button
                      onClick={() =>
                        run(async () => {
                          await api.call("copy", m);
                          say("Copied.");
                        })
                      }
                    >
                      Copy message
                    </button>
                  </article>
                ))}
              </section>
            )}
            {tab === "Project" && (
              <>
                {files}
                {/^[0-9]{16,21}$/.test(p.base.id) && connection}
                <section>
                  <label>
                    Owner notes
                    <textarea
                      value={p.notes}
                      onChange={(e) => edit((x) => (x.notes = e.target.value))}
                    />
                  </label>
                  <label>
                    Review comments
                    <textarea
                      value={p.comments}
                      onChange={(e) =>
                        edit((x) => (x.comments = e.target.value))
                      }
                    />
                  </label>
                </section>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
type Props = {
  s: Server;
  locked: boolean;
  edit: (fn: (x: Project) => void) => void;
  roles: string[];
  pick: (ids: string[]) => void;
};
function Editor({ s, locked, edit, roles, pick }: Props) {
  const [newCat, category] = useState(""),
    [newRole, roleName] = useState("");
  const cats = s.rooms.filter((c) => c.type === 4);
  return (
    <>
      <section>
        <h2>Try a combination of roles</h2>
        <p>
          Everyone is included. A role that allows access can win over another
          role that denies it. These estimates exclude personal overrides and
          owner access.
        </p>
        {s.roles
          .filter((r) => r.id !== s.id)
          .map((r) => (
            <div key={r.id}>
              {tick(
                r.name + (r.managed ? " · managed" : ""),
                roles.includes(r.id),
                (v) =>
                  pick(
                    v ? [...roles, r.id] : roles.filter((id) => id !== r.id),
                  ),
              )}
            </div>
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
      </section>
      {!locked && (
        <details>
          <summary>Add categories, roles and rooms</summary>
          <label>
            New private category{" "}
            <input
              maxLength={80}
              value={newCat}
              onChange={(e) => category(e.target.value)}
            />
          </label>
          <button
            disabled={!newCat.trim()}
            onClick={() => {
              edit((x) =>
                x.draft.rooms.push({
                  id: crypto.randomUUID(),
                  name: newCat,
                  type: 4,
                  parent_id: null,
                  policy: "ordinary",
                  permission_overwrites: [
                    { id: s.id, type: 0, allow: "0", deny: "1024" },
                  ],
                }),
              );
              category("");
            }}
          >
            Add category
          </button>
          <label>
            New role{" "}
            <input
              maxLength={80}
              value={newRole}
              onChange={(e) => roleName(e.target.value)}
            />
          </label>
          <button
            disabled={!newRole.trim()}
            onClick={() => {
              edit((x) =>
                x.draft.roles.push({
                  id: crypto.randomUUID(),
                  name: newRole,
                  managed: false,
                  permissions: "0",
                  purpose: [],
                  position: 1,
                }),
              );
              roleName("");
            }}
          >
            Add role without extra permissions
          </button>
          <p>
            Open Security audit to confirm purposes and review who can hand out
            each role.
          </p>
        </details>
      )}
      <div className="grid">
        {[...cats, undefined].map((cat) => (
          <section key={cat?.id ?? "loose"}>
            <h2>{cat?.name ?? "Uncategorized"}</h2>
            {cat && !locked && (
              <>
                {choose(
                  "Category rules",
                  cat.policy,
                  [
                    "ordinary",
                    ...(s.onboarding &&
                    !cats.some((c) => c.id !== cat.id && c.policy === "entry")
                      ? ["entry"]
                      : []),
                    "bot",
                  ],
                  (v) =>
                    edit((x) => {
                      x.draft.rooms.find((r) => r.id === cat.id)!.policy =
                        v as typeof cat.policy;
                    }),
                )}
                {cat.policy === "ordinary" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget,
                        n = String(new FormData(form).get("room")).trim();
                      if (n) {
                        edit((x) =>
                          x.draft.rooms.push({
                            ...structuredClone(cat),
                            id: crypto.randomUUID(),
                            parent_id: cat.id,
                            name: n,
                            type: 0,
                          }),
                        );
                        form.reset();
                      }
                    }}
                  >
                    <label>
                      New text room{" "}
                      <input name="room" maxLength={90} required />
                    </label>
                    <button>Add synced room</button>
                  </form>
                )}
                <details>
                  <summary>Edit category access</summary>
                  <p>
                    Synced rooms change together. Review older exceptions
                    individually.
                  </p>
                  {s.roles.map((r) => (
                    <article key={r.id}>
                      <b>{r.name}</b>
                      {(
                        [
                          ["View", view],
                          ["Post", send],
                          ["Read history", history],
                          ["External apps", external],
                        ] as const
                      ).map(([label, bit]) => {
                        const rule = cat.permission_overwrites.find(
                          (x) => !x.type && x.id === r.id,
                        );
                        return (
                          <div key={label}>
                            {choose(
                              label,
                              BigInt(rule?.allow ?? 0) & bit
                                ? "Allow"
                                : BigInt(rule?.deny ?? 0) & bit
                                  ? "Deny"
                                  : "Inherit",
                              ["Inherit", "Allow", "Deny"],
                              (choice) =>
                                edit((x) => {
                                  const dest = x.draft.rooms.find(
                                    (c) => c.id === cat.id,
                                  )!;
                                  const children = x.draft.rooms.filter(
                                    (c) =>
                                      c.parent_id === cat.id &&
                                      rules(c) === rules(dest),
                                  );
                                  changeRule(dest, r.id, bit, choice);
                                  if (dest.policy === "ordinary")
                                    for (const c of children)
                                      sync(x.draft, c, dest);
                                }),
                            )}
                          </div>
                        );
                      })}
                    </article>
                  ))}
                </details>
              </>
            )}
            {s.rooms
              .filter((c) => c.type !== 4 && follows(s, c)?.id === cat?.id)
              .map((c) => {
                const bits = access(s, c, roles);
                return (
                  <article key={c.id}>
                    <strong>#{c.name}</strong>
                    <p>
                      {bits & view
                        ? bits & send
                          ? "Can post"
                          : "Can view"
                        : "Hidden"}
                      {bits & history ? " · Can read history" : ""}
                    </p>
                    <small>
                      {cat && rules(c) === rules(cat)
                        ? "Synced"
                        : "Review separate rules"}
                    </small>
                    {!locked && cat?.policy !== "bot" && (
                      <label>
                        Move and sync{" "}
                        <select
                          value=""
                          onChange={(e) => {
                            const dest = cats.find(
                              (d) => d.id === e.target.value,
                            );
                            if (
                              dest &&
                              confirm(
                                "Replace individual rules in this draft? Check Compare for newly visible history.",
                              )
                            )
                              edit((x) =>
                                sync(
                                  x.draft,
                                  x.draft.rooms.find((y) => y.id === c.id)!,
                                  dest,
                                ),
                              );
                          }}
                        >
                          <option value="">Choose category…</option>
                          {cats
                            .filter((d) => d.policy === "ordinary")
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </article>
                );
              })}
          </section>
        ))}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
