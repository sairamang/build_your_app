const languages = [
  { code: "en", native: "English" },
  { code: "hi", native: "हिन्दी" },
  { code: "ta", native: "தமிழ்" }
];

const state = { language: null, answers: {}, plan: null, history: ["language"] };
const views = Array.from(document.querySelectorAll(".view"));
const backButton = document.querySelector("#backButton");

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
  const approval = {
    ...state.plan,
    approvedAt: new Date().toISOString(),
    language: state.language
  };
  localStorage.setItem("bya-approved-plan", JSON.stringify(approval));
  goTo("approvedView");
});

document.querySelector("#startOverButton").addEventListener("click", async () => {
  state.language = null;
  state.answers = {};
  state.plan = null;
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
