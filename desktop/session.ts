import type { Assignment } from "./records";
import bundled from "../docs/security-library.json";
import { scope } from "../src/audits";
import type { Library } from "../src/catalog";
import { z } from "zod";
import { Visit, Pending, cleanupHelp } from "./discord";
import { compare, rules, type Project } from "../src/model";
export const interval = z.number().int().min(0).max(1440);
export const defaults = (saved: unknown) => {
  const value = interval.safeParse(saved);
  return value.success ? value.data : 15;
};
export class Timer {
  private warning?: NodeJS.Timeout;
  private expiry?: NodeJS.Timeout;
  private deadline = 0;
  private warned = false;
  constructor(
    private warn: (seconds: number) => void,
    private expire: () => void,
  ) {}
  stop() {
    clearTimeout(this.warning);
    clearTimeout(this.expiry);
    this.deadline = 0;
    this.warned = false;
  }
  reset(minutes: number) {
    if (this.deadline && Date.now() >= this.deadline) {
      this.stop();
      this.expire();
      return;
    }
    if (this.warned) this.warn(0);
    this.stop();
    if (!minutes) return;
    const ms = interval.parse(minutes) * 60000;
    this.deadline = Date.now() + ms;
    this.warning = setTimeout(() => {
      this.warned = true;
      this.warn(30);
    }, ms - 30000);
    this.expiry = setTimeout(() => {
      this.stop();
      this.expire();
    }, ms);
  }
}
export class Visits {
  private current?: Visit;
  private timer: Timer;
  private running = false;
  private pendingEnd = false;
  private minutes = 15;
  private ending?: Promise<string>;
  private live = false;
  private scanFinished = false;
  private snapshot?: Project["base"];
  constructor(
    private notify: (message: string, ending: boolean) => void,
    private flush: () => Promise<void>,
    private marker: (open: boolean) => void,
    private invalidate: () => void = () => {},
  ) {
    this.timer = new Timer(
      (seconds) =>
        notify(
          seconds
            ? "The bot will leave in 30 seconds. Click Keep connected or use the editor to continue."
            : "",
          false,
        ),
      () => {
        if (this.running) this.pendingEnd = true;
        else void this.end().then((result) => notify(result, true));
      },
    );
  }
  get active() {
    return !!this.current || !!this.ending;
  }
  get busy() {
    return this.running;
  }
  activity() {
    if (this.current && !this.running && !this.ending)
      this.timer.reset(this.minutes);
  }
  async end(): Promise<string> {
    if (this.ending) return this.ending;
    this.timer.stop();
    this.invalidate();
    const visit = this.current;
    this.current = undefined;
    this.pendingEnd = false;
    this.snapshot = undefined;
    this.scanFinished = false;
    this.live = false;
    if (!visit) return "No active visit.";
    this.ending = (async () => {
      const saved = this.flush().then(
        () => true,
        () => false,
      );
      try {
        await visit.leave();
        this.marker(false);
        return (
          "Bot removal verified. Continue offline." +
          ((await saved) ? "" : " Check the local save before closing.")
        );
      } catch {
        return (
          "Removal unconfirmed. " +
          cleanupHelp +
          " Reset the bot token if needed."
        );
      }
    })();
    try {
      return await this.ending;
    } finally {
      this.ending = undefined;
    }
  }
  async start(visit: Visit, minutes: number, connected: boolean) {
    if (this.active || this.running)
      throw Error("Finish the current visit first.");
    this.minutes = interval.parse(minutes);
    this.live = connected;
    this.current = visit;
    this.snapshot = undefined;
    this.scanFinished = false;
    return this.run(async () => {
      this.marker(true);
      return visit.begin();
    });
  }
  private async run<T>(work: () => Promise<T>) {
    if (this.running || this.ending)
      throw Error("Wait for the current operation.");
    if (!this.current) throw Error("Start a new visit.");
    this.running = true;
    try {
      const value = await work();
      if (this.pendingEnd) throw Error("Visit timed out.");
      return value;
    } catch (e) {
      if (e instanceof Pending && !this.pendingEnd)
        return { waiting: e.message };
      const reason =
        e instanceof Error ? e.message : "Discord connection failed.";
      const cleanup = await this.end();
      this.current = undefined;
      this.timer.stop();
      throw Error(reason + " " + cleanup);
    } finally {
      this.running = false;
      this.activity();
    }
  }
  async scan(
    deep: boolean,
    previous?: Assignment[],
    slot?: string,
    days?: number,
  ) {
    return this.run(async () => {
      const visit = this.current!;
      if (
        previous &&
        (!deep ||
          this.scanFinished ||
          !visit.undo ||
          visit.undo.slot !== slot ||
          visit.undo.days !== days)
      )
        throw Error("Start a new visit to approve that undo snapshot.");
      const labels = new Map<string, string>();
      const server = await visit.scan(deep, labels, previous);
      this.snapshot = server;
      this.scanFinished = true;
      return {
        server,
        labels: Object.fromEntries(labels),
        connected: this.live,
        checkOnly: visit.checkOnly,
        result: this.live
          ? "Connected. End your visit when done."
          : await this.end(),
      };
    });
  }
  async check() {
    return this.run(() => this.current!.check());
  }
  async migration<T>(
    guild: string,
    work: (v: Visit, active: () => boolean) => Promise<T>,
  ) {
    const v = this.current;
    if (
      !v ||
      !this.scanFinished ||
      !this.live ||
      !v.execution ||
      v.checkOnly ||
      v.guild !== guild
    )
      throw Error("Reconnect for a dedicated migration visit first.");
    return this.run(() =>
      work(v, () => this.current === v && !this.pendingEnd && !this.ending),
    );
  }
  async review(
    p: Project,
    confirm: (lines: string[]) => Promise<boolean>,
    request: { lib: Library; id?: string; ack: boolean } = {
      lib: bundled.payload,
      ack: false,
    },
  ) {
    const visit = this.current;
    if (
      p.review ||
      !visit ||
      !this.live ||
      !this.scanFinished ||
      visit.checkOnly ||
      p.mode !== "Review" ||
      visit.guild !== p.base.id ||
      p.draft.id !== visit.guild
    )
      throw Error("This proposal does not belong to a verified review visit.");
    const selected = scope(
      p,
      request.lib,
      request.id,
      request.ack,
      this.snapshot,
    );
    p = selected.plan;
    const lines = [...selected.notes, ...compare(p.base, p.draft)];
    if (!lines.length) throw Error("No room changes to review.");
    // Make the decision from structured permissions, never from translated
    // preview text or untrusted channel names.
    const sensitive =
      !!request.id ||
      p.draft.rooms.some((room) => {
        const before = p.base.rooms.find((r) => r.id === room.id);
        if (!before)
          return room.type !== 4 || room.permission_overwrites.length > 0;
        return (
          before.parent_id !== room.parent_id || rules(before) !== rules(room)
        );
      }) ||
      p.base.rooms.some(
        (room) => !p.draft.rooms.some((r) => r.id === room.id),
      ) ||
      p.base.onboarding !== p.draft.onboarding ||
      lines.length > 5 ||
      JSON.stringify(p.base.roles) !== JSON.stringify(p.draft.roles);
    if (sensitive && lines.join("\n").length > 1350)
      throw Error(
        "Review a smaller selection so every effect fits in one Discord message.",
      );
    if (!(await confirm(lines))) return { approved: false };
    if (this.current !== visit) throw Error("This visit ended during review.");
    return this.run(() =>
      visit.authorize(
        lines.join("\n"),
        JSON.stringify([p.base, p.draft, request.lib.version, request.id]),
        sensitive,
      ),
    );
  }
}
