import { Publishing, type Command } from "./publishing";
import type { Project } from "../src/model";
import { inventory } from "./inventory";
import { writeFix } from "./protections";
import type { Step } from "./plan";
import type { Assignment } from "./records";
import { randomInt, createHash } from "node:crypto";
import { server, admin, type Server } from "../src/model";
export type Request = (
  path: string,
  method?: string,
  body?: unknown,
  reason?: string,
) => Promise<any>;
export function client(token: string): Request {
  if (!/^[\w.-]{25,250}$/.test(token)) throw Error("Check your bot token.");
  return async (path, method = "GET", body, reason) => {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch("https://discord.com/api/v10" + path, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: "Bot " + token,
          ...(reason
            ? { "X-Audit-Log-Reason": encodeURIComponent(reason) }
            : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
          "User-Agent":
            "DiscordBot (https://github.com/TechDaddyKB/discord-secure-setup-audit, 0.1)",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!reason && response.status === 429 && attempt < 2) {
        const payload = (await response.json().catch(() => ({}))) as {
          retry_after?: number;
        };
        const seconds = Number(
          payload.retry_after ?? response.headers.get("Retry-After"),
        );
        if (seconds > 0 && seconds <= 60) {
          await new Promise((resolve) =>
            setTimeout(resolve, Math.ceil(seconds * 1000) + 150),
          );
          continue;
        }
      }
      if (!response.ok)
        throw Error(
          "Discord returned " +
            response.status +
            ". " +
            (response.status === 429
              ? "Wait before trying again."
              : response.status === 401
                ? "Check the current token."
                : path.includes("/messages")
                  ? "Check owner direct messages and allow messages from server members."
                  : "Check permissions, bot membership and Server Members Intent."),
        );
      return response.status === 204 ? null : response.json();
    }
  };
}
type Guild = { id: string; name: string };
type Role = {
  id: string;
  name: string;
  position: number;
  permissions: string;
  managed: boolean;
  tags?: { bot_id?: string };
};
export type Placement = {
  name: string;
  bot: string;
  higher: string[];
  managed: string[];
  recommended: boolean;
};
export const cleanupHelp =
  "Open Server Settings → Members, find the management bot, choose Kick and check again. Never remove another service by mistake.";
export class Visit {
  private challenge?: {
    channel: string;
    message: string;
    expires: number;
    digest: string;
  };
  private owner = "";
  private publisher = new Publishing();
  private identity = "";
  async publish(
    a: Command,
    p: Project,
    save: (p: Project) => void,
    active: () => boolean,
    approve: (detail: string) => Promise<boolean>,
  ) {
    if (
      !this.execution ||
      this.checkOnly ||
      !this.verified ||
      this.ended ||
      p.base.id !== this.guild
    )
      throw Error("Use a verified migration visit.");
    const server = await this.scan(true);
    return this.publisher.run(
      a,
      p,
      save,
      {
        server,
        bot: this.identity,
        api: this.api,
        active: () => !this.ended && active(),
        ask: (r, d) => this.ask(r, d),
        confirm: (d) => this.confirm(d),
      },
      approve,
    );
  }
  private authorized?: { run: string; steps: Step[] };
  revoke() {
    this.authorized = undefined;
  }
  private verified = false;
  private ended = false;
  private attached = false;
  private checking = false;
  constructor(
    private api: Request,
    readonly guild: string,
    readonly checkOnly = true,
    readonly execution = false,
    readonly deep = execution,
    readonly undo?: Readonly<{ slot: string; days: number }>,
  ) {
    if (!deep && (execution || undo))
      throw Error("This visit requires a deep audit.");
    if (!/^\d{16,21}$/.test(guild)) throw Error("Use the server ID.");
  }
  get consent() {
    return (
      (this.deep
        ? "Deep audit. Read settings, roles, member names, IDs and role assignments. "
        : "Read server settings and roles only. ") +
      (this.checkOnly
        ? "Check Only includes integration and webhook metadata and channel age settings. "
        : "") +
      (this.undo
        ? "Save an encrypted undo snapshot of human member IDs and roles for " +
          this.undo.days +
          " days. "
        : "No separate full member undo snapshot. ") +
      (this.execution
        ? "Migration visit. Only separately approved changes can run."
        : "No changes to server settings.")
    );
  }
  private async memberships(): Promise<Guild[]> {
    const list = await this.api("/users/@me/guilds?limit=200");
    if (!Array.isArray(list) || list.some((g) => typeof g?.id !== "string"))
      throw Error("Cannot confirm server membership.");
    return list;
  }
  get canLeave() {
    return this.attached && !this.ended;
  }
  private async inspect() {
    if (this.ended) throw Error("Start a new visit.");
    const list = await this.memberships();
    const others = list.filter((g) => g.id !== this.guild);
    if (others.length)
      throw Error(
        "Stop. This bot is in other servers: " +
          others.map((x) => x.name + " (" + x.id + ")").join(", ") +
          ". Remove it there first. " +
          cleanupHelp,
      );
    if (!list.length)
      throw Error(
        "No server found. Invite the dedicated bot to the selected server, then check again.",
      );
    const app = await this.api("/applications/@me");
    const self = await this.api("/users/@me");
    if (!self.bot || self.id !== app.id || app.interactions_endpoint_url)
      throw Error(
        "Use a dedicated management bot without another service connected.",
      );
    const g = await this.api("/guilds/" + this.guild);
    if (
      g.id !== this.guild ||
      !g.owner_id ||
      g.owner_id !== (app.team?.owner_user_id ?? app.owner?.id)
    )
      throw Error(
        "Use a bot owned by this server’s owner or their own developer team.",
      );
    if (this.owner && this.owner !== g.owner_id)
      throw Error("Ownership changed. End this visit.");
    const me = await this.api("/guilds/" + this.guild + "/members/" + self.id);
    const roles: Role[] = g.roles;
    const own = roles.find((r) => r.managed && r.tags?.bot_id === self.id);
    if (!own || me.roles.length !== 1 || me.roles[0] !== own.id)
      throw Error(
        "Use a dedicated bot with just its own managed role. Do not use a moderation or verification bot.",
      );
    if (this.identity && this.identity !== self.id)
      throw Error("Bot identity changed.");
    this.identity = self.id;
    this.owner = g.owner_id;
    this.attached = true;
    if (!(BigInt(own.permissions) & admin))
      throw Error(
        "Administrator is missing from the bot role. Review the risks and invite the bot again.",
      );
    const higher = roles
      .filter(
        (r) =>
          r.id !== own.id && r.id !== this.guild && r.position >= own.position,
      )
      .map((r) => r.name);
    const placement: Placement = {
      name: g.name,
      bot: own.name,
      higher,
      managed: roles.filter((r) => r.managed).map((r) => r.name),
      recommended: higher.length === 0,
    };
    return { g, placement, temporaryRole: own.id, botId: self.id };
  }
  async check() {
    return (await this.inspect()).placement;
  }
  private async ask(reason: string, digest: string) {
    const dm = await this.api("/users/@me/channels", "POST", {
      recipient_id: this.owner,
    });
    const label = String(randomInt(100000, 1000000));
    const sent = await this.api("/channels/" + dm.id + "/messages", "POST", {
      content:
        "Discord Secure Setup & Audit · server " +
        this.guild +
        " · visit " +
        label +
        "\n" +
        reason
          .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
          .replace(/([\\*_~|<>@#`])/g, "\\$1") +
        "\nOnly if you started this in your own app and the number matches, react to THIS message with ✅ within 3 minutes. Never share a token. If unexpected, remove the bot.",
      allowed_mentions: { parse: [] },
    });
    if (!sent?.id) throw Error("Discord did not confirm delivery.");
    this.challenge = {
      channel: dm.id,
      message: sent.id,
      expires: Date.now() + 180000,
      digest,
    };
    return label;
  }
  async begin() {
    const placement = await this.check();
    if (this.challenge || this.verified)
      throw Error("A visit is already active.");
    const label = await this.ask(this.consent, "visit");
    return { placement, label };
  }
  private async confirm(digest: string) {
    const proof = this.challenge;
    if (
      !proof ||
      this.ended ||
      proof.digest !== digest ||
      Date.now() >= proof.expires ||
      this.checking
    )
      throw Error("Verification expired or changed. Start again.");
    this.checking = true;
    try {
      const people = await this.api(
        "/channels/" +
          proof.channel +
          "/messages/" +
          proof.message +
          "/reactions/" +
          encodeURIComponent("✅") +
          "?limit=100",
      );
      if (!people.some((p: { id: string }) => p.id === this.owner))
        throw new Pending(
          "Waiting for the owner to react with ✅ to the matching direct message.",
        );
      if (this.challenge !== proof || Date.now() >= proof.expires || this.ended)
        throw Error("Verification expired.");
      this.challenge = undefined;
    } finally {
      this.checking = false;
    }
  }
  async authorize(
    summary: string,
    plan: string,
    sensitive: boolean,
    execute?: { run: string; steps: Step[] },
  ) {
    this.revoke();
    if (
      this.ended ||
      !this.verified ||
      this.checkOnly ||
      (execute && !this.execution)
    )
      throw Error("This visit cannot approve changes.");
    // Consume a private queue while retaining the runner's step identities.
    const scope = execute && { ...execute, steps: execute.steps.slice() };
    await this.check();
    if (!sensitive) {
      this.authorized = scope;
      return { approved: true };
    }
    const digest = createHash("sha256")
      .update(this.guild)
      .update(execute ? "execute" : "review")
      .update(plan)
      .update(summary)
      .digest("hex");
    if (
      !this.challenge ||
      this.challenge.digest !== digest ||
      Date.now() >= this.challenge.expires
    ) {
      this.challenge = undefined;
      if (!summary || summary.length > 1350)
        throw Error(
          "Review a smaller selection so Discord can show every change.",
        );
      return {
        approved: false,
        label: await this.ask(
          (execute
            ? "Authorize these actual changes. Check the matching plan fingerprint in your app first.\n"
            : "Review this exact proposal only. No changes will be applied.\n") +
            summary,
          digest,
        ),
      };
    }
    await this.confirm(digest);
    this.authorized = scope;
    return { approved: true };
  }
  async scan(
    deep: boolean,
    labels?: Map<string, string>,
    previous?: Assignment[],
  ): Promise<Server> {
    if (this.ended || (deep && !this.deep))
      throw Error("Start a new visit to approve a deep audit.");
    if (!this.verified) {
      await this.confirm("visit");
      this.verified = true;
    }
    const { g, placement, temporaryRole, botId } = await this.inspect(),
      prefix = "/guilds/" + this.guild;
    const rooms = await this.api(prefix + "/channels");
    const security: string[] = [];
    if (!placement.recommended)
      security.push(
        "Move the bot above these roles and check again: " +
          placement.higher.join(", "),
      );
    security.push(
      "Managed roles cannot be edited: " + placement.managed.join(", "),
    );
    if (!g.mfa_level)
      security.push(
        "Require two-factor authentication for moderators in Safety Setup.",
      );
    if (g.verification_level < 2)
      security.push("Review verification level. New accounts may join a raid.");
    if (g.explicit_content_filter !== 2)
      security.push("Review the media filter for all members.");
    if (!g.features.includes("MEMBER_VERIFICATION_GATE_ENABLED"))
      security.push(
        "Review Rules Screening before allowing new members to speak.",
      );
    let ob: any = {};
    if (g.features.includes("COMMUNITY"))
      try {
        ob = await this.api(prefix + "/onboarding");
      } catch {
        security.push("Onboarding status unknown. Check in Discord.");
      }
    const native = await inventory(
      this.api,
      g,
      ob,
      !security.includes("Onboarding status unknown. Check in Discord."),
      this.checkOnly ? { botId, rooms } : undefined,
    );
    if (native.rules) {
      const rules = native.rules;
      security.push(
        "AutoMod · " +
          rules.filter((r: any) => r.enabled).length +
          " active rules. Check exemptions, blocked words and alert destinations.",
      );
    } else {
      security.push("AutoMod could not be checked.");
    }
    // Match personal overwrites without storing raw Discord member IDs.
    const ref = (id: string) =>
      createHash("sha256")
        .update(g.id + ":" + id)
        .digest("hex")
        .slice(0, 32);
    for (const room of rooms) {
      room.parent_id ??= null;
      if (!room.permission_overwrites) {
        room.incomplete = true;
        room.permission_overwrites = [];
      }
      for (const x of room.permission_overwrites)
        if (x.type === 1) x.id = ref(x.id);
    }
    let threads: Server["threads"];
    try {
      const result = await this.api(prefix + "/threads/active");
      threads = result.threads.map((t: any) => ({
        name: t.name,
        parent: t.parent_id,
        private: t.type === 12,
        locked: !!t.thread_metadata?.locked,
      }));
      security.push(
        "Only active threads are included. Verify archived threads and private membership in Discord.",
      );
    } catch {
      security.push(
        "Active threads unavailable. Check thread access in Discord.",
      );
    }
    const members: NonNullable<Server["members"]> = [];
    if (deep) {
      let after = "0";
      for (;;) {
        const rows = await this.api(
          prefix + "/members?limit=1000&after=" + after,
        );
        if (!Array.isArray(rows) || rows.length > 1000)
          throw Error("Invalid member page.");
        for (const row of rows)
          if (row.user.id !== botId) {
            if (previous && !row.user.bot)
              previous.push({ member: row.user.id, roles: row.roles });
            if (row.user.username)
              labels?.set(ref(row.user.id), row.user.username);
            members.push({
              ref: ref(row.user.id),
              roles: row.roles,
              bot: !!row.user.bot,
              owner: row.user.id === g.owner_id,
              pending: !!row.pending,
              timedOut:
                Date.parse(row.communication_disabled_until) > Date.now(),
            });
          }
        if (rows.length < 1000) break;
        const next = rows.at(-1).user.id;
        if (next === after) throw Error("Incomplete member scan");
        after = next;
      }
    }
    if (
      this.execution &&
      (security.includes("Onboarding status unknown. Check in Discord.") ||
        !deep ||
        !placement.recommended ||
        !threads ||
        !members.some((m) => m.owner) ||
        new Set(members.map((m) => m.ref)).size !== members.length ||
        members.some((m) =>
          m.roles.some((id) => !g.roles.some((r: Role) => r.id === id)),
        ))
    )
      throw Error(
        "Execution needs a complete deep scan, active threads and top bot placement.",
      );
    return server.parse({
      native,
      id: g.id,
      name: g.name,
      // This role is recreated with a different ID on every visit.
      roles: g.roles
        .filter((r: Role) => r.id !== temporaryRole)
        .map((r: Role) => ({
          ...r,
          botId: r.managed ? r.tags?.bot_id : undefined,
        })),
      rooms,
      threads,
      onboarding: !!ob.enabled,
      advanced: ob.mode === 1,
      defaults: ob.default_channel_ids,
      security,
      members: deep ? members : undefined,
      coverage: deep
        ? members.length +
          " role combinations sampled from member records. Individual overrides need review."
        : "Standard · member counts unknown",
    });
  }

  async executeStep(op: Step, run: string, people: Assignment[]) {
    if (!this.execution || this.checkOnly || !this.verified || this.ended)
      throw Error("Start a verified execution visit.");
    if (this.authorized?.run !== run || this.authorized.steps.shift() !== op)
      throw Error("Approve the exact migration segment first.");
    const prefix = "/guilds/" + this.guild;
    const reason =
      "Secure Setup " +
      run.slice(0, 12) +
      " / " +
      op.phase +
      " / " +
      op.id.slice(0, 12);
    const check = (id: string) => {
      if (!/^\d{16,21}$/.test(id))
        throw Error("Unresolved Discord identifier.");
      return id;
    };
    if (op.fix) return writeFix(this.api, prefix, op.fix, reason);
    if (op.member) {
      const m = people.find(
        (row) =>
          createHash("sha256")
            .update(this.guild + ":" + row.member)
            .digest("hex")
            .slice(0, 32) === op.member!.ref,
      );
      if (!m) throw Error("Missing member mapping.");
      return this.api(
        prefix +
          "/members/" +
          check(m.member) +
          "/roles/" +
          check(op.member.role),
        op.member.add ? "PUT" : "DELETE",
        undefined,
        reason,
      );
    }
    if (op.roles) {
      const r = op.roles[0];
      if (r.managed) throw Error("Managed role.");
      return op.create
        ? this.api(
            prefix + "/roles",
            "POST",
            { name: r.name, permissions: r.permissions },
            reason,
          )
        : this.api(
            prefix + "/roles/" + check(r.id),
            "PATCH",
            { permissions: r.permissions },
            reason,
          );
    }
    const c = op.rooms![0];
    if (op.exceptionRole) {
      const target = c.permission_overwrites.find(
        (x) => x.type === 0 && x.id === op.exceptionRole,
      );
      if (!target || op.rooms?.length !== 1 || op.create || c.type !== 0)
        throw Error("Invalid managed room change.");
      return this.api(
        "/channels/" + check(c.id) + "/permissions/" + check(target.id),
        "PUT",
        { allow: target.allow, deny: target.deny, type: 0 },
        reason,
      );
    }
    const body = {
      name: c.name,
      ...(c.type !== 4 ? { parent_id: check(c.parent_id!) } : {}),
      permission_overwrites: c.permission_overwrites.map((x) => {
        if (x.type) throw Error("Personal rules require review.");
        return { ...x, id: check(x.id) };
      }),
    };
    return op.create
      ? this.api(
          prefix + "/channels",
          "POST",
          { ...body, type: c.type },
          reason,
        )
      : this.api("/channels/" + check(c.id), "PATCH", body, reason);
  }

  async leave() {
    if (this.ended) return;
    this.ended = true;
    this.revoke();
    this.challenge = undefined;
    this.verified = false;
    if (!this.attached) throw Error("No verified target. " + cleanupHelp);
    const list = await this.memberships();
    if (list.some((g) => g.id === this.guild))
      await this.api("/users/@me/guilds/" + this.guild, "DELETE");
    if ((await this.memberships()).length)
      throw Error("The bot still has server memberships. " + cleanupHelp);
  }
}
export class Pending extends Error {}
