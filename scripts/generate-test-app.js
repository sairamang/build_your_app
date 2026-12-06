const fs = require("node:fs/promises");
const path = require("node:path");
const { generateTestProject } = require("../src/project-generator");

function parseArguments(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1];
    if (!["--language", "--plan", "--output"].includes(option) || !value || value.startsWith("--")) {
      throw new Error("Usage: npm run generate:test-app -- --language javascript|python --plan <file> --output <empty-directory>");
    }
    if (options[option]) throw new Error(`The ${option} option may only be provided once.`);
    options[option] = value;
  }
  if (!options["--language"] || !options["--plan"] || !options["--output"]) {
    throw new Error("Usage: npm run generate:test-app -- --language javascript|python --plan <file> --output <empty-directory>");
  }
  return options;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const planPath = path.resolve(options["--plan"]);
  const outputPath = path.resolve(options["--output"]);
  const plan = JSON.parse(await fs.readFile(planPath, "utf8"));
  const generatedPath = await generateTestProject(plan, options["--language"], outputPath);
  console.log(`Generated ${options["--language"]} test app at ${generatedPath}`);
  console.log("Open that folder in VS Code, then follow its README to run the app.");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
