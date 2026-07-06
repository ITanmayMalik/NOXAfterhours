# Firebase backup and restoration

`scheduledFirebaseBackup` runs daily at 03:00 America/Edmonton. It exports the configured Firestore database, copies every production Storage object to a separate backup bucket, writes a completion manifest, and removes backups older than `FIREBASE_BACKUP_RETENTION_DAYS`.

## One-time Google Cloud setup

1. Create a dedicated backup bucket in a different region or dual-region from production. Enable uniform bucket-level access, public-access prevention, and object versioning.
2. Grant the runtime service account `roles/datastore.importExportAdmin`. Grant it object admin access only on the production Storage bucket and backup bucket.
3. Set `FIREBASE_BACKUP_BUCKET`, `FIREBASE_STORAGE_SOURCE_BUCKET`, and `FIREBASE_BACKUP_RETENTION_DAYS`, then deploy the Firebase functions.
4. Create a separate non-production Firestore database and restore-test Storage bucket. Never use `(default)` or the production bucket for restore tests.

## Verification and restoration drill

Run `npm run backup:verify` daily or from CI to verify that the latest completed backup is under 30 hours old and its exported objects match the manifest.

Run `npm run backup:restore-test` quarterly with `FIREBASE_RESTORE_TEST_DATABASE` and `FIREBASE_RESTORE_TEST_BUCKET` set. This imports the Firestore export into the named non-production database, restores Storage objects under a timestamped `restore-tests/` prefix, and verifies object counts.

The restore database must already exist and be empty or disposable. Delete old restore-test data through a controlled Google Cloud retention process after evidence from the drill has been retained.
