# Propagate deletes with a separate tombstones table

Deleting a lesson used to remove its row and leave no trace, so sync had nothing to send, and a fresh device pulled the deleted lesson back from the cloud. We record each delete as a tombstone in its own `lesson_tombstones` table. Push sends it to the cloud's existing `lessons_sync.deleted` column, and the tombstone is kept until the cloud confirms. Pull applies remote deletions without triggering another push.

## Considered Options

- **Soft delete (`deleted_at` on `lessons`)**: rejected. Every read of lessons (search, full-text index, memory recall, due reviews, stats, dashboard) would need to filter deleted rows. That is about ten SQL sites, and missing one shows a deleted lesson. A separate table leaves every `lessons` query untouched.
- **One-time cleanup of deletes made before the upgrade**: rejected. Those deletes left no record. The only way to infer them is to treat "in the cloud but not on this device" as deleted, which would wipe lessons a never-synced device simply hasn't pulled yet. We accept the gap instead: such lessons can come back on new devices, and the user deletes them again after upgrading (noted in the CHANGELOG).

## Consequences

- **Reset deletes everywhere.** Reset leaves a tombstone for every lesson. A device-only reset would come back on the next fresh pull, which is the same bug, so the dashboard confirmation says lessons are deleted on all devices.
- **Last write wins.** When a delete on one device and an edit on another conflict, the later timestamp wins: the tombstone's deletion time against the edit's `updatedAt`. This is the same rule pull already applies to edits, so an edit made after a delete brings the lesson back.
- **Tombstones are recorded even when sync is off**, so deletions made before sync is enabled still reach the cloud once it is.
