const { app, BrowserWindow, shell, Menu } = require("electron");
const http = require("http");
const path = require("path");

const port = Number(process.env.PORT || 3210);
const url = `http://127.0.0.1:${port}/`;

function serverIsUp() {
  return new Promise((resolve) => {
    const request = http.get(`${url}api/health`, (response) => { response.resume(); resolve(response.statusCode === 200); });
    request.on("error", () => resolve(false));
    request.setTimeout(1500, () => { request.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await serverIsUp()) return;
  process.env.PORT = String(port);
  require(path.join(__dirname, "..", "server.js"));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await serverIsUp()) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("The local Revenue Companion server did not start.");
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    title: "Revenue Companion",
    icon: path.join(__dirname, "..", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  // Only the local app may load in this window; everything else opens in the default browser.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target)) shell.openExternal(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(url)) {
      event.preventDefault();
      if (/^https?:\/\//.test(target)) shell.openExternal(target);
    }
  });
  win.loadURL(url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    await ensureServer();
    createWindow();
    app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on("window-all-closed", () => app.quit());
}
