import fs from 'fs';
import { execSync } from 'child_process';

if (!fs.existsSync('./dist/server.cjs')) {
  console.log('Missing dist/server.cjs. Building before startup...');
  execSync('npm run build', { stdio: 'inherit' });
}

// No top-level await: Hostinger loads this file with require(), which rejects it.
import('./dist/server.cjs').catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
