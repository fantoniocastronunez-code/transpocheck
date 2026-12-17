import { getMessaging } from 'firebase-admin/messaging';
import { getAdminAuth, verifyStaffRequest } from './_lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: '[ERR-API-PUSH-405] Método no permitido' });
  }

  const caller = await verifyStaffRequest(req, res);
  if (!caller) return;

  const { tokens, title, body, data = {} } = req.body || {};

  if (!tokens || !Array.isArray(tokens) || tokens.length === 0) {
    return res.status(400).json({ error: '[ERR-API-PUSH-VAL-01] No se enviaron tokens válidos de destino' });
  }

  const cleanTokens = tokens
    .filter((t) => typeof t === 'string' && t.trim().length > 10)
    .slice(0, 500);

  if (cleanTokens.length === 0) {
    return res.status(400).json({ error: '[ERR-API-PUSH-VAL-02] Tokens inválidos' });
  }

  try {
    // Asegura inicialización de Firebase Admin
    getAdminAuth();

    const safeData = {};
    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data)) {
        safeData[String(k)] = String(v ?? '');
      }
    }

    const message = {
      notification: {
        title: String(title || 'LogisticAPP'),
        body: String(body || ''),
      },
      data: {
        click_action: 'FLUTTER_NOTIFICATION_CLICK',
        ...safeData,
      },
      tokens: cleanTokens,
    };

    const response = await getMessaging().sendEachForMulticast(message);
    console.log(`Push enviadas: ${response.successCount} exitosas, ${response.failureCount} fallidas.`);

    return res.status(200).json({
      success: true,
      sent: response.successCount,
      failed: response.failureCount,
    });
  } catch (error) {
    console.error('[ERR-API-PUSH-01] Error enviando notificaciones Push:', error);
    return res.status(500).json({ error: '[ERR-API-PUSH-01] Fallo interno al enviar las notificaciones Push' });
  }
}
