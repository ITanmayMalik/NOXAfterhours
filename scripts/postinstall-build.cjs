const { existsSync } = require('fs');
const { execSync } = require('child_process');

if (!existsSync('dist/server.cjs')) {
  console.log('dist/server.cjs is missing; running production build...');
  execSync('npm run build', { stdio: 'inherit' });
} else {
  console.log('dist/server.cjs already exists; skipping postinstall build.');
}
