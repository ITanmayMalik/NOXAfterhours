const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('server.ts');
const storefront = read(path.join('src', 'components', 'Storefront.tsx'));
const indexHtml = read('index.html');

const staticBlock = server.match(/const STATIC_SEO_PAGES[\s\S]*?\n};/)?.[0] || '';
const titles = [...staticBlock.matchAll(/title:\s*'([^']+)'/g)].map(match => match[1]);
const descriptions = [...staticBlock.matchAll(/description:\s*'([^']+)'/g)].map(match => match[1]);
const duplicateTitles = titles.filter((title, index) => titles.indexOf(title) !== index);
const longTitles = titles.filter(title => title.length > 60);
const shortDescriptions = descriptions.filter(description => description.length < 50);

const checks = [
  ['Static SEO titles are unique', duplicateTitles.length === 0, duplicateTitles.join(', ')],
  ['Static SEO titles fit clean browser tabs', longTitles.length === 0, longTitles.join(', ')],
  ['Static descriptions are substantive', shortDescriptions.length === 0, shortDescriptions.join(', ')],
  [
    'Homepage targets the primary local search intent',
    /NOX AFTERHOURS \| Calgary Streetwear/.test(indexHtml) &&
      /Calgary streetwear and activewear brand/.test(indexHtml),
    'Homepage title or description lost the Calgary streetwear focus.'
  ],
  [
    'Primary storefront tabs are simple',
    [
      'Shop | NOX AFTERHOURS',
      'Collections | NOX AFTERHOURS',
      'Sale | NOX AFTERHOURS',
      'FAQ | NOX AFTERHOURS',
      'Contact | NOX AFTERHOURS'
    ].every(title => storefront.includes(`title="${title}"`)),
    'One or more primary storefront titles changed.'
  ],
  [
    'Gift card balance stays out of search',
    /currentView === 'gift-card-balance'[\s\S]*?robots="noindex, follow"/.test(storefront),
    'Gift card balance must remain noindex.'
  ],
  [
    'Mode routes stay out of search and sitemaps',
    /if \(activeMode\)[\s\S]*?<urlset[^>]*>\s*<\/urlset>/.test(server) &&
      !/const ecommerceSitemapUrls = \[[\s\S]*?\/waitlist[\s\S]*?const fallbackCategorySlugs/.test(server),
    'Temporary mode routes must not be indexed.'
  ],
  [
    'Public pages expose descriptive internal links',
    /aria-label="Explore NOX AFTERHOURS"/.test(storefront) &&
      /Shop Calgary streetwear/.test(storefront) &&
      /Contact NOX Projects/.test(storefront) &&
      /aria-label="NOX AFTERHOURS site links"/.test(server) &&
      /href="\/category\/hoodies"/.test(server),
    'Public pages need crawlable links to commerce, category, support, and brand pages.'
  ]
];

let failed = 0;
for (const [name, passed, detail] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
  if (!passed) {
    failed += 1;
    if (detail) console.log(`  ${detail}`);
  }
}

if (failed) {
  console.error(`\n${failed} SEO check(s) failed.`);
  process.exit(1);
}

console.log('\nAll SEO checks passed.');
