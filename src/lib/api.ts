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
  // Routes frontend requests safely from both noxafterhours.com and admin.noxafterhours.com
  // directly over to your Node.js backend.
  return `https://noxafterhours.com/api${cleanSubpath}`;
}