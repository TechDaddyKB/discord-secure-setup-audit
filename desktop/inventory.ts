import { createHash } from "node:crypto";
import {
  moderationRule,
  protection,
  type Native,
  type AutoRule,
} from "../src/protection-schema";
import type { Request } from "./discord";

export function normalize(r: AutoRule) {
  r.actions.sort((a, b) => a.type - b.type);
  for (const a of r.actions)
    if (a.metadata.custom_message == null) delete a.metadata.custom_message;
  r.exempt_roles.sort();
  r.exempt_channels.sort();
  return r;
}
export function parseRule(raw: any, guild: string) {
  if (raw.guild_id !== guild || !/^\d{16,21}$/.test(raw.id))
    throw Error("Invalid AutoMod identity");
  const r = moderationRule.parse(raw);
  // An unfamiliar server option is never silently dropped by replacing its parent.
  if (
    ![1, 3, 4, 5].includes(r.trigger_type) ||
    r.event_type !== 1 ||
    new Set(r.actions.map((x) => x.type)).size !== r.actions.length ||
    r.actions.some(
      (x, i) =>
        ![1, 2, 3].includes(x.type) ||
        Object.keys(raw.actions[i].metadata ?? {}).some(
          (k) => !Object.hasOwn(x.metadata, k),
        ),
    ) ||
    Object.keys(raw.trigger_metadata ?? {}).some(
      (k) => !Object.hasOwn(r.trigger_metadata, k),
    )
  )
    r.unsupported = true;
  return normalize(r);
}
export async function inventory(
  api: Request,
  g: any,
  ob: any,
  known: boolean,
  inspection?: {
    botId: string;
    rooms: { id: string; position?: number; nsfw?: boolean }[];
  },
): Promise<Native> {
  const prefix = "/guilds/" + g.id;
  const result = protection.parse({
    features: [...g.features].sort(),
    verification: g.verification_level,
    media: g.explicit_content_filter,
    mfa: [0, 1].includes(g.mfa_level) ? g.mfa_level === 1 : undefined,
    screening: g.features.includes("MEMBER_VERIFICATION_GATE_ENABLED"),
    community: g.features.includes("COMMUNITY"),
    raidAlerts: g.safety_alerts_channel_id,
    raidDisabled: g.features.includes("RAID_ALERTS_DISABLED"),
    onboardingKnown: known,
    answerRoles: ob.prompts
      ?.flatMap((p: any) => p.options.flatMap((o: any) => o.role_ids))
      .sort(),
    answerRooms: ob.prompts
      ?.flatMap((p: any) => p.options.flatMap((o: any) => o.channel_ids))
      .sort(),
    questions: ob.prompts
      ? createHash("sha256").update(JSON.stringify(ob.prompts)).digest("hex")
      : undefined,
  });
  if (inspection) {
    result.inspection = {
      observed: new Date().toISOString(),
      channels: inspection.rooms.map((c) => ({
        id: c.id,
        position: Number.isInteger(c.position) ? c.position : undefined,
        age: typeof c.nsfw === "boolean" ? c.nsfw : undefined,
      })),
    };
    try {
      const items = await api(prefix + "/integrations");
      // Discord can truncate this endpoint at 50. Never claim an incomplete list is complete.
      if (Array.isArray(items) && items.length < 50) {
        result.inspection.integrations = protection.shape.inspection
          .unwrap()
          .shape.integrations.parse(
            items
              .filter(
                (x) =>
                  x.application?.id !== inspection.botId &&
                  x.application?.bot?.id !== inspection.botId,
              )
              .map((x) => ({
                id: x.id,
                type: x.type,
                enabled: x.enabled,
                bot: x.application?.bot?.id,
                application: x.application?.id,
                role: x.role_id ?? undefined,
              })),
          );
      }
    } catch {
      /* Report unknown rather than no integrations. */
    }
  }
  try {
    const rows = await api(prefix + "/auto-moderation/rules");
    const rules: AutoRule[] = rows.map((r: any) => parseRule(r, g.id));
    if (new Set(rules.map((x) => x.id)).size === rules.length)
      result.rules = rules.sort((a, b) => a.id.localeCompare(b.id));
  } catch {
    /* Unknown is different from no rules. */
  }
  // Keep only counts and selected metadata. Never retain invitation codes, URLs, tokens or creators.
  try {
    const rows = await api(prefix + "/invites");
    if (
      Array.isArray(rows) &&
      rows.every(
        (r) => Number.isInteger(r.max_age) && Number.isInteger(r.max_uses),
      )
    )
      result.invites = {
        total: rows.length,
        lasting: rows.filter((r) => !r.max_age && !r.max_uses).length,
        rooms: [
          ...new Set<string>(
            rows.flatMap((r) => (r.channel?.id ? [r.channel.id] : [])),
          ),
        ].sort(),
      };
  } catch {}
  try {
    const hooks = await api(prefix + "/webhooks");
    if (
      Array.isArray(hooks) &&
      hooks.every(
        (x) => x.guild_id === g.id && typeof x.channel_id === "string",
      )
    ) {
      result.hooks = hooks.map((x) => x.channel_id).sort();
      if (result.inspection)
        result.inspection.webhooks = protection.shape.inspection
          .unwrap()
          .shape.webhooks.parse(
            hooks.map((x) => ({
              id: x.id,
              type: x.type,
              channel: x.channel_id,
              application: x.application_id ?? undefined,
            })),
          );
    }
  } catch {}
  return protection.parse(result);
}
