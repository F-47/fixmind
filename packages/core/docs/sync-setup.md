# Sync Setup

Fixmind sync is an optional feature for Pro or Team users who want the same lessons on more than one machine.

If you only use Fixmind locally, you can ignore this page.

## What sync does

- lessons stay on your machine first
- lessons are encrypted before they leave the device
- syncing happens only after you sign in with `fixmind login`
- the same lesson can be pulled to another machine after you sign in there too
- opening `fixmind dashboard` pulls the latest synced lessons in the background

## What you do as a user

1. Make sure your account has sync access.
2. Sign in on the machine you want to sync:

```bash
fixmind login
```

3. Check your status:

```bash
fixmind sync status
```

4. Upload local changes when you want them copied to your other machine:

```bash
fixmind sync push
```

5. Bring remote changes down to the current machine:

```bash
fixmind sync pull
```

Opening `fixmind dashboard` also pulls, so it is the quickest way to refresh the local view. Its Settings page shows the sync status and has a **Sync now** button.

## What to expect

- `sync status` should show that you are signed in.
- `sync push` only works when the account has an active Pro or Team entitlement.
- `sync pull` only works when the account has an active Pro or Team entitlement.
- Hosted sync enforces an active, unexpired entitlement in database policy as well as in the client, so removing the client check does not grant sync access. Subscriptions without an expiry remain valid while active.
- your passphrase stays local, so use the same passphrase on every machine you want to sync. A new sync account needs a passphrase of at least 12 characters; a short phrase of a few words works well. Fixmind cannot recover it for you.

## Change or replace your passphrase

To set a new passphrase at any time, run `fixmind sync change-passphrase` on a device that syncs. It asks you to sign in again, and the old passphrase keeps working until every lesson is uploaded under the new one.

## If you forget your passphrase

- **A device still syncs:** run `fixmind sync change-passphrase` there. You don't need the old passphrase, and nothing is lost.
- **No device syncs:** run `fixmind sync reset` on the device with the most complete set of lessons. It replaces the server's copy with that device's lessons.

After either one, run `fixmind login` on your other devices and enter the new passphrase.

## Canceling

Cancel any time from **Manage or cancel subscription** on your [account page](https://fixmind.dev/account). Sync keeps working until the end of the paid period, and your local lessons are never affected. See [How do I cancel Pro?](faq.md#how-do-i-cancel-pro) for details.

## If sync is not working

- If sign-in fails or your session expired, run `fixmind login` again. It does not ask for the passphrase on a device that still has your saved key.
- If `sync push` says you are not entitled, check that your account has sync access.
- If `sync status` says reauth is needed, sign in again on that machine.
