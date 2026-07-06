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
const waitlist = read(path.join('src', 'components', 'Waitlist.tsx'));
const restocking = read(path.join('src', 'components', 'Restocking.tsx'));
const issueMode = read(path.join('src', 'components', 'IssueMode.tsx'));
const modePolicy = read(path.join('src', 'components', 'ModePolicyPage.tsx'));
const main = read(path.join('src', 'main.tsx'));
const storefront = read(path.join('src', 'components', 'Storefront.tsx'));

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
  'Ecommerce sitemap excludes private and inactive-mode routes',
  /const ecommerceSitemapUrls = \[[\s\S]*?const fallbackCategorySlugs/.test(server) &&
    !/const ecommerceSitemapUrls = \[[\s\S]*?gift-card-balance[\s\S]*?const fallbackCategorySlugs/.test(server) &&
    !/const ecommerceSitemapUrls = \[[\s\S]*?\/waitlist[\s\S]*?const fallbackCategorySlugs/.test(server) &&
    !/const ecommerceSitemapUrls = \[[\s\S]*?\/restock[\s\S]*?const fallbackCategorySlugs/.test(server) &&
    !/const ecommerceSitemapUrls = \[[\s\S]*?\/issue[\s\S]*?const fallbackCategorySlugs/.test(server),
  'The ecommerce sitemap must not publish private pages or inactive mode routes.'
);
assertCheck(
  'Dynamic sitemap deduplicates products and collections',
  /const collectionUrls = new Map/.test(server) &&
    /const productUrls = new Map/.test(server),
  'Dynamic sitemap URLs must be keyed by canonical URL.'
);
assertCheck(
  'Mode pages are always noindex',
  [waitlist, restocking, issueMode, modePolicy].every(file =>
    /robots="noindex, follow"/.test(file)
  ) &&
    /if \(activeMode\)[\s\S]*?<urlset[^>]*>\s*<\/urlset>/.test(server),
  'Waitlist, restock, issue, and their subpages must be noindex and absent from the active-mode sitemap.'
);
assertCheck(
  'OTP codes are cryptographic, hashed, short-lived, and one-time',
  /crypto\.randomInt\(100000,\s*1000000\)/.test(server) &&
    /const OTP_TTL_MS = 5 \* 60 \* 1000/.test(server) &&
    /codeHash: hashOtpCode/.test(server) &&
    /transaction\.delete\(ref\)/.test(server) &&
    !/Math\.random\(\) \* 900000/.test(server),
  'OTP codes must use crypto.randomInt, HMAC-only storage, five-minute expiry, and atomic consumption.'
);
assertCheck(
  'Analytics requires explicit consent',
  /localStorage\.getItem\('nox_cookie_consent'\) === 'accepted'/.test(main) &&
    /if \(!consentGranted\)/.test(main) &&
    /nox-cookie-consent-changed/.test(main) &&
    /nox_cookie_consent', 'rejected'/.test(storefront),
  'PostHog must remain unloaded until acceptance and the banner must provide a reject choice.'
);
assertCheck(
  'Nova Scotia uses the current 14% HST rate',
  /case 'NS': case 'NOVA SCOTIA':\s*return \{ rate: 0\.14, label: 'HST \(14%\)' \}/.test(server),
  'Nova Scotia HST must be 14%.'
);
assertCheck(
  'Scheduled Firebase backup is configured',
  /export const scheduledFirebaseBackup = onSchedule/.test(server) &&
    /:exportDocuments/.test(server) &&
    /copyStorageBackup/.test(server) &&
    /manifests\//.test(server),
  'A scheduled Firestore export, Storage copy, and completion manifest are required.'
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
