const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const { createPlan } = require("./planner");
const { getLocale } = require("./localization");

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 880,
    minHeight: 620,
    title: "BYA",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  window.loadFile(path.join(__dirname, "renderer", "index.html"));
}

ipcMain.handle("create-plan", (_event, answers, language) => createPlan(answers, language));
ipcMain.handle("get-locale", (_event, language) => getLocale(language));
ipcMain.handle("is-test-mode", () => !app.isPackaged);

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
