import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readConfig, setCaptureMode } from "../src/config.js";
import { buildMcpInstructions } from "../src/mcp-instructions.js";

test("config defaults to strict capture mode", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-config-"));
  const filePath = path.join(home, "config.json");
  try {
    const config = readConfig(filePath);
    assert.equal(config.captureMode, "strict");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("config writes and reads balanced capture mode", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-config-balanced-"));
  const filePath = path.join(home, "config.json");
  try {
    setCaptureMode("balanced", filePath);
    assert.equal(readConfig(filePath).captureMode, "balanced");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("changing the capture mode keeps other keys and refuses to overwrite a broken file", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fixmind-config-update-"));
  const filePath = path.join(home, "config.json");
  try {
    fs.writeFileSync(filePath, JSON.stringify({ captureMode: "strict", custom: 1 }));
    setCaptureMode("balanced", filePath);
    assert.deepEqual(JSON.parse(fs.readFileSync(filePath, "utf8")), {
      captureMode: "balanced",
      custom: 1,
    });

    fs.writeFileSync(filePath, "{broken");
    assert.throws(() => setCaptureMode("strict", filePath), /isn't valid JSON/);
    assert.equal(fs.readFileSync(filePath, "utf8"), "{broken");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("MCP instructions include the selected capture mode", () => {
  const strict = buildMcpInstructions("strict");
  const balanced = buildMcpInstructions("balanced");
  assert.match(strict, /Capture mode: strict/);
  assert.match(balanced, /Capture mode: balanced/);
  assert.notEqual(strict, balanced);
});

test("MCP instructions require architectural context for boundary failures", () => {
  const instructions = buildMcpInstructions("strict");
  assert.match(instructions, /ARCHITECTURAL BOUNDARY/);
  assert.match(instructions, /Expo app runs in a Metro device bundle/);
  assert.match(instructions, /typed API\s+client/);
});
