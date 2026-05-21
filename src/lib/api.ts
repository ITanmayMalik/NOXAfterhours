import firebaseConfig from '../../firebase-applet-config.json';

/**
 * Resolves the correct API path depending on whether the app is running in
 * development, preview, or live on Hostinger.
 */
export function getApiUrl(subpath: string): string {
  const hostname = window.location.hostname;
  
  // Detect local environment configurations
  const isLocalDev = hostname === 'localhost' || 
                     hostname === '127.0.0.1' || 
                     hostname.includes('ais-dev-') || 
                     hostname.includes('ais-pre-');

  const cleanSubpath = subpath.startsWith('/') ? subpath : `/${subpath}`;

  if (isLocalDev) {
    return cleanSubpath;
  }

  // PRODUCTION (Hostinger Integration Setup):
  // Uses a relative path so both noxafterhours.com and subdomains automatically 
  // utilize the main server origin and bypass CORS roadblocks completely.
  if (hostname.includes('admin.')) {
    return `https://noxafterhours.com/api${cleanSubpath}`;
  }

  return `/api${cleanSubpath}`;
}