import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scryptSync,
} from "node:crypto";
import { z } from "zod";
import { project, type Project } from "../src/model";
export interface Store {
  wrap: (data: string) => Buffer;
  unwrap: (data: Buffer) => string;
}
const envelope = z.object({
  version: z.literal(1),
  iv: z.base64(),
  tag: z.base64(),
  salt: z.base64(),
  wrapped: z.base64().optional(),
  body: z.base64(),
});
const b64 = (v: Buffer) => v.toString("base64");
const decode = (s: string) => Buffer.from(s, "base64");
function derive(pass: string, salt: Buffer) {
  if (pass.length < 12 || pass.length > 1024)
    throw Error("Use 12 to 1024 characters");
  return scryptSync(pass, salt, 32, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 256 * 1024 * 1024,
  });
}
export function seal(data: Project, pass: string, os?: Store) {
  const salt = randomBytes(16),
    iv = randomBytes(12);
  if (!pass && !os) throw Error("A passphrase is required");
  const key = pass ? derive(pass, salt) : randomBytes(32);
  const wrapped = pass ? undefined : b64(os!.wrap(b64(key)));
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(project.parse(data)), "utf8"),
    cipher.final(),
  ]);
  return JSON.stringify({
    version: 1,
    iv: b64(iv),
    salt: b64(salt),
    wrapped,
    body: b64(body),
    tag: b64(cipher.getAuthTag()),
  });
}
export function open(text: string, pass: string, os?: Pick<Store, "unwrap">) {
  if (text.length > 32000000) throw Error("File too large");
  const v = envelope.parse(JSON.parse(text));
  if (
    decode(v.iv).length !== 12 ||
    decode(v.tag).length !== 16 ||
    decode(v.salt).length !== 16 ||
    (v.wrapped && !os)
  )
    throw Error("Invalid file");
  const key = v.wrapped
    ? decode(os!.unwrap(decode(v.wrapped)))
    : derive(pass, decode(v.salt));
  const cipher = createDecipheriv("aes-256-gcm", key, decode(v.iv));
  cipher.setAuthTag(decode(v.tag));
  return project.parse(
    JSON.parse(
      Buffer.concat([cipher.update(decode(v.body)), cipher.final()]).toString(),
    ),
  );
}
