import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

function subresourceIntegrity(): Plugin {
  return {
    name: 'nox-subresource-integrity',
    enforce: 'post',
    writeBundle(options) {
      const outputDirectory = options.dir || path.dirname(options.file || 'dist');
      const htmlPath = path.join(outputDirectory, 'index.html');
      const html = readFileSync(htmlPath, 'utf8');
      const securedHtml = html.replace(
        /<(script|link)\b([^>]*?\b(?:src|href)="\/(assets\/[^"]+)"[^>]*)>/g,
        (tag, element, attributes, fileName) => {
          if (/\bintegrity=/.test(attributes)) return tag;
          const contents = readFileSync(path.join(outputDirectory, fileName));
          const integrity = createHash('sha384').update(contents).digest('base64');
          return `<${element}${attributes} integrity="sha384-${integrity}">`;
        }
      );
      writeFileSync(htmlPath, securedHtml);
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), subresourceIntegrity()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        }
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      modulePreload: {
        resolveDependencies(_url, deps) {
          return deps.filter((dep) => !/(analytics-vendor|firebase-app-check-vendor|firebase-auth-vendor|firebase-storage-vendor|charts-vendor)/.test(dep));
        }
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'react-vendor';
            }
            if (id.includes('/firebase/app-check') || id.includes('/@firebase/app-check')) {
              return 'firebase-app-check-vendor';
            }
            if (id.includes('/firebase/auth') || id.includes('/@firebase/auth')) {
              return 'firebase-auth-vendor';
            }
            if (id.includes('/firebase/storage') || id.includes('/@firebase/storage')) {
              return 'firebase-storage-vendor';
            }
            if (id.includes('/firebase/firestore') || id.includes('/@firebase/firestore')) {
              return 'firebase-firestore-vendor';
            }
            if (id.includes('/firebase/')) {
              return 'firebase-core-vendor';
            }
            if (id.includes('/motion/')) {
              return 'motion-vendor';
            }
            if (id.includes('/lucide-react/')) {
              return 'icons-vendor';
            }
            if (id.includes('/@stripe/') || id.includes('/stripe/')) {
              return 'stripe-vendor';
            }
            if (id.includes('/recharts/') || id.includes('/d3-')) {
              return 'charts-vendor';
            }
            if (id.includes('/posthog-js/')) {
              return 'analytics-vendor';
            }
          }
        }
      }
    },
  };
});
