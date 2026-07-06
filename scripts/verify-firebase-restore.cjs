const admin = require('firebase-admin');
const { Storage } = require('@google-cloud/storage');

const restore = process.argv.includes('--restore');
const backupBucketName = String(process.env.FIREBASE_BACKUP_BUCKET || '').replace(/^gs:\/\//, '');
const restoreBucketName = String(process.env.FIREBASE_RESTORE_TEST_BUCKET || '').replace(/^gs:\/\//, '');
const restoreDatabaseId = String(process.env.FIREBASE_RESTORE_TEST_DATABASE || '');
const productionDatabaseId = String(process.env.FIREBASE_FIRESTORE_DATABASE_ID || '(default)');
const projectId = String(process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || '');

function parseServiceAccount() {
  const base64 = String(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim();
  const json = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!base64 && !json) return null;
  return JSON.parse(base64 ? Buffer.from(base64, 'base64').toString('utf8') : json);
}

const serviceAccount = parseServiceAccount();
admin.initializeApp({
  credential: serviceAccount
    ? admin.credential.cert(serviceAccount)
    : admin.credential.applicationDefault(),
  projectId
});
const storage = new Storage(serviceAccount ? { credentials: serviceAccount, projectId } : { projectId });

async function api(url, accessToken, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `Google API failed (${response.status}).`);
  return data;
}

async function waitForOperation(name, accessToken) {
  const deadline = Date.now() + 30 * 60 * 1000;
  while (Date.now() < deadline) {
    const operation = await api(`https://firestore.googleapis.com/v1/${name}`, accessToken);
    if (operation.done) {
      if (operation.error) throw new Error(operation.error.message || 'Restore failed.');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error('Restore did not finish within 30 minutes.');
}

async function main() {
  if (!backupBucketName || !projectId) {
    throw new Error('FIREBASE_BACKUP_BUCKET and FIREBASE_PROJECT_ID are required.');
  }

  const backupBucket = storage.bucket(backupBucketName);
  const [manifestFiles] = await backupBucket.getFiles({ prefix: 'manifests/' });
  const latest = manifestFiles.sort((a, b) => b.name.localeCompare(a.name))[0];
  if (!latest) throw new Error('No backup manifest was found.');

  const [manifestBuffer] = await latest.download();
  const manifest = JSON.parse(manifestBuffer.toString('utf8'));
  const ageHours = (Date.now() - Date.parse(manifest.createdAt)) / 3_600_000;
  if (!Number.isFinite(ageHours) || ageHours > 30) {
    throw new Error(`Latest backup is stale (${ageHours.toFixed(1)} hours old).`);
  }

  const [firestoreFiles] = await backupBucket.getFiles({ prefix: manifest.firestore.objectPrefix });
  const [storageFiles] = await backupBucket.getFiles({ prefix: `${manifest.storage.prefix}/` });
  if (!firestoreFiles.length) throw new Error('Firestore export objects are missing.');
  if (storageFiles.length !== Number(manifest.storage.objectCount)) {
    throw new Error(`Storage count mismatch: expected ${manifest.storage.objectCount}, found ${storageFiles.length}.`);
  }
  console.log(`Verified ${latest.name}: Firestore export present; ${storageFiles.length} Storage objects present.`);

  if (!restore) return;
  if (!restoreDatabaseId || restoreDatabaseId === '(default)' || restoreDatabaseId === productionDatabaseId) {
    throw new Error('FIREBASE_RESTORE_TEST_DATABASE must name a pre-created, non-production Firestore database.');
  }
  if (!restoreBucketName || restoreBucketName === backupBucketName || restoreBucketName === manifest.storage.sourceBucket) {
    throw new Error('FIREBASE_RESTORE_TEST_BUCKET must be separate from production and backup buckets.');
  }

  const token = (await admin.app().options.credential.getAccessToken()).access_token;
  const operation = await api(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(restoreDatabaseId)}:importDocuments`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ inputUriPrefix: manifest.firestore.outputUriPrefix })
    }
  );
  await waitForOperation(operation.name, token);

  const restorePrefix = `restore-tests/${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const restoreBucket = storage.bucket(restoreBucketName);
  for (let index = 0; index < storageFiles.length; index += 20) {
    await Promise.all(storageFiles.slice(index, index + 20).map((file) => {
      const relativeName = file.name.slice(`${manifest.storage.prefix}/`.length);
      return file.copy(restoreBucket.file(`${restorePrefix}/${relativeName}`));
    }));
  }
  const [restoredFiles] = await restoreBucket.getFiles({ prefix: `${restorePrefix}/` });
  if (restoredFiles.length !== storageFiles.length) throw new Error('Storage restore count verification failed.');
  console.log(`Restore test passed: Firestore imported into "${restoreDatabaseId}" and ${restoredFiles.length} Storage objects copied.`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
