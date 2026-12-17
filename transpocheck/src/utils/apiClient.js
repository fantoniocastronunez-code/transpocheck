import { auth } from '../firebase';

/**
 * Envuelve fetch adjuntando automáticamente el Firebase ID Token del usuario activo.
 */
export async function authFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };

  const currentUser = auth?.currentUser;
  if (currentUser && typeof currentUser.getIdToken === 'function') {
    const token = await currentUser.getIdToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  return fetch(url, { ...options, headers });
}
