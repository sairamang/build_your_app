const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createPlan } = require("./planner");
const { getLocale } = require("./localization");

test("createPlan creates a complete plain-language plan", () => {
  const plan = createPlan({
    idea: "A simple bill reminder",
    people: "Families",
    mainAction: "remember due dates",
    location: "Phone number",
    mustHave: "Works offline"
  });

  assert.equal(plan.users, "Families");
  assert.ok(plan.purpose.includes("bill reminder"));
  assert.equal(plan.actions.length, 4);
  assert.equal(plan.screens.some((screen) => screen.name === "Location"), true);
});

test("createPlan rejects an empty idea", () => {
  assert.throws(() => createPlan({ idea: " " }), /describe your app idea/);
});

test("createPlan rejects a missing answer object", () => {
  assert.throws(() => createPlan(null), /provide your app details/);
});

test("createPlan localizes the plan and validation in Hindi", () => {
  const plan = createPlan({
    idea: "दुकान के ऑर्डर याद रखने वाला ऐप",
    people: "दुकानदार",
    mainAction: "ऑर्डर दर्ज करना"
  }, "hi");

  assert.equal(plan.title, "ऐप की योजना");
  assert.equal(plan.users, "दुकानदार");
  assert.equal(plan.actions[0], "मुख्य काम: ऑर्डर दर्ज करना।");
  assert.equal(plan.screens[0].name, "स्वागत");
  assert.throws(() => createPlan({ idea: " " }, "hi"), /अपने ऐप का विचार बताएं/);
});

test("createPlan localizes the plan in Tamil and retains user details", () => {
  const plan = createPlan({
    idea: "கடை ஆர்டர் செயலி",
    people: "கடை உரிமையாளர்கள்",
    mainAction: "ஆர்டரைப் பதிவு",
    location: "கடை முகவரி"
  }, "ta");

  assert.equal(plan.title, "செயலி திட்டம்");
  assert.equal(plan.purpose, "கடை ஆர்டர் செயலி");
  assert.equal(plan.actions[0], "முக்கிய செயல்: ஆர்டரைப் பதிவு.");
  assert.equal(plan.screens[0].name, "வரவேற்பு");
  assert.equal(plan.screens[2].name, "இடம்");
});

test("createPlan rejects unsupported languages", () => {
  assert.throws(() => createPlan({ idea: "An app" }, "te"), /This language is not available/);
});

const rendererHtml = readFileSync(require.resolve("./renderer/index.html"), "utf8");
const translationKeys = Array.from(
  rendererHtml.matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g),
  (match) => match[1]
);

for (const language of ["en", "hi", "ta"]) {
  test(`${language} includes every renderer translation`, () => {
    const { ui } = getLocale(language);
    for (const key of translationKeys) {
      assert.ok(ui[key], `Missing ${language} translation: ${key}`);
    }
  });
}
