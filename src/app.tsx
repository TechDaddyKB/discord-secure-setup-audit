import { needsPostReview } from "./posts";
import { Messages } from "./Messages";
import { choices as serviceChoices } from "./handoff";
import { Bots } from "./Bots";
import { observe } from "./protection";
import { Protections } from "./Protections";
import { Migrate } from "./Migrate";
import { bindSetup } from "./migration";
import { Security, Queue, Updates } from "./Security";
import { report, operations, scope } from "./audits";
import type { LibraryState } from "./catalog";
import type { Placement } from "../desktop/discord";

import { Files } from "./Files";
import { checkpoint, log, track, offlineDraft } from "./transfer";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Project, Server } from "./model";
import { Guided } from "./Guided";
import { Editor } from "./Editor";
import { LayoutCompare, ReviewChange } from "./Compare";
import { accept, impact } from "./changes";
import { decide } from "./layout";
import { Planner, Summary } from "./Planner";
import { generate, memberships } from "./templates";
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
  const [proposal, propose] = useState<Project>();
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
  const [token, secret] = useState(""),
    [guild, target] = useState(""),
    [label, match] = useState(""),
    [placement, place] = useState<Placement>(),
    [warning, warn] = useState(""),
    [interrupted, interrupt] = useState(false),
    [retry, again] = useState(false),
    [snapshot, snapshotSet] = useState<Server>(),
    [execution, enable] = useState(false),
    [visitMode, visitCheck] = useState(true),
    [connected, connect] = useState(false),
    [deep, depth] = useState(false),
    [live, stay] = useState(false),
    [timeout, minutes] = useState(15),
    [remember, persist] = useState(false),
    [check, only] = useState(true),
    [consent, agree] = useState(false);
  const visitSlot = React.useRef("");
  const [capture, record] = useState(false);
  const [roles, pick] = useState<string[]>([]),
    [busy, wait] = useState(false);
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const lastProject = React.useRef<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    if (lastProject.current !== (p ? slot : undefined))
      titleRef.current?.focus();
    lastProject.current = p ? slot : undefined;
  }, [slot, !!p]);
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
    if (execution) {
      only(true);
      stay(false);
      depth(false);
    }
    enable(false);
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
      checkpoint(x, x.base, x.base.id !== "everyone");
      log(x, "Started project");
    }
    if (!x.review) x.handoff ??= serviceChoices(x);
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
  function commit(x: Project, confirmed = false) {
    if (!p) return;
    accept(p, x, confirmed, confirmed);
    track(p, x);
    rememberOriginal(undefined);
    say("");
    set(x);
    propose(undefined);
  }
  function edit(fn: (x: Project) => void) {
    if (!p) return;
    const x = structuredClone(p);
    try {
      fn(x);
      const result = impact(p, x);
      if (result.outside.length || result.exposed.length || result.review)
        propose(x);
      else commit(x);
    } catch (e) {
      say(e instanceof Error ? e.message : "Check your selection.");
    }
  }
  const setup = p?.mode === "Setup" && p.base.id === "everyone";
  const s = p?.draft,
    locked = p?.mode === "Check Only";
  const status = (
    <>
      <div role="status">{msg}</div>
      {p && (
        <small role="status" aria-atomic="true">
          {saved}
        </small>
      )}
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
        {placement.name} ·{" "}
        {execution ? "Migration" : visitMode ? "Check Only" : "Review"} ·{" "}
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
                const slotId = visitSlot.current;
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
                if (p && setup) {
                  start(bindSetup(p, server), slotId);
                  snapshotSet(server);
                  go("Compare");
                } else if (p) {
                  if (server.id !== p.base.id)
                    throw Error("This visit belongs to another server.");
                  snapshotSet(server);
                  edit((x) => {
                    observe(x, server);
                    checkpoint(x, server, true);
                    log(x, "Saved configuration after visit");
                    (x.reports ??= []).push(
                      report(x, server, lib, "Server scan"),
                    );
                  });
                  go("Compare");
                } else
                  start(
                    {
                      ...generate(server.name, [], "Verified", false),
                      setup: undefined,
                      messages: [
                        "Welcome to " +
                          server.name +
                          "! Please review the server rules.",
                        "Respect others. Never share passwords or login codes.",
                        "Ask staff how to confirm access.",
                        "Contact staff privately for help.",
                      ],
                      mode: data.checkOnly ? "Check Only" : "Review",
                      base: server,
                      draft: structuredClone(server),
                    },
                    slotId,
                  );
                if (!p || execution) snapshotSet(server);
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
        the whole server, even in Check Only. Check Only also reads integration
        and webhook metadata, channel positions and age flags. Scans include
        AutoMod settings and invite and webhook counts. Codes and webhook
        credentials are discarded. Use your dedicated bot in one server at a
        time. Start on a practice server. Use Check Only for an approved
        community audit.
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
          value={p && !setup ? p.base.id : guild}
          readOnly={!!p && !setup}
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
      {setup && (
        <p>
          Bind this template to a new practice server. The app saves a separate
          draft with additions only. If room or role names already exist, use
          Complete Redesign instead.
        </p>
      )}
      {!locked &&
        tick(
          "Migration visit · enable separately approved real changes",
          execution,
          (x) => {
            enable(x);
            only(!x);
            stay(x);
            depth(x);
          },
        )}
      {execution && (
        <p className="warn">
          Actual changes require a fresh preview and approval. Enable Server
          Members Intent and place the bot above other roles first. Use a test
          server you own.
        </p>
      )}
      {!execution &&
        !locked &&
        tick("Check Only · no proposal approvals", check, only)}
      {!execution &&
        tick(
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
      {!execution &&
        tick(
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
          !((p && !setup) || guild) ||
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
              visitSlot.current = p && !setup ? slot : crypto.randomUUID();
              const result = await api.call(
                "connect",
                token,
                p && !setup ? p.base.id : guild,
                timeout,
                remember,
                mode,
                live,
                consent,
                execution,
                deep,
                deep && capture
                  ? { slot: visitSlot.current, days: p?.retention ?? 30 }
                  : undefined,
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
        <small>Internal build · Use a practice server first</small>
        <details className="quick-help">
          <summary>Help and shortcuts</summary>
          <h2>When do I change Discord?</h2>
          <p>
            The sample and template stay on your computer. A scan reads
            settings. Confirming a review only checks your plan. A migration or
            message approval can make the changes named in the Discord request.
            Check the server, number and actions before approving. If unsure,
            stop.
          </p>
          <h2>Can’t receive direct messages?</h2>
          <p>
            Give newcomers a place to ask for help before they have a role. In
            Bot guides, check the newcomer room. If the entrance is read-only,
            plan a separate help category where newcomers can post a simple
            request. Never ask for private details there. Staff should check
            agreement and give only the entry role.
          </p>
          <h2>How do I come back?</h2>
          <p>
            Wait for the encrypted save before closing. If saving is off, open
            Project and set a local passphrase. Resume the project and check
            Compare for skipped questions. Restore starting layout discards all
            draft room and permission changes. It cannot undo a live change.
          </p>
          <p>
            Use Tab and Shift+Tab to move, Enter to choose and Escape to cancel
            a preview. Hold Ctrl (Command on Mac) with plus or minus to zoom.
            Use 0 with the same key to reset.
          </p>
        </details>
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
            <h1 ref={titleRef} tabIndex={-1}>
              Who can see your channels?
            </h1>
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
                    ["General Community"],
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
              <Planner start={start} disabled={busy || connected} />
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
            <h1 ref={titleRef} tabIndex={-1}>
              {s.name}
            </h1>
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
            {p.base.id === "everyone" && !p.review && (
              <p>
                <b>Offline draft</b> · Changes here stay on this computer. Use
                Compare to check your work.
              </p>
            )}
            {(tab === "Project" ||
              (tab === "Guided" && recoveryState === "offer")) &&
              recovery}
            {proposal && (
              <ReviewChange
                before={p}
                next={proposal}
                commit={(x) => {
                  commit(x, true);
                  say(
                    "Change kept in your local draft. Open Compare to verify it.",
                  );
                }}
                cancel={(skip) => {
                  propose(undefined);
                  say("Draft unchanged.");
                  if (skip)
                    edit((x) => {
                      for (const key of proposal.layout?.done ?? [])
                        if (!p.layout?.done.includes(key))
                          decide(x, key, "skip");
                    });
                  if (skip)
                    say("Draft unchanged. Check skipped questions in Compare.");
                }}
              />
            )}
            <nav className="view-tabs" aria-label="Server project">
              {[
                "Guided",
                "Visual editor",
                "Compare",
                "Security audit",
                ...(!p.review ? ["Protections", "Bot guides"] : []),
                "Membership",
                "Messages",
                ...(p.mode === "Review" &&
                !p.review &&
                /^\d{16,21}$/.test(p.base.id)
                  ? ["Migrate"]
                  : []),
                "Project",
              ].map((x) => (
                <button
                  disabled={busy}
                  key={x}
                  aria-pressed={x === tab}
                  onClick={() => go(x)}
                >
                  {x}
                </button>
              ))}
            </nav>
            {tab !== "Messages" && needsPostReview(p) && (
              <p className="warn">
                A tracked post needs attention.{" "}
                <button disabled={busy} onClick={() => go("Messages")}>
                  Review channel messages
                </button>
              </p>
            )}
            {tab === "Guided" && (
              <>
                {p.setup && (
                  <details>
                    <summary>Original template and setup checklist</summary>
                    <Summary d={p.setup} />
                  </details>
                )}
                <Guided p={p} edit={edit} go={go} />
                {locked && !p.review && (
                  <article>
                    <h3>Plan without changing Discord</h3>
                    <p>
                      Open Protections to check your results. Save a full
                      recovery backup under Project first. This makes a separate
                      Review project from the original scan, your membership
                      choices and owner notes. No undo records, approvals or
                      later scans carry over. Real changes require a fresh
                      migration visit.
                    </p>
                    <button
                      disabled={
                        busy ||
                        connected ||
                        interrupted ||
                        !saved.startsWith("Saved")
                      }
                      onClick={() => {
                        const copy = offlineDraft(p);
                        resetVisit();
                        only(true);
                        stay(false);
                        depth(false);
                        record(false);
                        showLabels({});
                        password("");
                        propose(undefined);
                        start(copy);
                        say(
                          "Separate offline draft. The original Check Only project stays in Projects.",
                        );
                      }}
                    >
                      Create separate offline draft
                    </button>
                  </article>
                )}
                <Updates
                  connected={connected}
                  data={library}
                  update={setLibrary}
                />
                <details>
                  <summary>Role basics and audit findings</summary>
                  <section>
                    <h2>1. Start with roles</h2>
                    <p>
                      A role is a set of keys. People can hold several. A
                      category sets rules for its rooms. A synced room follows
                      changes to those rules. Administrator bypasses private
                      room locks.
                    </p>
                    <h2>2. Review these findings</h2>
                    <p>
                      These checks are suggestions. A role is only as safe as
                      the people and bots who can hand it out.
                    </p>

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
                </details>
                <section>
                  <h2>AutoMod</h2>
                  <button onClick={() => go("Protections")}>
                    Review Discord protections
                  </button>
                  {choose(
                    "Suggested enforcement",
                    p.profile,
                    ["Relaxed", "Balanced", "Strict"],
                    (v) =>
                      edit((x) => {
                        x.profile = v;
                        if (x.defense) {
                          x.defense.tuning = [];
                          x.defense.selected = [];
                        }
                      }),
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
            {tab === "Bot guides" && !p.review && (
              <Bots
                p={p}
                edit={edit}
                busy={busy}
                connected={connected || !!interrupted}
                go={go}
                copy={(id) =>
                  run(async () => {
                    await api.call("copy", id);
                    say("Copied ID.");
                  })
                }
                save={(shared) =>
                  run(async () => say(await api.call("book", p, shared)))
                }
              />
            )}
            {tab === "Protections" && !p.review && (
              <Protections
                p={p}
                live={snapshot}
                edit={edit}
                go={go}
                busy={busy}
                canCheck={connected && !label}
                ready={
                  execution &&
                  connected &&
                  !label &&
                  !visitMode &&
                  saved.startsWith("Saved")
                }
                recheck={() =>
                  visitTask(async () => {
                    const { server, labels } = await api.call("scan", deep);
                    if (server.id !== p.base.id) throw Error("Wrong server");
                    snapshotSet(server);
                    showLabels(labels ?? {});
                    edit((x) => {
                      observe(x, server);
                      checkpoint(x, server, true);
                      log(x, "Checked security settings");
                    });
                    say(
                      "Checked again against Discord. Review any differences.",
                    );
                  })
                }
              />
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
              <Editor p={p} go={go} edit={edit} roles={roles} pick={pick} />
            )}
            {tab === "Compare" && (
              <section>
                <h2>Before and after</h2>
                <p>
                  Single-role estimates. Check combinations and individual
                  overrides separately. Create a fresh room if the move exposes
                  old conversations.
                </p>
                <LayoutCompare p={p} edit={edit} go={go} live={snapshot} />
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
                {!locked && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Discard all draft room and permission edits and reset skipped questions? This does not change Discord.",
                        )
                      )
                        edit((x) => {
                          x.draft = structuredClone(x.base);
                          delete x.layout;
                        });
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
                {!p.review && (
                  <button onClick={() => go("Bot guides")}>
                    Choose ongoing services
                  </button>
                )}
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
              <Messages
                key={slot + String(connected)}
                slot={slot}
                p={p}
                busy={busy}
                edit={edit}
                ready={
                  execution &&
                  connected &&
                  !label &&
                  !visitMode &&
                  saved.startsWith("Saved") &&
                  p.mode === "Review"
                }
                work={(fn) =>
                  visitTask(async () => {
                    await fn();
                    say("");
                  })
                }
              />
            )}
            {tab === "Migrate" && (
              <Migrate
                key={slot}
                p={p}
                slot={slot}
                lib={lib}
                live={snapshot}
                go={go}
                work={(fn) =>
                  visitTask(async () => {
                    await fn();
                    say("");
                  })
                }
                ready={
                  execution &&
                  connected &&
                  !label &&
                  !visitMode &&
                  saved.startsWith("Saved")
                }
                busy={busy}
                refresh={async () => {
                  await resume(slot);
                  go("Migrate");
                }}
              />
            )}
            {tab === "Project" && (
              <>
                {files}
                {(setup || /^[0-9]{16,21}$/.test(p.base.id)) && connection}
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
createRoot(document.getElementById("root")!).render(<App />);
