const languages = [
  { code: "en", native: "English" },
  { code: "hi", native: "हिन्दी" },
  { code: "ta", native: "தமிழ்" }
];

const state = { language: null, answers: {}, plan: null, approval: null, history: ["language"] };
const views = Array.from(document.querySelectorAll(".view"));
const backButton = document.querySelector("#backButton");
const exportPlanButton = document.querySelector("#exportPlanButton");
const piBuildPanel = document.querySelector("#piBuildPanel");
const piWorkflowStatus = document.querySelector("#piWorkflowStatus");
const freeModelSelect = document.querySelector("#freeModelSelect");
const piGenerationProgress = document.querySelector("#piGenerationProgress");
const piProgressLog = document.querySelector("#piProgressLog");
const piLiveOutput = document.querySelector("#piLiveOutput");
const MAX_PI_LIVE_OUTPUT_CHARS = 12000;
let piLiveOutputLength = 0;
let piLiveOutputTruncated = false;
let piWaitingTimer;

window.bya.isTestMode().then((isTestMode) => {
  exportPlanButton.hidden = !isTestMode;
});

window.bya.isBrowserPreview().then((isBrowserPreview) => {
  piBuildPanel.hidden = !isBrowserPreview;
  if (isBrowserPreview) refreshPiStatus();
});

async function setPiWorkflowStatus(key, values = {}) {
  const { ui } = await window.bya.getLocale(state.language || "en");
  let message = ui[key] || "";
  for (const [name, value] of Object.entries(values)) {
    message = message.replace(`{${name}}`, value);
  }
  piWorkflowStatus.textContent = message;
}

function showPiError(error) {
  piWorkflowStatus.textContent = error.message;
}

function formatPiProgress(ui, key, values = {}) {
  let message = ui[key] || key;
  for (const [name, value] of Object.entries(values)) {
    message = message.replace(`{${name}}`, String(value));
  }
  return message;
}

function startPiProgress(ui) {
  if (piWaitingTimer) clearInterval(piWaitingTimer);
  piWaitingTimer = undefined;
  piProgressLog.replaceChildren();
  piLiveOutput.textContent = ui.piLiveOutputWaiting;
  piLiveOutputLength = 0;
  piLiveOutputTruncated = false;
  piGenerationProgress.hidden = false;
}

function showPiProgress(event, ui) {
  if (event.type === "stage" || event.type === "retry") {
    const key = event.type === "retry" ? "piProgressRetrying" : event.key;
    const values = event.values || event;
    const message = formatPiProgress(ui, key, {
      ...values,
      ...(key === "piProgressWaiting" ? { seconds: 0 } : {}),
    });

    const entry = document.createElement("li");
    entry.textContent = message;
    piProgressLog.appendChild(entry);
    if (key === "piProgressWaiting") {
      const startedAt = Date.now();
      const updateWaitingStatus = () => {
        piWorkflowStatus.textContent = formatPiProgress(ui, key, {
          ...values,
          seconds: Math.floor((Date.now() - startedAt) / 1000),
        });
      };
      if (piWaitingTimer) clearInterval(piWaitingTimer);
      updateWaitingStatus();
      piWaitingTimer = setInterval(updateWaitingStatus, 1000);
    } else {
      if (piWaitingTimer) clearInterval(piWaitingTimer);
      piWaitingTimer = undefined;
      piWorkflowStatus.textContent = message;
    }
    if (event.key === "piProgressNoResponse" && piLiveOutputLength === 0) {
      piLiveOutput.textContent = ui.piLiveOutputNoResponse;
    }
    return;
  }

  if (event.type === "text_delta" && typeof event.text === "string") {
    const remaining = MAX_PI_LIVE_OUTPUT_CHARS - piLiveOutputLength;
    if (remaining > 0) {
      const visibleText = event.text.slice(0, remaining);
      piLiveOutput.append(document.createTextNode(visibleText));
      piLiveOutputLength += visibleText.length;
      piLiveOutput.scrollTop = piLiveOutput.scrollHeight;
    }
    if (event.text.length > remaining && !piLiveOutputTruncated) {
      piLiveOutput.append(document.createTextNode(ui.piLiveOutputTruncated));
      piLiveOutputTruncated = true;
    }
  }
}

async function applyPiStatus(status) {
  const { ui } = await window.bya.getLocale(state.language || "en");
  document.querySelector("#openGeneratedPreview").hidden = true;
  piGenerationProgress.hidden = true;
  document.querySelector("#outputRootPath").textContent =
    `${ui.outputRootLabel}: ${status.outputRoot}`;
  document.querySelector("#connectPiButton").hidden = status.connected;
  document.querySelector("#piModelStep").hidden = !status.connected;

  freeModelSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = ui.chooseFreeModel;
  freeModelSelect.appendChild(placeholder);

  (status.models || []).forEach((model) => {
    const option = document.createElement("option");
    option.value = model.id;
    option.textContent = `${model.name} (${model.id})`;
    freeModelSelect.appendChild(option);
  });
  document.querySelector("#generateAppButton").disabled = true;

  if (!status.connected) {
    await setPiWorkflowStatus("piNeedsConnection");
  } else if (status.modelError) {
    piWorkflowStatus.textContent = status.modelError;
  } else {
    await setPiWorkflowStatus(status.models?.length ? "piConnected" : "piNoFreeModels");
  }
}

async function refreshPiStatus() {
  try {
    await applyPiStatus(await window.bya.getPiStatus());
  } catch (error) {
    showPiError(error);
  }
}

function showView(viewId) {
  views.forEach((view) => view.classList.toggle("active", view.id === viewId));
  backButton.hidden = viewId === "languageView" || viewId === "approvedView";
  window.scrollTo(0, 0);
}

function goTo(viewId) {
  state.history.push(viewId);
  showView(viewId);
}

async function applyTranslations(language) {
  const { ui } = await window.bya.getLocale(language);
  document.documentElement.lang = language;

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const translation = ui[element.dataset.i18n];
    if (translation) element.textContent = translation;
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    const translation = ui[element.dataset.i18nPlaceholder];
    if (translation) element.placeholder = translation;
  });

  document.querySelectorAll("[data-i18n-aria-label]").forEach((element) => {
    const translation = ui[element.dataset.i18nAriaLabel];
    if (translation) element.setAttribute("aria-label", translation);
  });
}

function renderLanguages() {
  const grid = document.querySelector("#languageGrid");
  languages.forEach((language) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "language-option";
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", "false");
    button.textContent = language.native;
    button.addEventListener("click", async () => {
      state.language = language.code;
      await applyTranslations(language.code);
      document.querySelectorAll(".language-option").forEach((option) => {
        option.classList.remove("selected");
        option.setAttribute("aria-checked", "false");
      });
      button.classList.add("selected");
      button.setAttribute("aria-checked", "true");
      document.querySelector("#languageNext").disabled = false;
    });
    grid.appendChild(button);
  });
}

document.querySelector("#languageNext").addEventListener("click", () => goTo("ideaView"));

document.querySelector("#ideaForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const idea = document.querySelector("#idea").value.trim();
  const error = document.querySelector("#ideaError");
  const { ui } = await window.bya.getLocale(state.language);

  if (!idea) {
    error.textContent = ui.ideaError;
    document.querySelector("#idea").focus();
    return;
  }

  error.textContent = "";
  state.answers.idea = idea;
  goTo("questionsView");
});

document.querySelector("#questionsForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  state.answers.people = document.querySelector("#people").value;
  state.answers.mainAction = document.querySelector("#mainAction").value;
  state.answers.location = document.querySelector("#location").value;
  state.answers.mustHave = document.querySelector("#mustHave").value;

  try {
    state.plan = await window.bya.createPlan(state.answers, state.language);
    renderPlan();
    goTo("planView");
  } catch (error) {
    const { ui } = await window.bya.getLocale(state.language);
    window.alert(ui.planError);
  }
});

function renderPlan() {
  document.querySelector("#planPurpose").textContent = state.plan.purpose;
  document.querySelector("#planUsers").textContent = state.plan.users;

  const actions = document.querySelector("#planActions");
  actions.replaceChildren();
  state.plan.actions.forEach((action) => {
    const item = document.createElement("li");
    item.textContent = action;
    actions.appendChild(item);
  });

  const screens = document.querySelector("#planScreens");
  screens.replaceChildren();
  state.plan.screens.forEach((screen, index) => {
    const item = document.createElement("div");
    item.className = "screen-item";

    const number = document.createElement("span");
    number.className = "screen-number";
    number.textContent = String(index + 1);

    const copy = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = screen.name;
    const description = document.createElement("span");
    description.textContent = screen.description;
    copy.append(name, description);

    item.append(number, copy);
    screens.appendChild(item);
  });
}

backButton.addEventListener("click", () => {
  state.history.pop();
  const previous = state.history[state.history.length - 1] || "languageView";
  showView(previous);
});

document.querySelector("#editButton").addEventListener("click", () => goTo("questionsView"));

document.querySelector("#approveButton").addEventListener("click", () => {
  state.approval = {
    ...state.plan,
    approvedAt: new Date().toISOString(),
    language: state.language
  };
  localStorage.setItem("bya-approved-plan", JSON.stringify(state.approval));
  goTo("approvedView");
});

document.querySelector("#connectPiButton").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const { authorizationUrl } = await window.bya.startOpenRouterLogin();
    document.querySelector("#openRouterAuthorizationLink").href = authorizationUrl;
    document.querySelector("#piAuthorizationStep").hidden = false;
    await setPiWorkflowStatus("piAuthorizationInstructions");
  } catch (error) {
    showPiError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#finishOpenRouterLoginButton").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const code = document.querySelector("#openRouterCode").value.trim();
  button.disabled = true;
  try {
    const status = await window.bya.exchangeOpenRouterCode(code);
    document.querySelector("#openRouterCode").value = "";
    document.querySelector("#piAuthorizationStep").hidden = true;
    await applyPiStatus(status);
  } catch (error) {
    showPiError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#refreshFreeModelsButton").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const { models } = await window.bya.refreshPiModels();
    await applyPiStatus({ ...(await window.bya.getPiStatus()), models });
  } catch (error) {
    showPiError(error);
  } finally {
    button.disabled = false;
  }
});

freeModelSelect.addEventListener("change", () => {
  document.querySelector("#generateAppButton").disabled = !freeModelSelect.value;
});

document.querySelector("#generateAppButton").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  if (!state.approval || !freeModelSelect.value) return;
  button.disabled = true;
  try {
    const { ui } = await window.bya.getLocale(state.language || "en");
    startPiProgress(ui);
    await setPiWorkflowStatus("piGenerating");
    const { outputPath, projectId } = await window.bya.generateApp(
      state.approval,
      freeModelSelect.value,
      (progress) => showPiProgress(progress, ui)
    );
    const previewLink = document.querySelector("#openGeneratedPreview");
    previewLink.href = `/generated-apps/${encodeURIComponent(projectId)}/`;
    previewLink.hidden = false;
    await setPiWorkflowStatus("piGeneratedApp", { path: outputPath });
  } catch (error) {
    showPiError(error);
  } finally {
    if (piWaitingTimer) clearInterval(piWaitingTimer);
    piWaitingTimer = undefined;
    button.disabled = !freeModelSelect.value;
  }
});

document.querySelector("#disconnectPiButton").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await window.bya.disconnectPi();
    document.querySelector("#piAuthorizationStep").hidden = true;
    await applyPiStatus(await window.bya.getPiStatus());
    await setPiWorkflowStatus("piDisconnected");
  } catch (error) {
    showPiError(error);
  } finally {
    button.disabled = false;
  }
});

exportPlanButton.addEventListener("click", () => {
  if (!state.approval) return;
  const blob = new Blob([JSON.stringify(state.approval, null, 2)], { type: "application/json" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = "approved-plan.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
});

document.querySelector("#startOverButton").addEventListener("click", async () => {
  state.language = null;
  state.answers = {};
  state.plan = null;
  state.approval = null;
  state.history = ["language"];
  document.querySelector("#ideaForm").reset();
  document.querySelector("#questionsForm").reset();
  document.querySelector("#ideaError").textContent = "";
  await applyTranslations("en");
  document.querySelectorAll(".language-option").forEach((option) => {
    option.classList.remove("selected");
    option.setAttribute("aria-checked", "false");
  });
  document.querySelector("#languageNext").disabled = true;
  showView("languageView");
});

renderLanguages();
