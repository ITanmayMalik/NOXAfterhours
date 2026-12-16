# NOX Afterhours Firebase connection

Configured on 15 December 2026 using the Firebase plugin and CLI.

- Project: `noxafterhoursdb` (NOXAfterhoursDB)
- Project number: `615709973174`
- Web app: `1:615709973174:web:915950b59ea0443fac6417`
- Firestore database: `(default)`
- Edition: Standard, Firestore Native
- Location: Oregon, `us-west1`, selected as the closest available region to Edmonton
- Browser configuration: `firebase-applet-config.json`
- CLI target: `.firebaserc`

The previous project, `noxprojects`, was reported as pending deletion. Its named database is no longer referenced by this repository's Firebase connection.

## What was configured remotely

We registered NOX Afterhours Web, created the Firestore database, released the existing `firestore.rules` without changing its contents, enabled email/password and Google sign-in, and authorized these sign-in domains:

- `noxafterhoursdb.firebaseapp.com`
- `noxafterhoursdb.web.app`
- `noxafterhours.com`
- `www.noxafterhours.com`
- `admin.noxafterhours.com`
- `localhost`
- `127.0.0.1`

The existing startup routine created five categories and ten FAQs. We created `siteSettings/main` only because it was absent, preserving the current storefront mode. No previous customers, orders, products or Authentication accounts were migrated.

## Local server credentials

The local server uses Google Application Default Credentials, authorized through the user's Google sign-in. The credentials remain in the standard Windows gcloud profile, outside this repository. No service-account key was generated or added to source control.

To authorize another development computer:

```powershell
gcloud auth application-default login --project noxafterhoursdb
```

The server explicitly selects the configured project, database and Storage bucket. A service-account credential from a different project is rejected before startup.

## Before deploying to separate hosting

The website has not been pushed or deployed. Existing live hosting still uses its current build and environment settings.

When deploying later, replace any old `VITE_FIREBASE_*`, `FIREBASE_PROJECT_ID` and `FIREBASE_FIRESTORE_DATABASE_ID` overrides with this project's matching values. Configure server credentials authorized for `noxafterhoursdb`; the local Windows Google credentials do not transfer to a hosting provider. Set `ADMIN_ROOT_EMAILS` for production administration.

The SDK's Storage bucket name is configured, but this task did not provision a Cloud Storage bucket or migrate image objects. Verify Storage setup before using admin image uploads. Stripe, SMTP and other external service settings were not changed.

## Validation

- TypeScript and repository security checks passed.
- Browser reads returned five active categories and ten FAQs from the new database.
- Anonymous reads of private customer documents were denied.
- Firebase Admin successfully read Firestore and Firebase Authentication using the local credentials.
- Desktop and phone previews made no Firestore requests to the old project.

References: [Firebase Admin setup](https://firebase.google.com/docs/admin/setup), [Firestore locations](https://firebase.google.com/docs/firestore/locations), [Authentication domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting).
