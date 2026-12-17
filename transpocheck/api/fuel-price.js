import { verifyStaffRequest } from './_lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: '[ERR-AI-FUEL-405] Método no permitido.' });
  }

  const caller = await verifyStaffRequest(req, res);
  if (!caller) return;

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: '[ERR-AI-FUEL-CFG] GEMINI_API_KEY no configurada en el servidor.' });
  }

  try {
    const prompt =
      'Busca en internet el precio promedio actual del litro de petróleo Diésel en Chile para este mes. ' +
      'Responde ÚNICAMENTE con el número entero exacto, sin puntos, sin comas y sin texto adicional. Por ejemplo: 1280';

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsedPrice = parseInt(String(rawText).replace(/[^0-9]/g, ''), 10);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 500 || parsedPrice >= 2500) {
      return res.status(422).json({ error: '[ERR-AI-FUEL-02] La IA respondió con un formato no procesable.' });
    }

    return res.status(200).json({ success: true, fuelPrice: parsedPrice });
  } catch (err) {
    console.error('[ERR-AI-FUEL-01] Error consultando Gemini:', err);
    return res.status(500).json({ error: '[ERR-AI-FUEL-01] Error al consultar el precio del combustible.' });
  }
}
