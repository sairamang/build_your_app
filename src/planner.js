const { getLocale } = require("./localization");

function cleanText(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function format(template, values = {}) {
  return template.replace(/\{(\w+)\}/g, (_match, key) => values[key] || "");
}

function createPlan(answers, language = "en") {
  const { plan: text } = getLocale(language);

  if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
    throw new Error(text.answersRequired);
  }

  const idea = cleanText(answers.idea);
  const people = cleanText(answers.people) || text.usersFallback;
  const mainAction = cleanText(answers.mainAction);
  const location = cleanText(answers.location);
  const mustHave = cleanText(answers.mustHave);

  if (!idea) {
    throw new Error(text.ideaRequired);
  }

  const actions = [
    mainAction ? format(text.mainAction, { action: mainAction }) : text.mainActionFallback,
    mustHave ? format(text.mustHave, { details: mustHave }) : text.mustHaveFallback,
    text.reviewAction,
    text.saveAction
  ];

  const screens = [
    { name: text.welcome, description: text.welcomeDescription },
    { name: text.getStarted, description: format(text.getStartedDescription, { people }) },
    {
      name: text.mainPage,
      description: mainAction ? format(text.mainPageDescription, { action: mainAction }) : text.mainPageFallback
    },
    { name: text.review, description: text.reviewDescription },
    { name: text.savedResult, description: text.savedResultDescription }
  ];

  if (location) {
    screens.splice(2, 0, {
      name: text.location,
      description: format(text.locationDescription, { location })
    });
  }

  return {
    title: text.title,
    purpose: idea,
    users: people,
    actions,
    screens,
    savedAt: new Date().toISOString()
  };
}

module.exports = { createPlan };
