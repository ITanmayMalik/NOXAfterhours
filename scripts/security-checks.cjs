const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];

function assertCheck(name, passed, detail) {
  checks.push({ name, passed, detail });
}

const firestoreRules = read('firestore.rules');
const storageRules = read('storage.rules');
const htaccess = read(path.join('public', '.htaccess'));
const server = read('server.ts');

assertCheck(
  'Firestore has default deny catch-all',
  /match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/.test(firestoreRules),
  'Missing default deny catch-all in firestore.rules.'
);
assertCheck(
  'No allow read/write true in Firestore',
  !/allow\s+(read,\s*write|write|read):\s*if\s+true/.test(firestoreRules),
  'Found an unconditional Firestore allow rule.'
);
assertCheck(
  'Orders use UID ownership',
  /resource\.data\.customerId\s*==\s*request\.auth\.uid/.test(firestoreRules),
  'Order reads must use customerId == request.auth.uid.'
);
assertCheck(
  'Orders are server-created only',
  /match \/orders\/\{orderId\}[\s\S]*allow create:\s*if false;/.test(firestoreRules),
  'Orders should not be client-created.'
);
assertCheck(
  'Product writes validate non-negative price',
  /validNonNegativeNumber\('price'\)/.test(firestoreRules),
  'Product price validation is missing.'
);
assertCheck(
  'Storage writes require admin claim and safe image',
  /allow write:\s*if isAdmin\(\) && isSafeImage\(\);/.test(storageRules),
  'Storage image write validation is missing.'
);
assertCheck(
  'Server enforces production App Check',
  /process\.env\.NODE_ENV === 'production'/.test(server) &&
    /verifyToken\(token\)/.test(server),
  'Production App Check enforcement is missing.'
);
assertCheck(
  'Hostinger CSP allows admin API origins',
  /connect-src[^"]*https:\/\/noxafterhours\.com[^"]*https:\/\/admin\.noxafterhours\.com/.test(htaccess),
  'Hostinger CSP must include production API/admin origins.'
);
assertCheck(
  'CSP avoids broad HTTPS and host wildcards',
  !/(?:img|media)-src[^;]*\shttps:(?:\s|;)/.test(htaccess) &&
    !/(?:img|media)-src[^;]*https:\/\/\*/.test(htaccess),
  'CSP image/media sources must enumerate trusted hosts.'
);
assertCheck(
  'CSP defines explicit child, manifest, and worker policies',
  /child-src/.test(htaccess) && /manifest-src/.test(htaccess) && /worker-src/.test(htaccess),
  'CSP fallback-sensitive directives are missing.'
);
assertCheck(
  'Static hosting applies transport and MIME protections',
  /Strict-Transport-Security/.test(htaccess) && /X-Content-Type-Options/.test(htaccess),
  'Static assets must receive HSTS and nosniff headers.'
);
assertCheck(
  'HTML and text responses are not cached',
  /FilesMatch[^>]*html\?[^>]*txt[^>]*xml[^>]*md[^>]*>[\s\S]*?Cache-Control "no-store"/.test(htaccess),
  'Reflectable documents must use Cache-Control: no-store.'
);
const failed = checks.filter((check) => !check.passed);
for (const check of checks) {
  console.log(`${check.passed ? 'PASS' : 'FAIL'} ${check.name}`);
  if (!check.passed) console.log(`  ${check.detail}`);
}

if (failed.length) {
  console.error(`\n${failed.length} security check(s) failed.`);
  process.exit(1);
}

console.log('\nAll security checks passed.');
