import fs from 'fs';
import { execSync } from 'child_process';

if (!fs.existsSync('./dist/server.cjs')) {
  console.log('Missing dist/server.cjs. Building before startup...');
  execSync('npm run build', { stdio: 'inherit' });
}

await import('./dist/server.cjs');
