import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { existsSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
const snowflake = z.string().regex(/^\d{16,21}$/);
export const assignment = z.object({
  member: snowflake,
  roles: z.array(snowflake),
});
export type Assignment = z.infer<typeof assignment>;
const record = z
  .object({
    guild: snowflake,
    created: z.number().int().positive(),
    expires: z.number().int().positive(),
    previous: z.array(assignment).min(1),
  })
  .refine((x) => x.created < x.expires);
export type Undo = z.infer<typeof record>;
export const lifetime = z.number().int().min(1).max(3650);
const day = 86400000;
export function snapshot(
  guild: string,
  previous: Assignment[],
  days = 30,
  created = Date.now(),
) {
  return record.parse({
    guild,
    previous,
    created,
    expires: created + lifetime.parse(days) * day,
  });
}
export function valid(input: unknown, guild: string, now = Date.now()) {
  const rows = z.array(record).parse(input);
  if (rows.some((x) => x.guild !== guild))
    throw Error("Wrong recovery server.");
  return rows.filter((x) => x.expires > now);
}
// A distinct key and authenticated file name keep undo records separate from audit data.
// Only the expiry and random slot and record IDs are visible before unlocking.
const pattern = /^([a-f0-9-]{36})\.([a-f0-9-]{36})\.(\d+)\.undo$/;
export class Records {
  constructor(
    private folder: string,
    private write: (path: string, body: string) => void,
  ) {}
  prune(now = Date.now()) {
    for (const name of readdirSync(this.folder)) {
      const m = pattern.exec(name);
      if (
        m &&
        z.uuid().safeParse(m[1]).success &&
        z.uuid().safeParse(m[2]).success &&
        Number(m[3]) <= now
      )
        unlinkSync(join(this.folder, name));
    }
  }
  open(id: string, secret: Buffer, guild: string) {
    const key = Buffer.from(
      hkdfSync("sha256", secret, z.uuid().parse(id), "member-recovery-v1", 32),
    );
    const list = () => {
      this.prune();
      return readdirSync(this.folder).filter(
        (n) => pattern.exec(n)?.[1] === id,
      );
    };
    const save = (data: Undo) => {
      const row = valid([data], guild)[0];
      if (!row) return;
      const name = id + "." + crypto.randomUUID() + "." + row.expires + ".undo";
      const nonce = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(name));
      const body = Buffer.concat([
        cipher.update(JSON.stringify(row), "utf8"),
        cipher.final(),
      ]);
      this.write(
        join(this.folder, name),
        Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64"),
      );
    };
    const read = () =>
      valid(
        list().map((name) => {
          const bytes = readFileSync(join(this.folder, name), "utf8");
          const raw = Buffer.from(bytes, "base64");
          const cipher = createDecipheriv(
            "aes-256-gcm",
            key,
            raw.subarray(0, 12),
          );
          cipher.setAuthTag(raw.subarray(12, 28));
          cipher.setAAD(Buffer.from(name));
          return JSON.parse(
            Buffer.concat([
              cipher.update(raw.subarray(28)),
              cipher.final(),
            ]).toString(),
          );
        }),
        guild,
      );
    return {
      save,
      read,
      clear: () => {
        for (const n of list()) unlinkSync(join(this.folder, n));
      },
      shorten: (days: number) => {
        const names = list(),
          rows = read();
        if (names.length !== rows.length)
          throw Error("Refresh recovery records.");
        rows.forEach((r, i) => {
          const expires = r.created + lifetime.parse(days) * day;
          if (expires >= r.expires) return;
          save({ ...r, expires });
          const path = join(this.folder, names[i]);
          if (existsSync(path)) unlinkSync(path);
        });
      },
    };
  }
}
