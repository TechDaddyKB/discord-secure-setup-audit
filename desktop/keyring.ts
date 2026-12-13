import { safeStorage } from "electron";
import { randomBytes } from "node:crypto";
import type { Keyring } from "./vault";

export function trusted(platform: string, backend: string) {
  return (
    platform === "win32" ||
    platform === "darwin" ||
    (platform === "linux" &&
      ["gnome_libsecret", "kwallet", "kwallet5", "kwallet6"].includes(backend))
  );
}
export async function detect(): Promise<Keyring | undefined> {
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
    if (
      !trusted(
        process.platform,
        process.platform === "linux"
          ? safeStorage.getSelectedStorageBackend()
          : "",
      )
    )
      return;
    const ring: Keyring = {
      lock: (value) => safeStorage.encryptStringAsync(value),
      unlock: async (value) =>
        (await safeStorage.decryptStringAsync(value)).result,
      legacy: (value) => safeStorage.decryptString(value),
    };
    const probe = randomBytes(32).toString("base64");
    if ((await ring.unlock(await ring.lock(probe))) === probe) return ring;
  } catch {
    // Locked or denied keychains must never silently select a weak backend.
  }
}
