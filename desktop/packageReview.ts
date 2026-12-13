// Offline release preflight only. No updater, executable launch or trust key
// ships in the desktop bundle. Native signing is a separate release gate.
import { createHash, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

const manifest = z.strictObject({
  product: z.literal("discord-secure-setup-audit"),
  platform: z.enum(["win32", "linux", "darwin"]),
  arch: z.enum(["arm64", "x64"]),
  build: z.number().int().positive(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export function reviewPackage(
  input: unknown,
  signature: Buffer,
  content: Buffer,
  trust: KeyObject,
  installed: { platform: string; arch: string; build: number },
) {
  const m = manifest.parse(input);
  const body = Buffer.from(JSON.stringify(m));
  if (
    trust.type !== "public" ||
    trust.asymmetricKeyType !== "ed25519" ||
    !verify(null, body, trust, signature) ||
    m.platform !== installed.platform ||
    m.arch !== installed.arch ||
    m.build <= installed.build ||
    m.bytes !== content.length ||
    m.sha256 !== createHash("sha256").update(content).digest("hex")
  )
    throw Error("Package verification failed.");
  return createHash("sha256").update(body).digest("hex");
}
