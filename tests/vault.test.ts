import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  encode,
  recover,
  unlock,
  withRecovery,
  type Keyring,
} from "../desktop/vault";
import { generate } from "../src/templates";
import { seal } from "../desktop/crypto";
const data = generate("Fictional Vault", ["Custom Server"], "Private", false);
const pass = "practice only password";
const ring: Keyring = {
  lock: async (x) => Buffer.from(x),
  unlock: async (x) => x.toString(),
  legacy: (x) => x.toString(),
};
test("system and passphrase are both required when selected", async () => {
  const session = await createSession(pass, true, ring);
  assert.ok(session.header.system && session.header.salt);
  const raw = encode(session, data);
  await assert.rejects(unlock(raw, pass, true));
  await assert.rejects(unlock(raw, "wrong password", true, ring));
  assert.deepEqual((await unlock(raw, pass, true, ring)).data, data);
  await assert.rejects(unlock(raw, pass, false, ring));
});
test("portable exports require their own passphrase and discard extra secrets and authority", async () => {
  await assert.rejects(createSession("", false, ring));
  await assert.rejects(createSession("short", false));
  await assert.rejects(createSession("", true));
  const archive = await createSession(pass, false, ring);
  assert.equal(archive.header.system, false);
  assert.throws(() => withRecovery(archive));
  const raw = encode(archive, {
    ...data,
    ...{ token: "fictional", approvals: ["publish"] },
    draft: { ...data.draft, ...{ botToken: "fictional" } },
  });
  assert.ok(!raw.includes("Fictional Vault"));
  assert.deepEqual((await unlock(raw, pass, false)).data, data);
  await assert.rejects(unlock(raw, "wrong password", false));
});
test("recovery is project specific, survives edits and cannot be transplanted", async () => {
  const one = withRecovery(await createSession("", true, ring));
  const two = withRecovery(await createSession("", true, ring));
  assert.notEqual(one.code, two.code);
  const raw = encode(one.session, data);
  assert.ok(!raw.includes(one.code));
  assert.throws(() => recover(raw, two.code));
  const edited = { ...data, notes: "after restart" };
  const reopened = await unlock(raw, "", true, ring);
  assert.deepEqual(recover(encode(reopened.session, edited), one.code), edited);
  const swapped = JSON.parse(raw);
  swapped.header.recovery = two.session.header.recovery;
  await assert.rejects(unlock(JSON.stringify(swapped), "", true, ring));
  assert.throws(() => recover(JSON.stringify(swapped), two.code));
  const broken = JSON.parse(raw);
  broken.body.tag = "";
  assert.throws(() => recover(JSON.stringify(broken), one.code));
});
test("legacy local saves and passphrase exports still open", async () => {
  const local = seal(data, "", {
    wrap: (x) => Buffer.from(x),
    unwrap: (x) => x.toString(),
  });
  assert.deepEqual((await unlock(local, "", true, ring)).data, data);
  await assert.rejects(unlock(local, "", false, ring));
  assert.deepEqual((await unlock(seal(data, pass), pass, false)).data, data);
});
