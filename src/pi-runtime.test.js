const test = require("node:test");
const assert = require("node:assert/strict");

test("Pi SDK starts an in-memory session without enabling tools", async () => {
  const { createAgentSession, SessionManager } = await import("@earendil-works/pi-coding-agent");
  const { session } = await createAgentSession({
    noTools: true,
    sessionManager: SessionManager.inMemory()
  });

  try {
    assert.deepEqual(session.getActiveToolNames(), []);
  } finally {
    session.dispose();
  }
});
