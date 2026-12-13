import { z } from "zod";
const id = z.string().regex(/^[\w-]{1,40}$/);
const words = z.array(z.string().max(60)).max(1000);
const metadata = z.object({
  keyword_filter: words.optional(),
  regex_patterns: z.array(z.string().max(260)).max(10).optional(),
  allow_list: words.optional(),
  presets: z.array(z.number().int()).optional(),
  mention_total_limit: z.number().int().min(0).max(50).optional(),
  mention_raid_protection_enabled: z.boolean().optional(),
});
const action = z.object({
  type: z.number().int(),
  metadata: z
    .object({
      channel_id: id.optional(),
      duration_seconds: z.number().int().min(1).max(2419200).optional(),
      custom_message: z.string().max(150).nullish(),
    })
    .default({}),
});
export const moderationRule = z.object({
  id,
  name: z.string().min(1).max(150),
  event_type: z.number().int(),
  trigger_type: z.number().int(),
  enabled: z.boolean(),
  trigger_metadata: metadata.default({}),
  actions: z.array(action),
  exempt_roles: z.array(id),
  exempt_channels: z.array(id),
  unsupported: z.boolean().optional(),
});
export type AutoRule = z.infer<typeof moderationRule>;
const snowflake = z.string().regex(/^\d{16,21}$/);
export const protection = z.object({
  inspection: z
    .object({
      observed: z.iso.datetime(),
      channels: z.array(
        z.object({
          id,
          position: z.number().int().optional(),
          age: z.boolean().optional(),
        }),
      ),
      integrations: z
        .array(
          z.object({
            id: snowflake,
            type: z.string().regex(/^[a-z0-9_-]{1,40}$/),
            enabled: z.boolean().optional(),
            bot: snowflake.optional(),
            application: snowflake.optional(),
            role: snowflake.optional(),
          }),
        )
        .optional(),
      webhooks: z
        .array(
          z.object({
            id: snowflake,
            channel: snowflake,
            type: z.number().int(),
            application: snowflake.optional(),
          }),
        )
        .optional(),
    })
    .optional(),
  features: z.array(z.string()).optional(),
  verification: z.number().int().min(0).max(4).optional(),
  media: z.number().int().min(0).max(2).optional(),
  mfa: z.boolean().optional(),
  screening: z.boolean().optional(),
  community: z.boolean(),
  raidAlerts: id.nullable().optional(),
  raidDisabled: z.boolean().optional(),
  invites: z
    .object({ total: z.number(), lasting: z.number(), rooms: z.array(id) })
    .optional(),
  hooks: z.array(id).optional(),
  rules: z.array(moderationRule).optional(),
  onboardingKnown: z.boolean(),
  questions: z.string().optional(),
  answerRoles: z.array(id).optional(),
  answerRooms: z.array(id).optional(),
});
export const tuning = z.object({
  id,
  enabled: z.boolean(),
  block: z.boolean(),
  alert: z.boolean(),
  channel: z.string().max(40),
  seconds: z.number().int().min(0).max(2419200),
  limit: z.number().int().min(1).max(50),
  raid: z.boolean(),
  words,
});
export const preferences = z.object({
  destination: id.optional(),
  selected: z.array(id).default([]),
  verification: z.number().int().min(0).max(4).optional(),
  media: z.number().int().min(0).max(2).optional(),
  staff: z.array(id).default([]),
  tuning: z.array(tuning).default([]),
  confirmed: z.array(id).default([]),
});
export type Prefs = z.infer<typeof preferences>;
export type Tuning = z.infer<typeof tuning>;
export type Native = z.infer<typeof protection>;
export type AccessFlags = { features: string[]; room?: string | null };
export type Fix =
  | { kind: "access"; before: AccessFlags; after: AccessFlags }
  | { kind: "rule"; before?: AutoRule; after: AutoRule }
  | { kind: "verification" | "media"; before: number; after: number }
  | { kind: "onboarding"; before: boolean; after: boolean };
