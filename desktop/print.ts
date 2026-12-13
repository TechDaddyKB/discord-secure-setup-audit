import { BrowserWindow } from "electron";
export async function printKey(
  parent: BrowserWindow,
  id: string,
  code: string,
) {
  // Only generated identifiers and base64url reach the isolated print view.
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^TDD2-[a-zA-Z0-9_-]{43}$/.test(code))
    throw Error("Invalid key");
  const sheet = new BrowserWindow({
    show: false,
    parent,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
      partition: "recovery-" + id,
    },
  });
  try {
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><title>Project recovery</title><h1>Discord Secure Setup &amp; Audit</h1><p>Local project ${id}.vault</p><pre>${code}</pre><p>Keep this sheet private and separate from the encrypted file. Choose Recover a project on the home screen. You need both the file and this key. This key gives no Discord access.</p>`;
    await sheet.loadURL(
      "data:text/html;charset=utf-8," + encodeURIComponent(html),
    );
    return await new Promise<boolean>((resolve) =>
      sheet.webContents.print({ silent: false }, (ok) => resolve(ok)),
    );
  } finally {
    sheet.destroy();
  }
}
