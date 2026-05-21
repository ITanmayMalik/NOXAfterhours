import fs from 'fs';

if (!fs.existsSync('./dist/server.cjs')) {
  console.error('Missing dist/server.cjs. Run "npm run build" before starting the app.');
  process.exit(1);
}

await import('./dist/server.cjs');
