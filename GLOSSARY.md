# Fixmind

Fixmind records lessons from real coding mistakes, brings them back for review, and recalls them when similar work comes up, on one device or across a user's devices.

## Lessons

**Lesson**:
A short article about one coding mistake: what went wrong, how the underlying mechanism works, the fix, and when the advice does not apply.
_Avoid_: note, entry, record, memory (when meaning a single lesson)

**Lesson source**:
Where a **Lesson** came from: an agent over MCP, a person through the CLI, a session summary, or the built-in starter set. The source decides whether a weak **Lesson** is rejected or kept with a warning.
_Avoid_: origin, tool (tool names the client, not the source)

**Superseded lesson**:
A **Lesson** replaced by a newer one. It stays stored but is hidden from search, review and recall.
_Avoid_: archived, replaced, obsolete

## Sync

**Local change**:
Any user-initiated write to this device's **Lessons**: saving, reviewing, editing, superseding, deleting or resetting. Each **Local change** is sent to the user's other devices; a deletion travels as a **Tombstone**.
_Avoid_: mutation, dirty lesson

**Tombstone**:
The record that a **Lesson** was deleted, kept so the deletion can reach the user's other devices. When a **Tombstone** and an edit to the same **Lesson** conflict, the later one wins.
_Avoid_: soft delete, deleted flag

**Reset**:
Deleting every **Lesson** on all of the user's devices, by leaving a **Tombstone** for each.
_Avoid_: wipe, clear (both suggest this device only)

**Backup restore**:
Replacing all of this device's **Lessons** with a saved copy. It is not a **Local change**: it starts no sync, and **Lessons** it removes may come back from other devices.
_Avoid_: import, rollback
