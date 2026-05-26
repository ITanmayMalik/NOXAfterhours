const admin = require('firebase-admin');
require('dotenv').config();

function parseServiceAccount() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  const rawBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  const source = rawBase64
    ? Buffer.from(rawBase64.trim().replace(/^['"]|['"]$/g, '').replace(/\s/g, ''), 'base64').toString('utf8')
    : rawJson?.trim().replace(/^['"]|['"]$/g, '');

  if (!source) return null;
  const account = JSON.parse(source);
  if (typeof account.private_key === 'string') {
    account.private_key = account.private_key.replace(/\\n/g, '\n').trim();
  }
  return account;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const serviceAccount = parseServiceAccount();
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || serviceAccount?.project_id;
  const databaseId = process.env.FIREBASE_FIRESTORE_DATABASE_ID || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID;

  if (!admin.apps.length) {
    admin.initializeApp(serviceAccount
      ? { credential: admin.credential.cert(serviceAccount), projectId }
      : { projectId });
  }

  const db = admin.firestore();
  if (databaseId) {
    db.settings({ databaseId, ignoreUndefinedProperties: true });
  }

  const snap = await db.collection('orders').get();
  let scanned = 0;
  let missing = 0;
  let matched = 0;
  let updated = 0;
  const unmatched = [];

  for (const docSnap of snap.docs) {
    scanned += 1;
    const data = docSnap.data();
    if (data.customerId) continue;
    missing += 1;

    const email = String(data.customerEmail || '').toLowerCase().trim();
    if (!email) {
      unmatched.push({ orderId: docSnap.id, reason: 'missing customerEmail' });
      continue;
    }

    let user;
    try {
      user = await admin.auth().getUserByEmail(email);
    } catch {
      unmatched.push({ orderId: docSnap.id, email, reason: 'auth user not found' });
      continue;
    }

    matched += 1;
    console.log(`${apply ? 'UPDATE' : 'DRY-RUN'} ${docSnap.id} -> ${user.uid} (${email})`);
    if (apply) {
      await docSnap.ref.update({
        customerId: user.uid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      updated += 1;
    }
  }

  console.log(JSON.stringify({ scanned, missingCustomerId: missing, matched, updated, unmatched }, null, 2));

  if (!apply) {
    console.log('\nDry run only. Re-run with --apply to write customerId values.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
