import { randomInt } from "node:crypto";
import { server, admin, type Server } from "../src/model";
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;
export function client(token: string): Request {
  if (!/^[\w.-]{25,250}$/.test(token)) throw Error("Check your bot token.");
  return async (path, method = "GET", body) => {
    const response = await fetch("https://discord.com/api/v10" + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bot " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      throw Error(
        "Discord returned " +
          response.status +
          ". Check the bot permissions, intent and connection. For rate limits, wait and try again.",
      );
    return response.status === 204 ? null : response.json();
  };
}
export class Visit {
  private code = "";
  private expires = 0;
  private owner = "";
  private verified = false;
  constructor(
    private api: Request,
    readonly guild: string,
  ) {
    if (!/^\d{16,21}$/.test(guild)) throw Error("Use the server ID.");
  }
  async check() {
    const list = await this.api("/users/@me/guilds?limit=2");
    if (list.length !== 1 || list[0].id !== this.guild)
      throw Error(
        "Invite this dedicated bot to the selected server only. Remove it from other servers first.",
      );
    const g = await this.api("/guilds/" + this.guild);
    const self = await this.api("/users/@me");
    const me = await this.api("/guilds/" + this.guild + "/members/" + self.id);
    const roles = g.roles.filter((r: any) => me.roles.includes(r.id));
    if (!self.bot || !roles.some((r: any) => BigInt(r.permissions) & admin))
      throw Error("Check the dedicated bot and Administrator permission.");
    if (this.owner && this.owner !== g.owner_id)
      throw Error("Ownership changed. End this visit.");
    this.owner = g.owner_id;
    return { g, top: Math.max(...roles.map((r: any) => r.position)) };
  }
  async begin() {
    await this.check();
    const dm = await this.api("/users/@me/channels", "POST", {
      recipient_id: this.owner,
    });
    const code = String(randomInt(10000000, 100000000));
    await this.api("/channels/" + dm.id + "/messages", "POST", {
      content:
        "Discord Secure Setup & Audit · Read server " +
        this.guild +
        "? Enter " +
        code +
        " only in your own desktop app within 3 minutes. Never share it. If unexpected, remove this bot.",
      allowed_mentions: { parse: [] },
    });
    this.code = code;
    this.expires = Date.now() + 180000;
  }
  async scan(code: string, deep: boolean): Promise<Server> {
    if (!this.verified) {
      const ok = this.code && this.code === code && Date.now() < this.expires;
      this.code = "";
      if (!ok)
        throw Error("Incorrect or expired code. End the visit and try again.");
      this.verified = true;
    }
    const { g, top } = await this.check(),
      prefix = "/guilds/" + this.guild;
    const rooms = await this.api(prefix + "/channels");
    const security: string[] = [];
    const high = g.roles.filter((r: any) => r.position > top);
    if (high.length)
      security.push(
        "Move the bot above " +
          high.length +
          " higher roles and check again. Managed roles remain protected.",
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
    try {
      const rules = await this.api(prefix + "/auto-moderation/rules");
      security.push(
        "AutoMod · " +
          rules.filter((r: any) => r.enabled).length +
          " active rules. Check exemptions, blocked words and alert destinations.",
      );
    } catch {
      security.push("AutoMod could not be checked.");
    }
    const members: { roles: string[]; bot: boolean }[] = [];
    if (deep) {
      let after = "0";
      for (;;) {
        const rows = await this.api(
          prefix + "/members?limit=1000&after=" + after,
        );
        for (const row of rows)
          members.push({ roles: row.roles, bot: !!row.user.bot });
        if (rows.length < 1000) break;
        const next = rows.at(-1).user.id;
        if (next === after) throw Error("Incomplete member scan");
        after = next;
      }
    }
    return server.parse({
      id: g.id,
      name: g.name,
      roles: g.roles,
      rooms,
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
  async leave() {
    const list = await this.api("/users/@me/guilds?limit=200");
    if (list.some((g: any) => g.id === this.guild))
      await this.api("/users/@me/guilds/" + this.guild, "DELETE");
    const remaining = await this.api("/users/@me/guilds?limit=200");
    if (remaining.length)
      throw Error("Check Discord and remove the management bot manually.");
  }
}
