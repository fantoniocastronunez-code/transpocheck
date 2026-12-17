import nodemailer from 'nodemailer';
import { verifyStaffRequest, escapeHtml, sanitizeHttpUrl, getBaseUrl } from './_lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method Not Allowed');

  const caller = await verifyStaffRequest(req, res);
  if (!caller) return;

  const { email, clientName, type, jobDetails = {} } = req.body || {};

  if (!email) {
    return res.status(400).json({ error: '[ERR-API-CLIENT-VAL-01] No se proporcionó correo del cliente.' });
  }

  const baseUrl = getBaseUrl(req);
  const jobIdParam = jobDetails.id && jobDetails.id !== 'N/A'
    ? `&track=${encodeURIComponent(String(jobDetails.id))}`
    : '';
  const trackingLink = `${baseUrl}/?client=${encodeURIComponent(String(clientName || ''))}${jobIdParam}`;

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

  let title;
  let subject;
  let message;
  let accentColor;
  let buttonText = 'Rastrear Estado en Vivo';

  const rawDriver = jobDetails.driverName || 'asignado';
  const rawVehicle = jobDetails.vehicle || 'Vehículo';
  const rawPlate = jobDetails.plate || 'S/N';
  const safeClientName = escapeHtml(clientName || 'Cliente');
  const safeDriverName = escapeHtml(rawDriver);
  const safeVehicleDesc = escapeHtml(rawVehicle);
  const safePlate = escapeHtml(rawPlate);

  if (type === 'creado') {
    accentColor = '#3b82f6';
    subject = `Nuevo Requerimiento de Traslado: ${rawVehicle} ${rawPlate}`;
    title = 'Traslado Creado';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Se ha registrado exitosamente un nuevo requerimiento de traslado para su vehículo. A continuación, puede revisar los detalles iniciales de la solicitud.`;
  } else if (type === 'asignado') {
    accentColor = '#8b5cf6';
    subject = `Conductor Asignado: ${rawDriver} para ${rawVehicle} ${rawPlate}`;
    title = 'Conductor Asignado';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>El conductor <strong>${safeDriverName}</strong> ha aceptado la solicitud y ha sido asignado oficialmente a su servicio. Pronto se dirigirá al punto de retiro.`;
  } else if (type === 'llegada_origen') {
    accentColor = '#f59e0b';
    subject = `El conductor ${rawDriver} ha llegado al origen - ${rawPlate}`;
    title = 'Vehículo en Origen';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Te informamos que el conductor <strong>${safeDriverName}</strong> ha llegado a las instalaciones acordadas y se encuentra a la espera para el retiro del vehículo.`;
  } else if (type === 'en_ruta') {
    accentColor = '#0ea5e9';
    subject = `Vehículo en Ruta con conductor ${rawDriver} - ${rawPlate}`;
    title = 'Vehículo en Ruta';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>El conductor <strong>${safeDriverName}</strong> tiene el vehículo en su poder y actualmente se encuentra en ruta hacia su ${jobDetails.tripType === 'revision' ? 'Planta de Revisión Técnica (PRT)' : 'destino'}.`;
  } else if (type === 'llegada_prt') {
    accentColor = '#6366f1';
    subject = `Llegada a Planta PRT: ${rawPlate}`;
    title = 'Llegada a PRT';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Te informamos que el conductor <strong>${safeDriverName}</strong> ya se encuentra en las instalaciones de la Planta de Revisión Técnica y está a la espera de ser atendido.`;
  } else if (type === 'rt_aprobada') {
    accentColor = '#22c55e';
    subject = `Revisión Técnica Aprobada ✅ - ${rawPlate}`;
    title = 'Revisión Aprobada';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>¡Excelentes noticias! El conductor <strong>${safeDriverName}</strong> nos informa que el vehículo ha <strong>APROBADO</strong> su revisión técnica exitosamente.`;
  } else if (type === 'rt_rechazada') {
    accentColor = '#ef4444';
    subject = `Revisión Técnica Rechazada ❌ - ${rawPlate}`;
    title = 'Revisión Rechazada';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>El conductor <strong>${safeDriverName}</strong> nos informa que el vehículo ha sido <strong>RECHAZADO</strong> en su revisión técnica. Puedes ver el motivo específico ingresando al panel de rastreo.`;
  } else if (type === 'en_ruta_destino') {
    accentColor = '#0ea5e9';
    subject = `Vehículo en ruta hacia destino final - ${rawPlate}`;
    title = 'Camino a Destino';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Luego de salir de la PRT, el conductor <strong>${safeDriverName}</strong> se encuentra en camino hacia su destino final (o lugar de retorno).`;
  } else if (type === 'llegada_destino') {
    accentColor = '#14b8a6';
    subject = `El conductor ${rawDriver} ha llegado al destino - ${rawPlate}`;
    title = 'Llegada a Destino';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Te informamos que el conductor <strong>${safeDriverName}</strong> ya llegó al punto de destino y se encuentra a la espera para realizar la entrega oficial del vehículo.`;
  } else if (type === 'finalizado') {
    accentColor = '#10b981';
    subject = `Traslado Finalizado con Éxito - Acta de Recepción ${rawPlate}`;
    title = 'Traslado Finalizado';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>El conductor <strong>${safeDriverName}</strong> ha concluido el traslado con éxito. En la parte inferior de este correo, puedes descargar el <strong>Acta de Recepción (PDF)</strong> oficial.`;
    buttonText = 'Ver Detalles y Descargar PDF';
  } else if (type === 'revision_tecnica') {
    accentColor = '#3b82f6';
    subject = `Tus documentos de RT están listos - ${rawPlate}`;
    title = 'Documentos de RT Listos';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Tus documentos de RT están listos. A continuación puedes descargar y revisar el documento escaneado por el conductor.`;
  } else {
    accentColor = '#64748b';
    subject = `Actualización de traslado: ${rawVehicle} ${rawPlate}`;
    title = 'Actualización de Servicio';
    message = `Hola <strong>${safeClientName}</strong>.<br><br>Se ha registrado una actualización en el servicio realizado por el conductor <strong>${safeDriverName}</strong>. A continuación, los detalles del vehículo:`;
  }

  let docButtonHtml = '';
  if ((type === 'finalizado' || type === 'revision_tecnica') && jobDetails?.checklist) {
    const chk = jobDetails.checklist;
    const targetUrl = sanitizeHttpUrl(chk.scandocPdf || chk.scandocPdfInbox || chk.scannerLink);
    if (targetUrl) {
      docButtonHtml = `
        <div style="margin-top: 15px;">
          <a href="${targetUrl}" target="_blank" style="background-color: #1e293b; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.2);">📄 Ver Documentación Escaneada</a>
        </div>
      `;
    }
  }

  const logoUrl = `${baseUrl}/logo512.png`;

  const htmlTemplate = `
    <div style="background-color: #0f172a; padding: 40px 20px; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #333;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
        <div style="background-color: #1e293b; padding: 30px; text-align: center; border-bottom: 4px solid ${accentColor};">
          <img src="${logoUrl}" alt="LogisticAPP" style="height: 60px; width: auto; margin-bottom: 15px;" onerror="this.style.display='none'">
          <div style="color: #ffffff; font-size: 26px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
            LogisticAPP
          </div>
        </div>

        <div style="padding: 40px 30px;">
          <h2 style="color: ${accentColor}; font-size: 22px; font-weight: 900; margin-top: 0; text-align: center; text-transform: uppercase;">${title}</h2>
          <div style="font-size: 16px; line-height: 1.6; color: #475569; text-align: center; margin-bottom: 30px;">
            ${message}
          </div>

          <div style="background-color: #f8fafc; border-left: 4px solid ${accentColor}; padding: 20px; margin: 30px 0; border-radius: 0 8px 8px 0;">
            <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Vehículo / Tarea:</strong> ${safeVehicleDesc}</p>
            <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Patente / VIN:</strong> <span style="color: #0f172a; font-weight: bold; background-color: #e2e8f0; padding: 4px 8px; border-radius: 6px;">${safePlate}</span></p>
            <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Origen:</strong> ${escapeHtml(jobDetails.origin || 'N/A')}</p>
            ${jobDetails.destination ? `<p style="margin: 0; color: #334155; font-size: 15px;"><strong>Destino:</strong> ${escapeHtml(jobDetails.destination)}</p>` : ''}
          </div>

          <div style="text-align: center; margin-top: 40px;">
            <a href="${trackingLink}" style="background-color: #2563eb; color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 4px 6px rgba(37, 99, 235, 0.2);">➔ ${buttonText}</a>
            ${docButtonHtml}
          </div>
        </div>

        <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #e2e8f0;">
          <img src="${logoUrl}" alt="logisticAPP" style="height: 60px; width: 60px; display: block; margin: 0 auto 10px auto; opacity: 0.8;" onerror="this.style.display='none'" />
          <p style="color: #64748b; font-size: 12px; margin: 0; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Alerta Generada Automáticamente</p>
          <p style="color: #94a3b8; font-size: 11px; margin-top: 5px;">logisticAPP</p>
        </div>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"Logística TS" <${process.env.EMAIL_USER}>`,
      to: email,
      subject,
      html: htmlTemplate,
    });
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('[ERR-API-CLIENT-MAIL-01] Error enviando correo a cliente:', error);
    res.status(500).json({ error: '[ERR-API-CLIENT-MAIL-01] Fallo al enviar correo' });
  }
}
