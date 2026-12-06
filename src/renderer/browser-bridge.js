"use strict";

if (!window.bya) {
  async function invoke(endpoint, payload = {}) {
    const response = await fetch(`/api/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "The BYA preview request failed.");
    }
    return result;
  }

  async function generateApp(plan, modelId, onProgress = () => {}) {
    const response = await fetch("/api/pi-generate-app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan, modelId }),
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("text/event-stream")) {
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The BYA preview returned an invalid generation response.");
      }
      throw new Error(result.error || "The BYA preview request failed.");
    }

    if (!response.body) throw new Error("The BYA preview cannot stream Pi progress in this browser.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let result;
    let completed = false;
    let generationError;

    function processEvent(frame) {
      const data = frame.split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data) return;

      let event;
      try {
        event = JSON.parse(data);
      } catch {
        throw new Error("Pi progress contained an invalid event.");
      }

      if (event.type === "complete") {
        result = event.result;
        completed = true;
      } else if (event.type === "error") {
        generationError = event.message || "Pi could not generate the app.";
      } else {
        onProgress(event);
      }
    }

    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) !== -1) {
          processEvent(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
        }
        if (done) break;
      }
      if (buffer.trim()) processEvent(buffer);
    } finally {
      reader.releaseLock();
    }

    if (generationError) throw new Error(generationError);
    if (!completed) throw new Error("Pi's progress stream ended before an app was returned.");
    return result;
  }

  window.bya = {
    createPlan: (answers, language) => invoke("create-plan", { answers, language }),
    getLocale: (language) => invoke("get-locale", { language }),
    isTestMode: async () => (await invoke("is-test-mode")).isTestMode,
    isBrowserPreview: async () => true,
    getPiStatus: () => invoke("pi-status"),
    startOpenRouterLogin: () => invoke("pi-auth-start"),
    exchangeOpenRouterCode: (code) => invoke("pi-auth-exchange", { code }),
    refreshPiModels: () => invoke("pi-refresh-models"),
    generateApp,
    disconnectPi: () => invoke("pi-disconnect"),
  };
}
