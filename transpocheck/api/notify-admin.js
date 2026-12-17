import nodemailer from 'nodemailer';
import { verifyStaffRequest, escapeHtml, getBaseUrl } from './_lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: '[ERR-API-405] Método no permitido' });
  }

  const caller = await verifyStaffRequest(req, res);
  if (!caller) return;

  const { type, driverName, amount, detail, jobDetails } = req.body || {};
  const baseUrl = getBaseUrl(req);
  const safeDriverName = escapeHtml(driverName || caller.email || 'Conductor');

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    let subject = '';
    let title = '';
    let mainContent = '';
    let accentColor = '#3b82f6';

    if (type === 'job_accepted') {
      accentColor = '#10b981';
      subject = `🚚 Traslado Aceptado: ${jobDetails?.plate || 'Servicio'} por ${driverName || caller.email}`;
      title = 'Traslado Asignado';
      mainContent = `
        <p style="font-size: 16px; line-height: 1.6; color: #475569; text-align: center;">
          El conductor <strong style="color: #0f172a;">${safeDriverName}</strong> acaba de aceptar un traslado que estaba en la lista de pendientes.
        </p>
        <div style="background-color: #f8fafc; border-left: 4px solid #10b981; padding: 20px; margin: 30px 0; border-radius: 0 8px 8px 0;">
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Cliente:</strong> ${escapeHtml(jobDetails?.client || 'N/A')}</p>
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Vehículo / Tarea:</strong> ${escapeHtml(jobDetails?.vehicle || 'N/A')}</p>
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Patente / VIN:</strong> <span style="color: #0f172a; font-weight: bold; background-color: #e2e8f0; padding: 4px 8px; border-radius: 6px;">${escapeHtml(jobDetails?.plate || 'N/A')}</span></p>
          <p style="margin: 0; color: #334155; font-size: 15px;"><strong>Retiro en:</strong> ${escapeHtml(jobDetails?.origin || 'N/A')}</p>
        </div>
      `;
    } else if (type === 'relay') {
      accentColor = '#8b5cf6';
      const safePrevDriver = escapeHtml(jobDetails?.previousDriverName || jobDetails?.client || 'Conductor previo');
      subject = `🔄 Relevo en Ruta: ${jobDetails?.plate || 'Vehículo'} tomado por ${driverName || caller.email}`;
      title = 'Relevo de Conductor en Ruta';
      mainContent = `
        <p style="font-size: 16px; line-height: 1.6; color: #475569; text-align: center;">
          El conductor <strong style="color: #0f172a;">${safeDriverName}</strong> ha aceptado el relevo de un servicio en curso.
        </p>
        <div style="background-color: #f8fafc; border-left: 4px solid #8b5cf6; padding: 20px; margin: 30px 0; border-radius: 0 8px 8px 0;">
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Entregado por:</strong> ${safePrevDriver}</p>
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Vehículo / Tarea:</strong> ${escapeHtml(jobDetails?.vehicle || 'N/A')}</p>
          <p style="margin: 0 0 10px 0; color: #334155; font-size: 15px;"><strong>Patente / VIN:</strong> <span style="color: #0f172a; font-weight: bold; background-color: #e2e8f0; padding: 4px 8px; border-radius: 6px;">${escapeHtml(jobDetails?.plate || 'N/A')}</span></p>
          <p style="margin: 0; color: #334155; font-size: 15px;"><strong>Estado:</strong> ${escapeHtml(jobDetails?.origin || 'Traspaso en Ruta')}</p>
        </div>
      `;
    } else {
      accentColor = '#f59e0b';
      subject = `🔔 Nueva Rendición: ${driverName || caller.email}`;
      title = 'Solicitud de Aprobación';
      const formattedAmount = Number(amount || 0).toLocaleString('es-CL');
      mainContent = `
        <p style="font-size: 16px; line-height: 1.6; color: #475569; text-align: center;">
          El conductor <strong style="color: #0f172a;">${safeDriverName}</strong> ha subido un comprobante y está solicitando la revisión de su rendición de vuelto.
        </p>
        <div style="background-color: #f8fafc; border-left: 4px solid #f59e0b; padding: 20px; margin: 30px 0; border-radius: 0 8px 8px 0;">
          <p style="margin: 0 0 12px 0; color: #334155; font-size: 16px;">
            <strong>Monto a rendir:</strong> 
            <span style="color: #059669; font-size: 20px; font-weight: 900; background-color: #d1fae5; padding: 4px 10px; border-radius: 8px;">
              $${escapeHtml(formattedAmount)}
            </span>
          </p>
          <p style="margin: 0; color: #334155; font-size: 15px; line-height: 1.5;"><strong>Detalle:</strong> ${escapeHtml(detail || 'No especificado')}</p>
        </div>
        <p style="font-size: 14px; line-height: 1.6; color: #64748b; text-align: center;">
          Por favor, ingresen a la aplicación para revisar la foto del comprobante adjunto y aprobar la transacción.
        </p>
      `;
    }

    const htmlTemplate = `
      <div style="background-color: #0f172a; padding: 40px 20px; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
          <div style="background-color: #1e293b; padding: 30px; text-align: center; border-bottom: 4px solid ${accentColor};">
            <img src="${baseUrl}/logo512.png" alt="LogisticAPP" style="height: 60px; width: auto; margin-bottom: 10px; display: inline-block;" onerror="this.style.display='none'">
            <div style="color: #ffffff; font-size: 26px; font-weight: 800; letter-spacing: 0.5px; font-family: Arial, Helvetica, sans-serif;">
              LogisticAPP
            </div>
          </div>

          <div style="padding: 40px 30px;">
            <h2 style="color: #0f172a; font-size: 22px; font-weight: 900; margin-top: 0; text-align: center; text-transform: uppercase;">${title}</h2>
            ${mainContent}
            <div style="text-align: center; margin-top: 40px;">
              <a href="${baseUrl}" style="background-color: #2563eb; color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 4px 6px rgba(37, 99, 235, 0.2);">Ingresar al Panel ➔</a>
            </div>
          </div>

          <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #e2e8f0;">
            <p style="color: #64748b; font-size: 12px; margin: 0; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Alerta Generada Automáticamente</p>
          </div>
        </div>
      </div>
    `;

    await transporter.sendMail({
      from: `"Bot LogisticAPP" <${process.env.EMAIL_USER}>`,
      to: 'fcastro@logisticats.cl, hcastro@logisticats.cl',
      subject,
      html: htmlTemplate,
    });

    return res.status(200).json({ success: true, message: 'Correo enviado a los admins exitosamente' });
  } catch (error) {
    console.error('[ERR-API-ADMIN-MAIL-01] Error al enviar correo a los admins:', error);
    return res.status(500).json({ error: '[ERR-API-ADMIN-MAIL-01] Error enviando el correo' });
  }
}
