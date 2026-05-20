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

  if (!isLocalDev) {
    // Production Cloud Function endpoint
    const projectId = firebaseConfig.projectId || 'noxprojects';
    return `https://us-central1-${projectId}.cloudfunctions.net/api${cleanSubpath}`;
  }

  return cleanSubpath;
}
