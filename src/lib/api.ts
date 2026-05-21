import firebaseConfig from '../../firebase-applet-config.json';

/**
 * Resolves the correct API path depending on whether the app is running in
 * development, preview, or on a custom domain (to solve static hosting /api redirection limits).
 */
export function getApiUrl(subpath: string): string {
  const hostname = window.location.hostname;
  
  // Local environment or AI Studio previews should use standard relative paths
  const isLocalDev = hostname === 'localhost' || 
                     hostname === '127.0.0.1' || 
                     hostname.includes('ais-dev-') || 
                     hostname.includes('ais-pre-');

  const cleanSubpath = subpath.startsWith('/') ? subpath : `/${subpath}`;

  // Using the relative path in production leverages your firebase.json rewrites,
  // making requests under the same domain and completely eliminating CORS preflight errors.
  return cleanSubpath;
}