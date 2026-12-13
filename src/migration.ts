import { z } from "zod";
export const modes = [
  "Live Migration",
  "Limited Maintenance",
  "Full Maintenance",
] as const;
export const options = z.object({
  exceptionRoom: z.string().max(40).default(""),
  exceptionRole: z.string().max(40).default(""),
  mode: z.enum(modes).default(modes[0]),
  selected: z.array(z.string().max(60)).default([]),
  protected: z.array(z.string().max(40)).default([]),
  members: z.string().max(40).default(""),
  trusted: z.array(z.string().max(40)).default([]),
  finish: z.boolean().default(false),
  deadline: z.string().max(32).default(""),
  pilot: z.boolean().default(true),
});
export type Options = z.infer<typeof options>;
export type Review = {
  id: string;
  mode: Options["mode"];
  guild: string;
  name: string;
  lines: string[];
  warnings: string[];
  timeout: boolean;
  history: boolean;
  risks: boolean;
  maintenance: boolean;
  kit: boolean;
  pilot: boolean;
  count: number;
  backup: boolean;
  action: string;
  digest: string;
};
export type LogView = {
  id: string;
  date: string;
  action: string;
  state: string;
  mode: string;
  steps: {
    id: string;
    title: string;
    phase: string;
    status: string;
    canUndo: boolean;
  }[];
  summary: string[];
  deadline?: string;
};
export const commands = z.enum([
  "repair",
  "protect",
  "plan",
  "run",
  "kit",
  "openKit",
  "resume",
  "restore",
  "undo",
  "stop",
  "history",
  "cancel",
]);
export const instruction = z.object({
  cmd: commands,
  slot: z.uuid(),
  options: options.optional(),
  id: z.uuid().optional(),
  pass: z.string().max(1024).optional(),
  ack: z.boolean().optional(),
  history: z.boolean().optional(),
  remote: z.boolean().optional(),
  timeout: z.boolean().optional(),
  verified: z.boolean().optional(),
  selected: z.array(z.uuid()).optional(),
});
export type Instruction = z.infer<typeof instruction>;
export type Outcome = {
  review?: Review;
  logs?: LogView[];
  label?: string;
  waiting?: string;
  message?: string;
  ended?: boolean;
  refresh?: boolean;
};

import type { Project, Server } from "./model";
// Bind a fictional setup to a scanned server as additions only. Existing IDs,
// roles (including @everyone), rooms and defaults stay intact.
export function bindSetup(p: Project, live: Server): Project {
  if (
    p.mode !== "Setup" ||
    p.review ||
    p.base.id !== "everyone" ||
    p.draft.id !== p.base.id
  )
    throw Error("Use a local setup project.");
  const result = structuredClone(p),
    s = result.draft;
  if (
    s.onboarding &&
    (live.onboarding ||
      live.defaults.length ||
      live.security.some((x) => x.includes("Onboarding status unknown")))
  )
    throw Error("Review existing onboarding in a redesign first.");
  const previous = s.id;
  for (const c of s.rooms) {
    if (
      live.rooms.some(
        (x) =>
          x.name.toLowerCase() === c.name.toLowerCase() && x.type === c.type,
      )
    )
      throw Error(
        "Matching room " +
          c.name +
          " exists. Use Complete Redesign to match it explicitly.",
      );
    for (const x of c.permission_overwrites)
      if (x.id === previous && !x.type) x.id = live.id;
  }
  for (const r of s.roles)
    if (
      r.id !== previous &&
      live.roles.some((x) => x.name.toLowerCase() === r.name.toLowerCase())
    )
      throw Error(
        "Matching role " +
          r.name +
          " exists. Choose an explicit role in Complete Redesign.",
      );
  if (s.roles.find((r) => r.id === previous)?.permissions !== "0")
    throw Error("Review @everyone separately on the actual server.");
  result.base = structuredClone(live);
  result.draft = {
    ...structuredClone(live),
    roles: [
      ...structuredClone(live.roles),
      ...s.roles.filter((r) => r.id !== previous),
    ],
    rooms: [...structuredClone(live.rooms), ...s.rooms],
    onboarding: live.onboarding || s.onboarding,
    defaults: s.onboarding ? s.defaults : live.defaults,
  };
  result.mode = "Review";
  delete result.layout;
  delete result.sent;
  delete result.reports;
  delete result.backups;
  delete result.history;
  for (const policy of [
    ...(result.policies ?? []),
    ...(result.presets ?? []),
  ]) {
    for (const x of policy.rules) if (x.id === previous) x.id = live.id;
  }
  return result;
}
