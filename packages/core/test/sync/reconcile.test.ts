import assert from "node:assert/strict";
import test from "node:test";
import { latest, pullStart, remoteDeleteWins, remoteEditWins } from "../../src/sync/reconcile.js";

const earlier = "2026-12-14T10:00:00.000Z";
const later = "2026-12-14T11:00:00.000Z";
const laterInAnotherOffset = "2026-12-14T13:00:00+02:00";

test("a remote delete wins unless the local lesson was edited after it", () => {
  assert.equal(remoteDeleteWins(undefined, earlier), true);
  assert.equal(remoteDeleteWins(earlier, later), true);
  assert.equal(remoteDeleteWins(later, later), true);
  assert.equal(remoteDeleteWins(later, earlier), false);
});

test("a remote edit wins only over an older local edit or an older local delete", () => {
  assert.equal(remoteEditWins(later, {}), true);
  assert.equal(remoteEditWins(later, { updatedAt: earlier }), true);
  assert.equal(remoteEditWins(earlier, { updatedAt: later }), false);
  assert.equal(remoteEditWins(later, { updatedAt: later }), false);
  assert.equal(remoteEditWins(later, { tombstoneDeletedAt: earlier }), true);
  assert.equal(remoteEditWins(later, { tombstoneDeletedAt: later }), false);
});

test("times compare as instants, whatever the UTC offset", () => {
  assert.equal(latest(laterInAnotherOffset, later), laterInAnotherOffset);
  assert.equal(remoteEditWins(laterInAnotherOffset, { updatedAt: later }), false);
});

test("each pull re-reads a short overlap before the cursor", () => {
  assert.equal(pullStart(undefined), "1970-01-01T00:00:00.000Z");
  assert.equal(pullStart(later), "2026-12-14T10:59:00.000Z");
});
