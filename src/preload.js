const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("bya", {
  createPlan: (answers, language) => ipcRenderer.invoke("create-plan", answers, language),
  getLocale: (language) => ipcRenderer.invoke("get-locale", language),
  isTestMode: () => ipcRenderer.invoke("is-test-mode"),
  isBrowserPreview: async () => false
});
