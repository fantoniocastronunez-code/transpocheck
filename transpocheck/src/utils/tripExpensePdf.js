/**
 * Generador de PDF y resumen formateado para WhatsApp de Rendiciones de Viaje.
 * Reutiliza totales/categorías de tripExpenseExport.js y normalización de helpers.js.
 */
import { formatMoney, normalizeClipboardText } from './helpers';
import {
  TRIP_EXPENSE_CATEGORIES,
  TRIP_REPORT_STATUS_META,
  calculateTripReportTotals
} from './tripExpenseExport';

const cleanPdfStr = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/→/g, '->')
    .replace(/➔/g, '->')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
};

const formatShortDate = (value) => {
  if (!value) return '-';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString('es-CL');
};

const sanitizeFilePart = (text) =>
  String(text || 'Rendicion')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Rendicion';

export const getTripReportPdfFileName = (report) => {
  const titlePart = sanitizeFilePart(report?.tripTitle || 'Rendicion_Viaje');
  const platePart = report?.plate ? `_${sanitizeFilePart(report.plate)}` : '';
  const datePart = report?.startDate ? `_${sanitizeFilePart(report.startDate)}` : '';
  return `Rendicion_${titlePart}${platePart}${datePart}.pdf`;
};

const getCategoryLabel = (catId) =>
  TRIP_EXPENSE_CATEGORIES.find(c => c.id === catId)?.label || 'Gastos Extra';

const getStatusLabel = (status) =>
  TRIP_REPORT_STATUS_META[status]?.label || 'Borrador';

/**
 * Genera texto limpio y formateado para pegar en WhatsApp (compatible con iOS/Android).
 */
export const generateTripReportWhatsAppText = (report) => {
  const items = Array.isArray(report?.items) ? report.items : [];
  const totals = calculateTripReportTotals(items, report?.advanceAmount);
  const route = [report?.origin, report?.destination].filter(Boolean).join(' → ');
  const dateRange = report?.startDate
    ? (report?.endDate && report.endDate !== report.startDate
      ? `${formatShortDate(report.startDate)} al ${formatShortDate(report.endDate)}`
      : formatShortDate(report.startDate))
    : '-';

  const lines = [
    `📋 *RENDICIÓN DE VIAJE*`,
    `*${report?.tripTitle || 'Rendición de Viaje'}*`,
    `Estado: ${getStatusLabel(report?.status)}`,
    `Conductor: ${report?.driverName || report?.driverEmail || '-'}`
  ];

  if (report?.client) lines.push(`Cliente: ${report.client}`);
  if (report?.plate || report?.vehicleInfo) {
    lines.push(`Vehículo: ${[report.plate, report.vehicleInfo].filter(Boolean).join(' · ')}`);
  }
  if (route) lines.push(`Ruta: ${route}`);
  lines.push(`Fecha: ${dateRange}`);

  lines.push('', '📊 *Resumen por Categoría:*');
  TRIP_EXPENSE_CATEGORIES.forEach(cat => {
    const catAmt = totals.byCategory[cat.id] || 0;
    const catCount = totals.countsByCategory[cat.id] || 0;
    if (catCount > 0 || catAmt > 0) {
      lines.push(`• ${cat.label} (${catCount}): ${formatMoney(catAmt)}`);
    }
  });

  if (items.length > 0) {
    lines.push('', `🧾 *Detalle de Gastos (${items.length}):*`);
    items.forEach((it, idx) => {
      const meta = [
        formatShortDate(it.date),
        it.receiptNumber ? `Bol. #${it.receiptNumber}` : '',
        it.location || ''
      ].filter(Boolean).join(' · ');
      lines.push(`${idx + 1}. [${getCategoryLabel(it.category)}] ${it.description || 'Gasto'} — ${formatMoney(it.amount)}${meta ? ` (${meta})` : ''}`);
    });
  }

  lines.push('', `💰 *TOTAL RENDIDO: ${formatMoney(totals.totalAmount)}*`);
  if (totals.advanceAmount > 0) {
    lines.push(`💵 Monto entregado: ${formatMoney(totals.advanceAmount)}`);
    const saldoLabel = totals.balanceDifference >= 0 ? 'Saldo a rendir' : 'A reembolsar';
    lines.push(`📌 ${saldoLabel}: ${formatMoney(Math.abs(totals.balanceDifference))}`);
  }
  lines.push(`📷 Comprobantes con foto: ${totals.itemsWithPhoto}/${totals.itemCount}`);

  if (report?.notes) lines.push('', `📝 Obs.: ${report.notes}`);
  if (report?.adminNote) lines.push(`⚠️ Obs. Admin: ${report.adminNote}`);

  return normalizeClipboardText(lines.join('\n'));
};

const loadLogoDataUrl = (src) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve({ data: canvas.toDataURL('image/png'), w: img.width, h: img.height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 1500);
  });

const fetchImageAsJpeg = async (url) => {
  if (!url || typeof url !== 'string') return null;
  let dataUrl = url;
  if (!url.startsWith('data:image')) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(url, { mode: 'cors', signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  if (!dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ data: canvas.toDataURL('image/jpeg', 0.75), w: canvas.width, h: canvas.height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
};

/**
 * Construye un documento jsPDF profesional para la Rendición de Viaje.
 */
export const buildTripReportPDFDoc = async (report) => {
  const jsPDFModule = await import('jspdf');
  const JsPDFClass = jsPDFModule.default?.jsPDF || jsPDFModule.default || jsPDFModule.jsPDF;
  const docPDF = new JsPDFClass();

  const items = Array.isArray(report?.items) ? report.items : [];
  const totals = calculateTripReportTotals(items, report?.advanceAmount);

  const [logoApp, logoLogistica] = await Promise.all([
    loadLogoDataUrl('/logo.png'),
    loadLogoDataUrl('/LogoLogistica.png')
  ]);

  const primaryColor = [30, 41, 59];
  const secondaryColor = [100, 116, 139];
  const accentColor = [16, 185, 129];
  const lightBg = [248, 250, 252];
  const borderColor = [226, 232, 240];

  const drawBanner = (subtitle) => {
    docPDF.setFillColor(...primaryColor);
    docPDF.rect(0, 0, 210, 38, 'F');

    if (logoLogistica) {
      const ratio = logoLogistica.h / logoLogistica.w;
      let imgW = 32;
      let imgH = imgW * ratio;
      if (imgH > 22) { imgH = 22; imgW = imgH / ratio; }
      docPDF.addImage(logoLogistica.data, 'PNG', 24 - (imgW / 2), 16 - (imgH / 2), imgW, imgH);
      docPDF.setFontSize(8.5);
      docPDF.setFont('times', 'bolditalic');
      docPDF.setTextColor(255, 255, 255);
      docPDF.text('Logistica TS SpA', 24, 32, null, null, 'center');
    }

    if (logoApp) {
      const ratio = logoApp.h / logoApp.w;
      let imgW = 18;
      let imgH = imgW * ratio;
      if (imgH > 22) { imgH = 22; imgW = imgH / ratio; }
      docPDF.addImage(logoApp.data, 'PNG', 186 - (imgW / 2), 16 - (imgH / 2), imgW, imgH);
      docPDF.setFontSize(8.5);
      docPDF.setFont('helvetica', 'bold');
      docPDF.setTextColor(255, 255, 255);
      docPDF.text('LogisticAPP', 186, 32, null, null, 'center');
    }

    docPDF.setTextColor(255, 255, 255);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setFontSize(16);
    docPDF.text('RENDICION DE VIAJE', 105, 16, null, null, 'center');
    docPDF.setFont('helvetica', 'normal');
    docPDF.setFontSize(9);
    docPDF.setTextColor(203, 213, 225);
    docPDF.text(cleanPdfStr(subtitle), 105, 24, null, null, 'center');
    docPDF.setFontSize(8);
    docPDF.text(`Estado: ${cleanPdfStr(getStatusLabel(report?.status).toUpperCase())}`, 105, 31, null, null, 'center');
  };

  drawBanner(report?.tripTitle || 'Rendicion de Viaje');
  let y = 46;

  // Bloque datos del viaje
  docPDF.setFillColor(...lightBg);
  docPDF.setDrawColor(...borderColor);
  docPDF.roundedRect(14, y, 182, 34, 2, 2, 'FD');

  const routeStr = [report?.origin, report?.destination].filter(Boolean).join(' -> ') || '-';
  const dateStr = report?.startDate
    ? (report?.endDate && report.endDate !== report.startDate
      ? `${formatShortDate(report.startDate)} al ${formatShortDate(report.endDate)}`
      : formatShortDate(report.startDate))
    : '-';

  const metaPairs = [
    ['Conductor:', report?.driverName || report?.driverEmail || '-'],
    ['Cliente:', report?.client || '-'],
    ['Patente / Vehiculo:', [report?.plate, report?.vehicleInfo].filter(Boolean).join(' - ') || '-'],
    ['Ruta:', routeStr],
    ['Fechas:', dateStr],
    ['Comprobantes:', `${totals.itemCount} items (${totals.itemsWithPhoto} con foto)`]
  ];

  docPDF.setFontSize(8.5);
  metaPairs.forEach(([label, val], idx) => {
    const colX = idx % 2 === 0 ? 18 : 108;
    const rowY = y + 8 + Math.floor(idx / 2) * 9;
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(...secondaryColor);
    docPDF.text(cleanPdfStr(label), colX, rowY);
    docPDF.setFont('helvetica', 'normal');
    docPDF.setTextColor(...primaryColor);
    docPDF.text(cleanPdfStr(val).slice(0, 40), colX + 34, rowY);
  });

  y += 40;

  // Tarjetas de resumen financiero
  const hasAdvance = totals.advanceAmount > 0;
  const cardWidth = hasAdvance ? 58 : 182;
  const summaryCards = [
    { label: 'TOTAL GASTOS', value: formatMoney(totals.totalAmount), color: accentColor }
  ];
  if (hasAdvance) {
    summaryCards.push({ label: 'MONTO ENTREGADO', value: formatMoney(totals.advanceAmount), color: [59, 130, 246] });
    summaryCards.push({
      label: totals.balanceDifference >= 0 ? 'SALDO A RENDIR' : 'A REEMBOLSAR',
      value: formatMoney(Math.abs(totals.balanceDifference)),
      color: totals.balanceDifference >= 0 ? [16, 185, 129] : [245, 158, 11]
    });
  }

  summaryCards.forEach((card, idx) => {
    const x = 14 + idx * (cardWidth + 4);
    docPDF.setFillColor(255, 255, 255);
    docPDF.setDrawColor(...borderColor);
    docPDF.roundedRect(x, y, cardWidth, 18, 2, 2, 'FD');
    docPDF.setFontSize(7.5);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(...secondaryColor);
    docPDF.text(cleanPdfStr(card.label), x + 4, y + 6);
    docPDF.setFontSize(11);
    docPDF.setTextColor(...card.color);
    docPDF.text(cleanPdfStr(card.value), x + 4, y + 14);
  });

  y += 24;

  // Resumen por categoria
  docPDF.setFontSize(9.5);
  docPDF.setFont('helvetica', 'bold');
  docPDF.setTextColor(...primaryColor);
  docPDF.text('Resumen por Categoria', 14, y);
  y += 4;

  docPDF.setFillColor(...primaryColor);
  docPDF.rect(14, y, 182, 7, 'F');
  docPDF.setTextColor(255, 255, 255);
  docPDF.setFontSize(8);
  docPDF.text('Categoria', 18, y + 4.8);
  docPDF.text('Cant.', 125, y + 4.8, null, null, 'right');
  docPDF.text('Subtotal', 192, y + 4.8, null, null, 'right');
  y += 7;

  TRIP_EXPENSE_CATEGORIES.forEach((cat, idx) => {
    if (idx % 2 === 1) {
      docPDF.setFillColor(...lightBg);
      docPDF.rect(14, y, 182, 6.5, 'F');
    }
    docPDF.setDrawColor(...borderColor);
    docPDF.line(14, y + 6.5, 196, y + 6.5);
    docPDF.setTextColor(...primaryColor);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(cleanPdfStr(cat.label), 18, y + 4.5);
    docPDF.text(String(totals.countsByCategory[cat.id] || 0), 125, y + 4.5, null, null, 'right');
    docPDF.setFont('helvetica', 'bold');
    docPDF.text(cleanPdfStr(formatMoney(totals.byCategory[cat.id] || 0)), 192, y + 4.5, null, null, 'right');
    y += 6.5;
  });

  y += 8;

  // Detalle de gastos
  docPDF.setFontSize(9.5);
  docPDF.setFont('helvetica', 'bold');
  docPDF.setTextColor(...primaryColor);
  docPDF.text(`Detalle de Gastos (${items.length})`, 14, y);
  y += 4;

  const drawItemsHeader = () => {
    docPDF.setFillColor(...primaryColor);
    docPDF.rect(14, y, 182, 7, 'F');
    docPDF.setTextColor(255, 255, 255);
    docPDF.setFontSize(7.5);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('#', 17, y + 4.8);
    docPDF.text('Fecha', 25, y + 4.8);
    docPDF.text('Categoria', 46, y + 4.8);
    docPDF.text('Detalle / Lugar', 76, y + 4.8);
    docPDF.text('Boleta', 142, y + 4.8);
    docPDF.text('Foto', 162, y + 4.8);
    docPDF.text('Monto', 193, y + 4.8, null, null, 'right');
    y += 7;
  };

  drawItemsHeader();

  items.forEach((it, idx) => {
    const detailText = cleanPdfStr(
      [it.description || 'Gasto', it.location].filter(Boolean).join(' - ')
    );
    const wrappedDetail = docPDF.splitTextToSize(detailText || '-', 62);
    const rowHeight = Math.max(7, wrappedDetail.length * 4 + 3);

    if (y + rowHeight > 278) {
      docPDF.addPage();
      y = 18;
      drawItemsHeader();
    }

    if (idx % 2 === 1) {
      docPDF.setFillColor(...lightBg);
      docPDF.rect(14, y, 182, rowHeight, 'F');
    }
    docPDF.setDrawColor(...borderColor);
    docPDF.line(14, y + rowHeight, 196, y + rowHeight);

    docPDF.setFontSize(7.5);
    docPDF.setFont('helvetica', 'normal');
    docPDF.setTextColor(...primaryColor);
    docPDF.text(String(idx + 1), 17, y + 4.8);
    docPDF.text(cleanPdfStr(formatShortDate(it.date)), 25, y + 4.8);
    docPDF.text(cleanPdfStr(getCategoryLabel(it.category)).slice(0, 14), 46, y + 4.8);
    docPDF.text(wrappedDetail, 76, y + 4.8);
    docPDF.text(cleanPdfStr(it.receiptNumber ? `#${it.receiptNumber}` : '-').slice(0, 11), 142, y + 4.8);

    const hasHttpPhoto = it.photoUrl && /^https?:\/\//i.test(it.photoUrl);
    if (hasHttpPhoto) {
      docPDF.setTextColor(37, 99, 235);
      docPDF.textWithLink('Ver link', 162, y + 4.8, { url: it.photoUrl });
    } else if (it.photoUrl) {
      docPDF.setTextColor(...accentColor);
      docPDF.text('Adjunta', 162, y + 4.8);
    } else {
      docPDF.setTextColor(...secondaryColor);
      docPDF.text('Sin foto', 162, y + 4.8);
    }

    docPDF.setTextColor(...primaryColor);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text(cleanPdfStr(formatMoney(it.amount)), 193, y + 4.8, null, null, 'right');

    y += rowHeight;
  });

  if (report?.notes || report?.adminNote) {
    y += 7;
    if (y > 265) { docPDF.addPage(); y = 18; }
    docPDF.setFontSize(8);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(...primaryColor);
    if (report?.notes) {
      const noteLines = docPDF.splitTextToSize(`Observaciones: ${cleanPdfStr(report.notes)}`, 180);
      docPDF.text(noteLines, 14, y);
      y += noteLines.length * 4 + 3;
    }
    if (report?.adminNote) {
      docPDF.setTextColor(180, 83, 9);
      const adminLines = docPDF.splitTextToSize(`Observacion Admin: ${cleanPdfStr(report.adminNote)}`, 180);
      docPDF.text(adminLines, 14, y);
    }
  }

  // Anexo opcional de fotografías (solo si hay ítems con foto y sin bloquear si alguna falla)
  const photoEntries = [];
  items.forEach((it, idx) => {
    if (it.photoUrl) {
      photoEntries.push({
        label: `#${idx + 1} ${it.description || getCategoryLabel(it.category)} (${formatMoney(it.amount)})`,
        src: it.photoUrl
      });
    }
    if (it.secondaryPhotoUrl) {
      photoEntries.push({
        label: `#${idx + 1} Estanque - ${it.description || 'Combustible'}`,
        src: it.secondaryPhotoUrl
      });
    }
  });

  if (photoEntries.length > 0) {
    const loadedPhotos = await Promise.all(
      photoEntries.slice(0, 24).map(async (entry) => ({
        label: entry.label,
        img: await fetchImageAsJpeg(entry.src)
      }))
    );
    const validPhotos = loadedPhotos.filter(p => p.img);

    if (validPhotos.length > 0) {
      docPDF.addPage();
      let py = 18;
      docPDF.setFontSize(11);
      docPDF.setFont('helvetica', 'bold');
      docPDF.setTextColor(...primaryColor);
      docPDF.text('Respaldo Fotografico de Comprobantes', 14, py);
      py += 8;

      validPhotos.forEach((entry, idx) => {
        const col = idx % 2;
        if (col === 0 && py + 78 > 282) {
          docPDF.addPage();
          py = 18;
        }
        const boxX = col === 0 ? 14 : 108;
        const boxW = 88;
        const boxH = 64;

        docPDF.setDrawColor(...borderColor);
        docPDF.setFillColor(...lightBg);
        docPDF.roundedRect(boxX, py, boxW, boxH + 10, 2, 2, 'FD');

        const ratio = entry.img.h / entry.img.w;
        let drawW = boxW - 6;
        let drawH = drawW * ratio;
        if (drawH > boxH - 4) {
          drawH = boxH - 4;
          drawW = drawH / ratio;
        }
        const imgX = boxX + (boxW - drawW) / 2;
        const imgY = py + 2 + (boxH - 4 - drawH) / 2;
        docPDF.addImage(entry.img.data, 'JPEG', imgX, imgY, drawW, drawH);

        docPDF.setFontSize(7);
        docPDF.setFont('helvetica', 'bold');
        docPDF.setTextColor(...primaryColor);
        docPDF.text(cleanPdfStr(entry.label).slice(0, 48), boxX + 4, py + boxH + 6);

        if (col === 1 || idx === validPhotos.length - 1) {
          py += boxH + 15;
        }
      });
    }
  }

  return docPDF;
};
