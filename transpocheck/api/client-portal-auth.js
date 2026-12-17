import { getAdminAuth, getAdminDb } from './_lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: '[ERR-PORTAL-405] Método no permitido.' });
  }

  const { email, pin, clientName } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const cleanPin = String(pin ?? '').trim();
  const requestedClient = String(clientName || '').trim();

  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return res.status(400).json({ error: '[ERR-PORTAL-VAL-01] Ingresa un correo electrónico válido.' });
  }

  if (!cleanPin || cleanPin.length < 4 || cleanPin.length > 12) {
    return res.status(400).json({ error: '[ERR-PORTAL-VAL-02] Ingresa tu PIN de acceso (mínimo 4 caracteres).' });
  }

  try {
    const db = getAdminDb();
    const adminAuth = getAdminAuth();

    let docsToScan = [];
    if (requestedClient) {
      const snap = await db.collection('clients').where('name', '==', requestedClient).get();
      docsToScan = snap.docs;
    } else {
      const snap = await db.collection('clients').get();
      docsToScan = snap.docs;
    }

    let matchedCompany = null;
    let matchedIndex = -1;

    for (const docSnap of docsToScan) {
      const data = docSnap.data() || {};
      const emails = data.email
        ? String(data.email).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
        : [];
      const idx = emails.indexOf(normalizedEmail);
      if (idx !== -1) {
        matchedCompany = { id: docSnap.id, ...data };
        matchedIndex = idx;
        break;
      }
    }

    if (!matchedCompany) {
      return res.status(401).json({
        error: '[ERR-PORTAL-AUTH-01] Correo no autorizado o PIN incorrecto para este portal.'
      });
    }

    const pins = matchedCompany.contactPin
      ? String(matchedCompany.contactPin).split(',').map((p) => p.trim())
      : [];
    const expectedPin = pins[matchedIndex] || '0000';

    if (cleanPin !== expectedPin) {
      return res.status(401).json({
        error: '[ERR-PORTAL-AUTH-01] Correo no autorizado o PIN incorrecto para este portal.'
      });
    }

    const names = matchedCompany.contactName
      ? String(matchedCompany.contactName).split(',').map((n) => n.trim())
      : [];
    const contactName = names[matchedIndex] || names[0] || '';

    const safeSlug = Buffer.from(`${matchedCompany.id}:${normalizedEmail}`)
      .toString('base64url')
      .slice(0, 64);
    const uid = `client_portal_${safeSlug}`;

    const customToken = await adminAuth.createCustomToken(uid, {
      isClientPortal: true,
      clientName: matchedCompany.name,
      portalEmail: normalizedEmail,
    });

    return res.status(200).json({
      success: true,
      customToken,
      clientName: matchedCompany.name,
      contactName,
      logo: matchedCompany.logo || null,
    });
  } catch (err) {
    console.error('[ERR-PORTAL-AUTH-02] Error autenticando cliente:', err);
    return res.status(500).json({ error: '[ERR-PORTAL-AUTH-02] Error interno validando acceso al portal.' });
  }
}
