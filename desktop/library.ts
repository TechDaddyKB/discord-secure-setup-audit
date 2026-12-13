import { verify } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { z } from "zod";
import bundle from "../docs/security-library.json";
import { flags, type LibraryState } from "../src/catalog";

export const endpoint =
  "https://techdaddykb.github.io/discord-secure-setup-audit/security-library.json";
const key = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA144pBlbiaveYLEXNwtiJpvll6a9ig7XDbtz5Me11LbY=
-----END PUBLIC KEY-----
`;
const schema = z.strictObject({
  payload: z.strictObject({
    version: z.number().int().positive(),
    engine: z.number().int().positive(),
    changes: z.string().min(1).max(1000),
    rules: z
      .array(
        z.strictObject({
          bit: z.number().int().min(0).max(63),
          level: z.number().int().min(1).max(4),
          why: z.string().min(1).max(350),
        }),
      )
      .min(1)
      .max(64),
  }),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
});
export function verified(input: unknown, publicKey = key) {
  const data = schema.parse(input),
    p = data.payload;
  if (
    !verify(
      null,
      Buffer.from(JSON.stringify(p)),
      publicKey,
      Buffer.from(data.signature, "base64"),
    )
  )
    throw Error("Bad signature");
  if (p.engine !== 1 || p.rules.some((r) => !flags.some(([n]) => n === r.bit)))
    throw Error("Update the app to read these rules.");
  if (
    new Set(p.rules.map((r) => r.bit)).size !== p.rules.length ||
    bundle.payload.rules.some((r) => !p.rules.some((x) => r.bit === x.bit))
  )
    throw Error("Incomplete rules");
  return data;
}
export class LibraryStore {
  private active = verified(bundle);
  private pending?: typeof this.active;
  private message = "Checking for new rules…";
  constructor(
    private path: string,
    private save: (path: string, body: string) => void,
    private trust = key,
  ) {
    if (existsSync(path))
      try {
        const local = verified(JSON.parse(readFileSync(path, "utf8")), trust);
        if (local.payload.version > this.active.payload.version)
          this.active = local;
      } catch {
        this.message = "Using bundled rules. Saved copy failed verification.";
      }
  }
  state(): LibraryState {
    return {
      current: this.active.payload,
      offer: this.pending?.payload,
      message: this.message,
    };
  }
  async check(request = fetch) {
    try {
      const response = await request(endpoint, {
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok || !response.body) throw Error();
      let body = "";
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (body.length + value.length > 65536) throw Error();
          body += value;
        }
      } finally {
        await reader.cancel();
      }
      const data = verified(JSON.parse(body), this.trust);
      const latest = this.pending ?? this.active;
      if (
        data.payload.version < latest.payload.version ||
        (data.payload.version === latest.payload.version &&
          data.signature !== latest.signature)
      )
        throw Error();
      if (data.payload.version > this.active.payload.version)
        this.pending = data;
      this.message = this.pending
        ? "Verified update available."
        : "Rules are current.";
    } catch (e) {
      this.message =
        e instanceof Error && e.message.startsWith("Update the app")
          ? e.message
          : "Could not verify an update. Keeping current rules.";
    }
    return this.state();
  }
  async requestInstall(
    version: number,
    blocked: () => boolean,
    approve: (changes: string) => Promise<boolean>,
  ) {
    const pending = this.pending;
    if (!pending || pending.payload.version !== version)
      throw Error("Review the update again.");
    if (blocked()) throw Error("Finish migration recovery first.");
    if (!(await approve(pending.payload.changes))) return this.state();
    if (blocked() || pending !== this.pending)
      throw Error("Review the update again.");
    return this.install(version);
  }
  private install(version: number) {
    if (!this.pending || version !== this.pending.payload.version)
      throw Error("Review the update again.");
    this.save(this.path, JSON.stringify(this.pending));
    this.active = this.pending;
    this.pending = undefined;
    this.message = "New rules installed. Review paused changes.";
    return this.state();
  }
}
