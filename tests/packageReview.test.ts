import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { reviewPackage } from "../desktop/packageReview";

test("offline package preflight rejects invalid or replaced candidates before handoff", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const target = { platform: process.platform, arch: process.arch, build: 7 };
  const bytes = Buffer.from("fictional package");
  const m = {
    product: "discord-secure-setup-audit",
    platform: target.platform,
    arch: target.arch,
    build: 8,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const seal = (data: unknown) =>
    sign(null, Buffer.from(JSON.stringify(data)), privateKey);
  const signature = seal(m);
  const check = (
    data: unknown = m,
    sig = signature,
    file = bytes,
    key = publicKey,
  ) => reviewPackage(data, sig, file, key, target);
  const reviewed = check();
  for (const patch of [
    { build: 6 },
    { build: 7 },
    { platform: process.platform === "linux" ? "win32" : "linux" },
    { arch: process.arch === "arm64" ? "x64" : "arm64" },
    { product: "other" },
    { extra: "unexpected" },
    { bytes: 2 },
  ]) {
    const wrong = { ...m, ...patch };
    assert.throws(() => check(wrong, seal(wrong)));
  }
  assert.throws(() => check({ ...m, build: 9 }));
  assert.throws(() => check(m, signature, bytes.subarray(1)));
  assert.throws(() => check(m, signature, Buffer.alloc(bytes.length)));
  assert.throws(() =>
    check(m, signature, bytes, generateKeyPairSync("ed25519").publicKey),
  );
  const next = { ...m, build: 9 };
  assert.notEqual(check(next, seal(next)), reviewed);
});
