import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function ensureAdminInitialized() {
  if (getApps().length > 0) return true;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !rawKey) {
    return false;
  }

  initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: rawKey.replace(/\\n/g, '\n'),
    }),
  });
  return true;
}

export function getAdminAuth() {
  if (!ensureAdminInitialized()) {
    throw new Error('[ERR-API-ADMIN-01] Credenciales de Firebase Admin no configuradas.');
  }
  return getAuth();
}

export function getAdminDb() {
  if (!ensureAdminInitialized()) {
    throw new Error('[ERR-API-ADMIN-01] Credenciales de Firebase Admin no configuradas.');
  }
  return getFirestore();
}

/**
 * Verifica que la petición provenga de un usuario interno autenticado con Firebase Auth
 * (excluye sesiones anónimas y tokens de portal de clientes).
 */
export async function verifyStaffRequest(req, res) {
  const authHeader = req.headers?.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match || !match[1]) {
    res.status(401).json({ error: '[ERR-API-AUTH-01] Token de autorización requerido.' });
    return null;
  }

  try {
    const adminAuth = getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(match[1]);

    const signInProvider = decoded?.firebase?.sign_in_provider;
    if (signInProvider === 'anonymous' || decoded?.isClientPortal) {
      res.status(403).json({ error: '[ERR-API-AUTH-02] Acceso restringido al equipo interno.' });
      return null;
    }

    if (!decoded?.email || typeof decoded.email !== 'string') {
      res.status(403).json({ error: '[ERR-API-AUTH-03] La sesión no incluye correo verificado.' });
      return null;
    }

    return decoded;
  } catch (err) {
    console.error('[ERR-API-AUTH-04] Token inválido o fallo Admin SDK:', err?.message || err);
    if (String(err?.message || '').includes('[ERR-API-ADMIN-01]')) {
      res.status(500).json({ error: '[ERR-API-ADMIN-01] Error de configuración en el servidor.' });
      return null;
    }
    res.status(401).json({ error: '[ERR-API-AUTH-04] Sesión inválida o expirada.' });
    return null;
  }
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHttpUrl(value) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E');
  }
  return '';
}

export function getBaseUrl(req) {
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers.host || 'localhost';
  return `${protocol}://${host}`;
}
