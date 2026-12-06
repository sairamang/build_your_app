"use strict";

const PREVIEW_URL = process.env.BYA_PREVIEW_URL || "http://127.0.0.1:4174";

function getModelId(args) {
  const index = args.indexOf("--model");
  const modelId = index === -1 ? undefined : args[index + 1];
  if (!modelId || modelId.startsWith("--")) {
    throw new Error("Usage: node scripts/pi-model-check.js --model <free-model-id>");
  }
  return modelId;
}

async function main() {
  const modelId = getModelId(process.argv.slice(2));
  const response = await fetch(`${PREVIEW_URL}/api/pi-test-model`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelId }),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `Preview request failed (HTTP ${response.status}).`);
  }
  if (!response.body) throw new Error("The preview did not return a readable progress stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;
  let failed = false;

  function handleFrame(frame) {
    const data = frame.split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;

    const event = JSON.parse(data);
    if (event.type === "stage") {
      process.stdout.write(`[${event.key}] ${JSON.stringify(event.values || {})}\n`);
    } else if (event.type === "text_delta") {
      process.stdout.write(event.text);
    } else if (event.type === "complete") {
      completed = true;
      process.stdout.write(`\n\nPi returned a response for ${event.result.modelId}.\n`);
    } else if (event.type === "error") {
      failed = true;
      process.stderr.write(`\nPi test failed: ${event.message}\n`);
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        handleFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
      }
      if (done) break;
    }
    if (buffer.trim()) handleFrame(buffer);
  } finally {
    reader.releaseLock();
  }

  if (failed || !completed) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
