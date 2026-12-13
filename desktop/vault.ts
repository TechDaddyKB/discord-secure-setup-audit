import { valid, type Undo } from "./records";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
} from "node:crypto";
import { z } from "zod";
import { project, type Project } from "../src/model";
import { open as legacyOpen } from "./crypto";

export interface Keyring {
  lock: (secret: string) => Promise<Buffer>;
  unlock: (wrapped: Buffer) => Promise<string>;
  legacy: (wrapped: Buffer) => string;
}
const b64 = (v: Buffer) => v.toString("base64");
const bytes = (v: string) => Buffer.from(v, "base64");
const field = (size: number) =>
  z.base64().refine((x) => bytes(x).length === size);
export const box = z.strictObject({
  nonce: field(12),
  tag: field(16),
  data: z.base64(),
});
const header = z
  .strictObject({
    version: z.literal(2),
    local: z.boolean(),
    system: z.boolean(),
    salt: field(16).nullable(),
    sealedKey: z.base64(),
    recovery: box.nullable(),
  })
  .refine(
    (h) => (h.system || !!h.salt) && (h.local || (!h.system && !h.recovery)),
  );
const envelope = z.strictObject({ header, body: box });
type Header = z.infer<typeof header>;
export type Session = { key: Buffer; header: Header };
const max = 32_000_000;
export function encrypt(key: Buffer, plain: Buffer, context: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { nonce: b64(nonce), tag: b64(cipher.getAuthTag()), data: b64(data) };
}
export function decrypt(key: Buffer, v: z.infer<typeof box>, context: string) {
  const decipher = createDecipheriv("aes-256-gcm", key, bytes(v.nonce));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes(v.tag));
  return Buffer.concat([decipher.update(bytes(v.data)), decipher.final()]);
}
export async function derive(password: string, salt: string) {
  if (password.length < 12 || password.length > 1024)
    throw Error("Use 12 to 1024 characters.");
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      bytes(salt),
      32,
      { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
// Local passwords protect the data key inside the OS envelope. Portable
// archives always get their own data key, independent of any local account.
export async function createSession(
  password: string,
  local: boolean,
  ring?: Keyring,
): Promise<Session> {
  if (!local) ring = undefined;
  if (!password && !ring) throw Error("Choose a passphrase before saving.");
  const key = randomBytes(32);
  const salt = password ? b64(randomBytes(16)) : null;
  const inner = salt
    ? Buffer.from(
        JSON.stringify(
          encrypt(await derive(password, salt), key, "password-v2"),
        ),
      )
    : key;
  const sealedKey = ring ? b64(await ring.lock(b64(inner))) : b64(inner);
  return {
    key,
    header: {
      version: 2,
      local,
      system: !!ring,
      salt,
      sealedKey,
      recovery: null,
    },
  };
}
export function withRecovery(session: Session) {
  if (!session.header.local) throw Error("Local projects only");
  const secret = randomBytes(32);
  const recovery = encrypt(secret, session.key, "recovery-v2");
  return {
    code: "TDD2-" + secret.toString("base64url"),
    session: { key: session.key, header: { ...session.header, recovery } },
  };
}
export function encode(session: Session, p: Project, records?: Undo[]) {
  if (records && (session.header.local || p.review))
    throw Error("Recovery data belongs only in a full backup.");
  const clean = project.parse(p);
  const content = records
    ? { full: 1, project: clean, records: valid(records, clean.base.id) }
    : clean;
  const { header, key } = session;
  const body = encrypt(
    key,
    Buffer.from(JSON.stringify(content)),
    JSON.stringify(header),
  );
  const raw = JSON.stringify({ header, body });
  if (raw.length > max) throw Error("Project exceeds file size limit.");
  return raw;
}
function read(raw: string) {
  if (raw.length > max) throw Error("File too large");
  return JSON.parse(raw);
}
function unpack(key: Buffer, e: z.infer<typeof envelope>) {
  const value = decrypt(key, e.body, JSON.stringify(e.header));
  const payload = JSON.parse(value.toString());
  if (payload.full === 1) {
    const data = project.parse(payload.project);
    if (e.header.local || data.review) throw Error("Invalid recovery file.");
    return { data, records: valid(payload.records, data.base.id) };
  }
  return { data: project.parse(payload), records: undefined };
}
export function reopen(raw: string, session: Session) {
  const e = envelope.parse(read(raw));
  if (!e.header.local || !session.header.local)
    throw Error("Local project required.");
  return unpack(session.key, e).data;
}
export function recover(raw: string, code: string) {
  const e = envelope.parse(read(raw));
  if (
    !e.header.local ||
    !e.header.recovery ||
    !/^TDD2-[A-Za-z0-9_-]{43}$/.test(code)
  )
    throw Error("Invalid recovery file or key");
  const key = decrypt(
    Buffer.from(code.slice(5), "base64url"),
    e.header.recovery,
    "recovery-v2",
  );
  return unpack(key, e).data;
}
export async function unlock(
  raw: string,
  pass: string,
  local: boolean,
  ring?: Keyring,
) {
  const parsed = read(raw);
  if (parsed?.version === 1) {
    const data = legacyOpen(
      raw,
      pass,
      local && ring ? { unwrap: ring.legacy } : undefined,
    );
    return {
      data,
      records: undefined,
      session: await createSession(pass, local, ring),
    };
  }
  const e = envelope.parse(parsed);
  const h = e.header;
  if (h.local !== local || (h.system && !ring))
    throw Error("Wrong file type or system key unavailable");
  const inner = h.system
    ? bytes(await ring!.unlock(bytes(h.sealedKey)))
    : bytes(h.sealedKey);
  const key = h.salt
    ? decrypt(
        await derive(pass, h.salt),
        box.parse(JSON.parse(inner.toString())),
        "password-v2",
      )
    : inner;
  const { data, records } = unpack(key, e);
  // Upgrade a password-only local save without invalidating its recovery key.
  if (local && !h.system && ring) {
    h.sealedKey = b64(await ring.lock(b64(inner)));
    h.system = true;
  }
  return { data, records, session: { key, header: h } };
}
