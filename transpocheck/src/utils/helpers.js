// src/utils/helpers.js
import { detectPlatform } from './platformConfig';

export const DEFAULT_CLIENTES = ["Grandleasing Las Torres", "Grandleasing Umaña", "Kovacs", "Salfa", "Enex", "CIPP", "Simumak", "Mutual Capacitación"];

export const LICENCIAS = ["A1", "A2", "A3", "A4", "A5", "A1 antigua", "A2 antigua", "B", "C"];

export const formatMoney = (amount) => `$${Number(amount).toLocaleString('es-CL')}`;

export const formatDateDisplay = (dateString) => {
  if (!dateString) return '';
  const [y, m, d] = dateString.split('-');
  return `${d}/${m}/${y}`;
};

/** Retorna fecha local YYYY-MM-DD (evita salto de día UTC tras las 20:00/21:00 en Chile). */
export const getLocalDateString = (dateOrTimestamp = new Date()) => {
  const d = dateOrTimestamp instanceof Date ? dateOrTimestamp : new Date(dateOrTimestamp);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const TRUCK_CATEGORIES = new Set([
  'camion',
  'camion_simple',
  'camion_doble',
  'camion_doble_cabina',
  'camion_2ejes',
  'camion_3ejes',
  'camion_4ejes',
  'camion_8x4'
]);

const VEHICLE_TYPE_DISPLAY_TO_SLUG = {
  'auto / suv': 'auto',
  'auto': 'auto',
  'camioneta': 'camioneta',
  'furgón pequeño': 'furgon_pequeno',
  'furgon pequeno': 'furgon_pequeno',
  'furgon_pequeno': 'furgon_pequeno',
  'furgón grande': 'furgon_grande',
  'furgon grande': 'furgon_grande',
  'furgon_grande': 'furgon_grande',
  'camión simple': 'camion',
  'camion simple': 'camion',
  'camion_simple': 'camion',
  'camion': 'camion',
  'camión doble cabina': 'camion_doble',
  'camion doble cabina': 'camion_doble',
  'camion_doble_cabina': 'camion_doble',
  'camion_doble': 'camion_doble',
  'camión (2 ejes traseros)': 'camion_2ejes',
  'camion (2 ejes traseros)': 'camion_2ejes',
  'camion_2ejes': 'camion_2ejes',
  'camión (3 ejes traseros)': 'camion_3ejes',
  'camion (3 ejes traseros)': 'camion_3ejes',
  'camion_3ejes': 'camion_3ejes',
  'camión rigid (8x4)': 'camion_8x4',
  'camión rígido (8x4)': 'camion_8x4',
  'camion rigid (8x4)': 'camion_8x4',
  'camion rigido (8x4)': 'camion_8x4',
  'camion_8x4': 'camion_8x4',
  'carro arrastre': 'carro_arrastre',
  'carro_arrastre': 'carro_arrastre',
  'maquinaria': 'maquinaria'
};

/** Normaliza etiquetas visibles o slugs antiguos de categoría al slug canónico de Firestore/UI. */
export const normalizeVehicleTypeSlug = (vehicleType, fallback = 'auto') => {
  const norm = String(vehicleType || '').trim().toLowerCase();
  if (!norm) return fallback;
  return VEHICLE_TYPE_DISPLAY_TO_SLUG[norm] || norm;
};

/** Determina si una categoría corresponde a camión (excluye 'camioneta'). */
export const isTruckCategory = (vehicleType) => {
  const norm = normalizeVehicleTypeSlug(vehicleType, '');
  if (!norm || norm === 'camioneta') return false;
  return TRUCK_CATEGORIES.has(norm);
};

/** Determina si la categoría requiere 2 fotos por costado (cabina + carrocería): camiones y camioneta. */
export const hasSplitLateralPhotos = (vehicleType) => {
  const norm = normalizeVehicleTypeSlug(vehicleType, '');
  return norm === 'camioneta' || isTruckCategory(norm);
};

export const getVehicleIdentifierLabel = (val) => {
  const cleanVal = val || '';
  if (cleanVal.length === 17) return `VIN: ${cleanVal}`;
  return `Patente: ${cleanVal || 'S/N'}`;
};

export const isTrailerVehicle = (jobOrVehicle, vehiclesList = []) => {
  if (!jobOrVehicle) return false;
  const vType = String(
    jobOrVehicle.vehicleType ||
    jobOrVehicle.checklist?.vehicleType ||
    jobOrVehicle.draft?.formData?.vehicleType ||
    ''
  ).toLowerCase();
  if (vType.includes('arrastre')) return true;

  if (vehiclesList && Array.isArray(vehiclesList) && vehiclesList.length > 0) {
    const rawPlate = jobOrVehicle.plate && jobOrVehicle.plate !== 'S/N' ? String(jobOrVehicle.plate).trim().toUpperCase() : null;
    const rawVin = jobOrVehicle.vin && jobOrVehicle.vin !== 'S/N' ? String(jobOrVehicle.vin).trim().toUpperCase() : null;
    const match = vehiclesList.find(v => (rawPlate && v.plate === rawPlate) || (rawVin && v.vin === rawVin));
    if (match && String(match.vehicleType || '').toLowerCase().includes('arrastre')) {
      return true;
    }
  }

  const desc = String(jobOrVehicle.description || '').toLowerCase();
  if (desc.includes('carro de arrastre') || desc.includes('carro arrastre')) return true;

  return false;
};


export const resizeAndWatermarkImage = (file, maxWidth = 1920, quality = 0.85) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ base64: canvas.toDataURL('image/jpeg', quality) });
      };
      img.onerror = (err) => reject(err);
      img.src = event.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};
export const resizeImage = (file, maxWidth = 1920, quality = 0.85) => {
  return new Promise((resolve, reject) => {
    // 1. Método de Respaldo Clásico (Por si es un iPhone/Safari muy antiguo)
    const runFallback = () => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = (err) => reject(err);
      };
      reader.onerror = (err) => reject(err);
    };

    // 2. Método Ultra-Rápido con Web Workers y Aceleración de Hardware
    if (window.Worker && window.OffscreenCanvas) {
      try {
        const workerCode = `
          self.onmessage = async function(e) {
            try {
              const { file, maxWidth, quality } = e.data;
              const bitmap = await createImageBitmap(file);
              let width = bitmap.width;
              let height = bitmap.height;
              if (width > maxWidth) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
              }
              const canvas = new OffscreenCanvas(width, height);
              const ctx = canvas.getContext('2d');
              ctx.drawImage(bitmap, 0, 0, width, height);
              
              const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
              const reader = new FileReader();
              reader.readAsDataURL(blob);
              reader.onloadend = () => self.postMessage({ result: reader.result });
            } catch (err) {
              self.postMessage({ error: err.message });
            }
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        const worker = new Worker(URL.createObjectURL(blob));

        worker.onmessage = (e) => {
          if (e.data.error) runFallback();
          else resolve(e.data.result);
          worker.terminate(); // Mata el proceso secundario para liberar RAM
        };

        worker.onerror = () => { runFallback(); worker.terminate(); };
        worker.postMessage({ file, maxWidth, quality });
      } catch {
        runFallback();
      }
    } else {
      runFallback();
    }
  });
};

// ==============================================================
// Rotar imagen 90 grados en sentido horario
// ==============================================================
export const rotateImage90Degrees = async (imageUrl) => {
  let source = imageUrl;
  // Si es una URL externa (ej. Firebase Storage), intentar fetch como blob para evitar canvas 'tainted'
  if (typeof imageUrl === 'string' && imageUrl.startsWith('http')) {
    try {
      const resp = await fetch(imageUrl);
      const blob = await resp.blob();
      source = URL.createObjectURL(blob);
    } catch (e) {
      console.warn("[ERR-PHOTO-ROTATE-FETCH] Fallback a source directo:", e);
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        // Al rotar 90 grados, el nuevo ancho es el alto anterior y viceversa
        canvas.width = img.naturalHeight || img.height;
        canvas.height = img.naturalWidth || img.width;
        const ctx = canvas.getContext('2d');

        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(90 * Math.PI / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);

        const rotatedDataUrl = canvas.toDataURL('image/jpeg', 0.90);
        resolve(rotatedDataUrl);
      } catch (err) {
        console.error("[ERR-PHOTO-ROTATE-CANVAS] Error procesando rotación en canvas:", err);
        reject(err);
      }
    };
    img.onerror = (err) => {
      console.error("[ERR-PHOTO-ROTATE-LOAD] No se pudo cargar imagen para rotación:", err);
      reject(err);
    };
    img.src = source;
  });
};

// ==============================================================
// LÓGICA CENTRALIZADA PARA LOGISTICAPP (TARJETAS, TEXTOS Y PDFS)
// ==============================================================

export const analyzeJobStatus = (job) => {
  const isRequested = job?.status === 'requested';
  const isPending = job?.status === 'pending';
  const isAccepted = job?.status === 'accepted' || job?.status === 'pending_guide';
  const isPendingGuide = job?.status === 'pending_guide';
  const phase = job?.phase || 'claimed';
  const step2Done = isAccepted && ['picked_up', 'arrived_destination', 'arrived_prt', 'prt_done'].includes(phase);
  const step3Done = isAccepted && ['arrived_destination', 'arrived_prt', 'prt_done'].includes(phase);
  const step4Done = isAccepted && ['prt_done', 'arrived_destination'].includes(phase);

  return { isRequested, isPending, isAccepted, isPendingGuide, phase, step2Done, step3Done, step4Done };
};

export const generateStandardFileName = (job, dateStr, identifier) => {
  const safeDate = (dateStr || '').replace(/\//g, '-');
  const safeClient = (job?.client || 'SinCliente').replace(/[^\w\s-]/g, '');
  return `Check.${safeDate}.${safeClient}.${identifier}.pdf`;
};

export const getRouteStr = (j) => {
  if (j.tripType === 'revision') {
    const rtStat = j.checklist?.rtStatus || j.prt_result;
    const returnOpt = j.checklist?.rtReturnOption || j.draft?.formData?.rtReturnOption;
    const returnDest = j.checklist?.rtReturnDestination || j.draft?.formData?.rtReturnDestination;

    let ret;
    if ((returnOpt === 'other' || returnOpt === 'destination') && returnDest) {
      ret = returnDest;
    } else if (returnOpt === 'origin') {
      ret = j.origin;
    } else if (j.destination?.includes('->')) {
      const parts = j.destination.split('->');
      ret = parts[parts.length - 1].trim();
    } else if (j.destination && !j.destination.toLowerCase().includes('prt')) {
      ret = j.destination;
    } else {
      ret = j.origin;
    }

    if (rtStat === 'aprobado' || rtStat === 'aprobado_ayuda') {
      return `${j.origin || '-'} ➔ PRT ➔ ${ret || '-'}`;
    }
    if (rtStat === 'rechazado') {
      return `${j.origin || '-'} ➔ PRT (Rechazada) ➔ ${ret || '-'}`;
    }
    return `${j.origin || '-'} ➔ Planta de Revisión (PRT)`;
  }
  let route = j.origin || '';
  if (j.waypoints && j.waypoints.length > 0) route += ` ➔ ${j.waypoints.join(' ➔ ')}`;
  if (j.destination) route += ` ➔ ${j.destination}`;
  return route;
};

export const getRtProcedureCosts = (j) => {
  const planPrices = j?.rtData?.procedurePrices || {};
  const rev = Number(j?.checklist?.prtCostRevision || 0) || (j?.rtData?.revision ? Number(planPrices.revision || 0) : 0);
  const insp = Number(j?.checklist?.prtCostInspeccion || 0) || (j?.rtData?.inspeccion ? Number(planPrices.inspeccion || 0) : 0);
  const frenos = Number(j?.checklist?.prtCostFrenos || 0) || (j?.rtData?.frenos ? Number(planPrices.frenos || 0) : 0);
  const gases = Number(j?.checklist?.prtCostGases || 0) || (j?.rtData?.gases ? Number(planPrices.gases || 0) : 0);
  const rechazoMec = Number(j?.checklist?.prtCostRechazoMecanico || 0) || (j?.rtData?.rechazoMecanico ? Number(planPrices.rechazoMecanico || 0) : 0);
  const total = rev + insp + frenos + gases + rechazoMec;
  return { rev, insp, frenos, gases, rechazoMec, total };
};

export const getInitialPrtChecklistCosts = (job) => {
  if (!job || job.tripType !== 'revision') return {};
  const planPrices = job.rtData?.procedurePrices || {};
  const chk = job.checklist || {};
  return {
    prtCostRevision: chk.prtCostRevision ?? (job.rtData?.revision ? (Number(planPrices.revision) || 0) : 0),
    prtCostInspeccion: chk.prtCostInspeccion ?? (job.rtData?.inspeccion ? (Number(planPrices.inspeccion) || 0) : 0),
    prtCostFrenos: chk.prtCostFrenos ?? (job.rtData?.frenos ? (Number(planPrices.frenos) || 0) : 0),
    prtCostGases: chk.prtCostGases ?? (job.rtData?.gases ? (Number(planPrices.gases) || 0) : 0),
    prtCostRechazoMecanico: chk.prtCostRechazoMecanico ?? (job.rtData?.rechazoMecanico ? (Number(planPrices.rechazoMecanico) || 0) : 0)
  };
};

export const PRT_REJECTION_TERM_DAYS = 15;

export const parseLocalDateMs = (val) => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const str = String(val).trim();
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0).getTime();
  }
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? null : parsed;
};

export const toLocalYmd = (msOrDate) => {
  const ms = parseLocalDateMs(msOrDate);
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const isPrtJobRejected = (job) => Boolean(
  job?.tripType === 'revision' && (
    job?.prt_result === 'rechazado' ||
    job?.checklist?.rtStatus === 'rechazado' ||
    job?.status === 'failed'
  )
);

export const isPrtJobApproved = (job) => Boolean(
  job?.tripType === 'revision' && (
    job?.prt_result === 'aprobado' ||
    job?.prt_result === 'aprobado_ayuda' ||
    job?.checklist?.rtStatus === 'aprobado' ||
    job?.checklist?.rtStatus === 'aprobado_ayuda'
  )
);

export const getPrtRejectionTimestamp = (job) => {
  if (!job || job.tripType !== 'revision') return null;
  if (job.rtData?.isRejection && job.rtData?.originalRejectionDate) {
    return parseLocalDateMs(job.rtData.originalRejectionDate);
  }
  if (isPrtJobRejected(job)) {
    return (
      parseLocalDateMs(job.prtRejectedAt) ||
      parseLocalDateMs(job.checklist?.prtFinishTime) ||
      parseLocalDateMs(job.completedAt) ||
      parseLocalDateMs(job.scheduledDate) ||
      parseLocalDateMs(job.createdAt)
    );
  }
  return null;
};

export const getPrtDeadlineInfo = (rejectionAt, nowMs = Date.now()) => {
  const rejMs = parseLocalDateMs(rejectionAt);
  if (!rejMs) return null;
  const rejDate = new Date(rejMs);
  const rejStart = new Date(rejDate.getFullYear(), rejDate.getMonth(), rejDate.getDate());
  const deadlineStart = new Date(rejStart);
  deadlineStart.setDate(deadlineStart.getDate() + PRT_REJECTION_TERM_DAYS);

  const nowDate = new Date(nowMs);
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const daysRemaining = Math.round((deadlineStart.getTime() - todayStart.getTime()) / 86400000);

  const pad = (n) => String(n).padStart(2, '0');
  const formatDmy = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const formatDm = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

  let status = 'ok';
  let label = `Plazo PRT: quedan ${daysRemaining} día${daysRemaining === 1 ? '' : 's'} (vence ${formatDm(deadlineStart)})`;
  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    status = 'expired';
    label = `Plazo 15d vencido hace ${overdue} día${overdue === 1 ? '' : 's'} (${formatDm(deadlineStart)})`;
  } else if (daysRemaining === 0) {
    status = 'due_today';
    label = `Último día plazo PRT (hoy ${formatDm(deadlineStart)})`;
  } else if (daysRemaining <= 3) {
    status = 'urgent';
    label = `Plazo PRT: vence en ${daysRemaining} día${daysRemaining === 1 ? '' : 's'} (${formatDm(deadlineStart)})`;
  }

  return {
    rejectionAt: rejMs,
    deadlineAt: deadlineStart.getTime(),
    rejectionDateStr: formatDmy(rejStart),
    deadlineDateStr: formatDmy(deadlineStart),
    deadlineShort: formatDm(deadlineStart),
    daysRemaining,
    status,
    label
  };
};

export const getLatestPrtRejectionForVehicle = (jobsList, { plate, vin, excludeJobId } = {}) => {
  if (!Array.isArray(jobsList) || jobsList.length === 0) return null;
  const cleanPlate = plate && plate !== 'S/N' ? String(plate).trim().toUpperCase() : '';
  const cleanVin = vin && vin !== 'S/N' ? String(vin).trim().toUpperCase() : '';
  if (!cleanPlate && !cleanVin) return null;

  const matchingRtJobs = jobsList
    .filter(j => {
      if (!j || j.tripType !== 'revision') return false;
      if (excludeJobId && j.id === excludeJobId) return false;
      const jPlate = j.plate && j.plate !== 'S/N' ? String(j.plate).trim().toUpperCase() : '';
      const jVin = j.vin && j.vin !== 'S/N' ? String(j.vin).trim().toUpperCase() : '';
      return Boolean(
        (cleanPlate && (jPlate === cleanPlate || jVin === cleanPlate)) ||
        (cleanVin && (jVin === cleanVin || jPlate === cleanVin))
      );
    })
    .map(j => ({
      job: j,
      sortTs:
        parseLocalDateMs(j.prtRejectedAt) ||
        parseLocalDateMs(j.checklist?.prtFinishTime) ||
        parseLocalDateMs(j.completedAt) ||
        parseLocalDateMs(j.createdAt) ||
        parseLocalDateMs(j.scheduledDate) ||
        0
    }))
    .sort((a, b) => b.sortTs - a.sortTs);

  if (matchingRtJobs.length === 0) return null;

  const latestRejected = matchingRtJobs.find(entry => isPrtJobRejected(entry.job));
  if (!latestRejected) return null;

  const resolvedByApproved = matchingRtJobs.find(
    entry => entry.sortTs > latestRejected.sortTs && isPrtJobApproved(entry.job)
  );

  return {
    job: latestRejected.job,
    rejectionAt: getPrtRejectionTimestamp(latestRejected.job) || latestRejected.sortTs,
    resolvedByJob: resolvedByApproved?.job || null
  };
};

export const getPrtDeadlineBadgeClass = (status) => {
  if (status === 'expired' || status === 'due_today') {
    return 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400';
  }
  if (status === 'urgent') {
    return 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-400';
  }
  return 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60 text-sky-700 dark:text-sky-400';
};

export const getExtraWappTxt = (j) => {
  let t = '';
  if (j.checklist?.hasWaitTime) t += `\nTIEMPO DE ESPERA: ${j.checklist.waitTime || 'Sí'}`;

  const validExpenses = (Array.isArray(j.expenses) ? j.expenses : []).filter(e => (Number(e?.amount) || 0) > 0);
  const hasFuelInExpenses = validExpenses.some(e =>
    e?.type === 'fuel' ||
    e?.category === 'combustible' ||
    (typeof e?.motivo === 'string' && e.motivo.toLowerCase().includes('combustible'))
  );

  if (j.checklist?.hasFuelCharge && !hasFuelInExpenses) {
    const fuelCost = Number(j.checklist.fuelChargeAmount);
    t += `\nCARGA DE COMBUSTIBLE: ${fuelCost ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(fuelCost) : 'Sí'}`;
  }

  if (j.tripType === 'revision') {
    const { rev, insp, frenos, gases, rechazoMec, total: prtTotal } = getRtProcedureCosts(j);
    const fmtClp = (val) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(val);

    if (j.rtData?.isRejection) {
      const tipoRechazo = j.rtData.rejectionType === 'mecanico' ? 'Mecánico' : (j.rtData.rejectionType === 'visual' ? 'Visual' : '');
      const reasonTxt = j.rtData.rejectionReason ? ` (${j.rtData.rejectionReason})` : '';
      if (tipoRechazo || reasonTxt) {
        t += `\nVA POR RECHAZO: ${tipoRechazo}${reasonTxt}`;
      }
      const origDeadline = j.rtData.originalRejectionDate ? getPrtDeadlineInfo(j.rtData.originalRejectionDate) : null;
      if (origDeadline) {
        t += `\nPLAZO RE-REVISIÓN (15d): hasta ${origDeadline.deadlineDateStr}`;
      }
    } else if (isPrtJobRejected(j)) {
      const rejDeadline = getPrtDeadlineInfo(getPrtRejectionTimestamp(j));
      if (rejDeadline) {
        t += `\nPLAZO RE-REVISIÓN (15d): hasta ${rejDeadline.deadlineDateStr}`;
      }
    }

    if (prtTotal > 0) {
      t += `\nVALOR PRT TOTAL: ${fmtClp(prtTotal)}`;
      if (rev > 0) t += `\nRevisión: ${fmtClp(rev)}`;
      if (gases > 0) t += `\nGases: ${fmtClp(gases)}`;
      if (insp > 0) t += `\nInspección Ocular: ${fmtClp(insp)}`;
      if (frenos > 0) t += `\nCertificados de Frenos: ${fmtClp(frenos)}`;
      if (rechazoMec > 0) t += `\nRechazo Mecánico: ${fmtClp(rechazoMec)}`;
    }
  }

  if (j.tripType === 'revision' && j.rtData?.tipoB === 'inspeccion' && j.rtData?.motivoInspeccion) {
    t += `\nINSPECCIÓN VISUAL: ${j.rtData.motivoInspeccion}`;
  }

  if (validExpenses.length > 0) {
    const totalExpenses = validExpenses.reduce((sum, e) => sum + (Number(e?.amount) || 0), 0);
    const fmt = (val) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(val);

    if (validExpenses.length === 1) {
      const exp = validExpenses[0];
      const desc = exp.motivo || (exp.detail ? exp.detail.replace(/\s*\(Patente:.*?\)/i, '').trim() : '') || (exp.type === 'fuel' ? 'Carga de Combustible' : exp.category);
      t += `\nGASTOS: ${fmt(exp.amount || totalExpenses)}${desc ? ` (${desc})` : ''}`;
    } else {
      t += `\nGASTOS TOTALES: ${fmt(totalExpenses)}`;
      validExpenses.forEach(exp => {
        const desc = exp.motivo || (exp.detail ? exp.detail.replace(/\s*\(Patente:.*?\)/i, '').trim() : '') || (exp.type === 'fuel' ? 'Carga de Combustible' : exp.category) || 'Gasto';
        t += `\n• ${desc}: ${fmt(exp.amount || 0)}`;
      });
    }
  }

  return t;
};

export const generateWhatsAppText = (job, dateShort, identifier) => {
  let carInfo = '-';
  if (job.brand || job.model) {
    if (job.brand && !job.model) carInfo = `${job.brand} (falta modelo)`;
    else if (!job.brand && job.model) carInfo = job.model;
    else carInfo = `${job.brand} ${job.model}`;
  }

  let text = job.tripType === 'simple'
    ? `${dateShort}\n${job.client || 'Sin Cliente'}\n📌 TAREA: ${job.description || 'Servicio en Terreno'}\n🚗 VEHÍCULO: ${identifier}\n📍 LUGAR: ${getRouteStr(job)}${getExtraWappTxt(job)}`
    : `${dateShort}\n${job.client || 'Sin Cliente'}\n${carInfo}\n${identifier}\n${getRouteStr(job)}${getExtraWappTxt(job)}`;

  if (job.status === 'failed') {
    text = `❌ TRASLADO FALLIDO\nMotivo: ${job.failedReason || 'No especificada'}\n${text}`;
  } else if (job.tripType === 'revision') {
    if (job.checklist?.rtStatus === 'aprobado') {
      text = `✅ APROBADO (LEGAL)\n${text}`;
    } else if (job.checklist?.rtStatus === 'aprobado_ayuda') {
      text = `🤝 APROBADO (CON AYUDA)\n${text}`;
    }
  }
  return normalizeClipboardText(text);
};

/** Detecta si el navegador actual corre en iPhone, iPad o iPod (incluye iPadOS). */
export const isIOSDevice = () => detectPlatform() === 'ios';

/** Normaliza saltos de línea a LF (\n) y espacios no separables para portapapeles iOS/Android. */
export const normalizeClipboardText = (rawText) => {
  return String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\r\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/g, ''))
    .join('\n');
};

/** Fallback síncrono de copiado compatible con iOS Safari y WebViews. */
export const legacyCopyText = (cleanText) => {
  const previousFocus = document.activeElement;
  const textArea = document.createElement('textarea');
  textArea.value = cleanText;
  textArea.readOnly = false;
  textArea.style.position = 'fixed';
  textArea.style.top = '0';
  textArea.style.left = '-9999px';
  textArea.style.width = '100vw';
  textArea.style.height = '200px';
  textArea.style.padding = '0';
  textArea.style.margin = '0';
  textArea.style.border = 'none';
  textArea.style.outline = 'none';
  textArea.style.boxShadow = 'none';
  textArea.style.background = 'transparent';
  textArea.style.fontSize = '16px';
  textArea.style.whiteSpace = 'pre';

  document.body.appendChild(textArea);
  try {
    textArea.focus({ preventScroll: true });
    if (isIOSDevice()) {
      textArea.contentEditable = 'true';
      const range = document.createRange();
      range.selectNodeContents(textArea);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
      textArea.setSelectionRange(0, cleanText.length);
    } else {
      textArea.select();
      textArea.setSelectionRange(0, cleanText.length);
    }
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
    textArea.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      try { previousFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }
};

/** Copia texto al portapapeles conservando saltos de línea LF en iOS, Android y Desktop. */
export const copyTextToClipboard = async (rawText) => {
  const cleanText = normalizeClipboardText(rawText);
  if (!cleanText) return false;

  const isIOS = isIOSDevice();
  // En iOS, ejecutar el fallback síncrono primero mientras el gesto de usuario está activo
  // garantiza que nunca se pierda el copiado si la API async falla en PWA/WebView.
  const syncCopyOk = isIOS ? legacyCopyText(cleanText) : false;

  if (navigator.clipboard && window.isSecureContext) {
    if (isIOS && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
      try {
        const textBlob = new Blob([cleanText], { type: 'text/plain;charset=utf-8' });
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': textBlob })]);
        return true;
      } catch {
        // Continuar a writeText o al resultado síncrono
      }
    }

    if (typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(cleanText);
        return true;
      } catch {
        if (isIOS) return syncCopyOk;
      }
    }
  }

  return isIOS ? syncCopyOk : legacyCopyText(cleanText);
};

export const calculateDriverChecklistScore = (jobs, driverEmail, drivers = []) => {
  const completedJobs = jobs.filter(j => (j.status === 'completed' || j.phase === 'completed') && j.acceptedByEmail === driverEmail);

  if (completedJobs.length === 0) return { score: 0, grade: '1.0/10', tips: ['No hay suficientes trabajos para evaluar.'], totalJobs: 0 };

  const driverName = drivers.find(d => d.email === driverEmail)?.name || driverEmail;

  let totalFields = 0;
  let fieldsFilled = 0;

  let missingPhotos = 0;
  let missingSignatures = 0;

  let selfSignaturesCount = 0;
  let fastTransfersCount = 0;

  completedJobs.forEach(job => {
    const cl = job.checklist || {};

    // Check photos - Flexible: Maximo 4 fotos necesarias para tener puntaje perfecto
    let vehiclePhotos = 0;
    if (cl.photos) {
      Object.values(cl.photos).forEach(photo => {
        if (typeof photo === 'string' && (photo.length > 20 || photo.startsWith('data:') || photo.startsWith('http'))) vehiclePhotos++;
      });
    }
    totalFields += 4;
    fieldsFilled += Math.min(4, vehiclePhotos);
    if (vehiclePhotos < 4) missingPhotos += (4 - vehiclePhotos);

    // signature
    // Require signature unless the job is a failed revision
    if (job.status !== 'failed') {
      const hasSig = Boolean(
        cl.signatureData ||
        cl.signature ||
        job.signatureData ||
        cl.clientSigned ||
        cl.noReception
      );
      totalFields++;
      if (hasSig) fieldsFilled++;
      else missingSignatures++;

      const hasName = Boolean(
        (cl.receiverName && String(cl.receiverName).trim().length >= 2) ||
        cl.noReception
      );
      totalFields++;
      if (hasName) fieldsFilled++;
      else missingSignatures++;

      // Penalización 1: Firmar con su propio nombre
      if (cl.receiverName && driverName && !cl.noReception) {
        const rName = cl.receiverName.toLowerCase().trim();
        const dName = driverName.toLowerCase().trim();
        const isSelf = rName.length > 3 && dName.length > 3 && (rName.includes(dName.split(' ')[0]) || dName.includes(rName.split(' ')[0]));
        if (isSelf) selfSignaturesCount++;
      }
    }

    // Penalización 2: Traslados extremadamente cortos (< 5 minutos)
    const startMs = job.arrivedPickupAt || (job.timestamps && job.timestamps.arrivedPickupAt) || job.acceptedAt;
    const endMs = job.completedAt || (job.timestamps && job.timestamps.completedAt) || job.lastUpdatedAt;

    if (startMs && endMs) {
      const diffMins = (endMs - startMs) / (1000 * 60);
      if (diffMins > 0 && diffMins < 5) {
        fastTransfersCount++;
      }
    }
  });

  const completionPercentage = totalFields > 0 ? (fieldsFilled / totalFields) : 0;

  // Escala inicial X/10 (basada puramente en completitud)
  let scoreValue = completionPercentage * 10;

  // Aplicar penalizaciones
  // Resta hasta 3.0 puntos en total si siempre firman ellos mismos
  if (completedJobs.length > 0) {
    scoreValue -= (selfSignaturesCount / completedJobs.length) * 3;
    // Resta hasta 4.0 puntos en total si siempre hacen trabajos irrealmente rápidos
    scoreValue -= (fastTransfersCount / completedJobs.length) * 4;
  }

  // Limitar entre 1.0 y 10.0
  scoreValue = Math.max(1.0, Math.min(10.0, scoreValue));
  const grade = `${scoreValue.toFixed(1)}/10`;

  const tips = [];

  // Priorizar tips de malas prácticas primero
  if (selfSignaturesCount > 0) {
    tips.push('PENALIZACIÓN: No debes firmar con tu propio nombre en la recepción.');
  }
  if (fastTransfersCount > 0) {
    tips.push('PENALIZACIÓN: Se detectaron tiempos de traslado irreales (< 5 min).');
  }

  if (completionPercentage < 0.95) {
    if (missingPhotos >= missingSignatures && missingPhotos > 0) {
      tips.push('Toma más fotos del vehículo (frente, interior, daños).');
    } else if (missingSignatures > 0) {
      tips.push('Asegúrate de pedir siempre la firma y nombre de quien recibe.');
    } else {
      tips.push('Completa todos los datos requeridos antes de finalizar el trabajo.');
    }
  } else {
    tips.push('¡Excelente trabajo! Sigue así.');
  }

  return { score: completionPercentage * 100, grade, tips, totalJobs: completedJobs.length };
};

export const getRtFinalDestination = (job) => {
  if (!job) return 'Por definir';
  // 1. Si ya se decidió la RT (en checklist o borrador), esa decisión manda por sobre todo
  const returnOpt = job.checklist?.rtReturnOption || job.draft?.formData?.rtReturnOption;
  const returnDest = job.checklist?.rtReturnDestination || job.draft?.formData?.rtReturnDestination;

  if ((returnOpt === 'other' || returnOpt === 'destination') && returnDest) {
    return returnDest;
  }
  if (returnOpt === 'origin') {
    return job.origin || 'Origen';
  }

  // 2. Si aún no se decide en RT, tomamos el destino planificado en la creación (con flechas)
  if (job.destination && job.destination.includes('->')) {
    const parts = job.destination.split('->');
    return parts[parts.length - 1].trim();
  }

  // 3. Fallback final si no hay checklist cerrado ni flechas
  if (job.destination && !job.destination.toLowerCase().includes('prt')) {
    return job.destination.trim();
  }
  return job.origin || 'Por definir';
};

const REGENERABLE_CACHE_KEYS = [
  'app_cache_jobs',
  'app_cache_expenses',
  'app_cache_vehicles',
  'app_cache_drivers',
  'app_cache_vehicle_models',
  'app_cache_custom_clients'
];

/** Clona un valor omitiendo Data URIs extensos (base64) para no saturar localStorage. */
export const stripHeavyDataForStorage = (value, maxDataUriLen = 512) => {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length > maxDataUriLen) {
      return false;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripHeavyDataForStorage(item, maxDataUriLen));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = stripHeavyDataForStorage(v, maxDataUriLen);
    }
    return out;
  }
  return value;
};

/** Escribe en localStorage de forma segura evitando excepciones QuotaExceededError. */
export const safeStorageSet = (key, value) => {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    try {
      REGENERABLE_CACHE_KEYS.forEach((cacheKey) => {
        if (cacheKey !== key) {
          window.localStorage.removeItem(cacheKey);
        }
      });
      window.localStorage.setItem(key, value);
      return true;
    } catch (retryErr) {
      console.warn(`[ERR-STORAGE-QUOTA-01] No se pudo guardar '${key}' en localStorage:`, retryErr || err);
      return false;
    }
  }
};

/** Elimina una clave de localStorage sin propagar errores de almacenamiento. */
export const safeStorageRemove = (key) => {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch (err) {
    console.warn(`[ERR-STORAGE-REMOVE-01] No se pudo limpiar '${key}':`, err);
    return false;
  }
};

/** Serializa un objeto removiendo datos pesados y usando fallback mínimo si excede la cuota. */
export const safeStorageSetJson = (key, value, buildMinimalFallback = null) => {
  const compact = stripHeavyDataForStorage(value);
  if (safeStorageSet(key, JSON.stringify(compact))) {
    return true;
  }
  if (typeof buildMinimalFallback === 'function') {
    try {
      return safeStorageSet(key, JSON.stringify(buildMinimalFallback(value)));
    } catch (err) {
      console.warn(`[ERR-STORAGE-QUOTA-02] Fallback mínimo falló para '${key}':`, err);
    }
  }
  return false;
};

const ASSIGNABLE_ROLE_PRIORITY = {
  super_admin: 6,
  admin: 5,
  quoter: 4,
  driver_regions: 3,
  part_time: 2,
  driver: 1
};

/**
 * Determina si un perfil pertenece a Cotizador/Ventas (incluyendo duplicados del mismo correo).
 */
export const isQuoterProfile = (driver, allDrivers = []) => {
  if (!driver) return false;
  const email = (driver.email || '').toLowerCase().trim();
  const directRole = driver.role || '';
  if (directRole === 'quoter' || email.includes('facturacionycobranzas')) {
    return true;
  }
  if (email && Array.isArray(allDrivers) && allDrivers.length > 0) {
    const docsForEmail = allDrivers.filter(d => (d?.email || '').toLowerCase().trim() === email);
    if (docsForEmail.some(d => d.role === 'admin' || d.role === 'super_admin')) {
      return false;
    }
    if (docsForEmail.some(d => d.role === 'quoter')) {
      return true;
    }
  }
  return false;
};

/**
 * Retorna los perfiles válidos para rankings y selectores de conductores,
 * excluyendo perfiles ocultos, cuentas cotizador/ventas y correos duplicados.
 */
export const getAssignableDrivers = (drivers = []) => {
  if (!Array.isArray(drivers) || drivers.length === 0) return [];
  const visible = drivers.filter(d => d && !d.isHidden && !isQuoterProfile(d, drivers));
  const byKey = new Map();
  visible.forEach(d => {
    const email = (d.email || '').toLowerCase().trim();
    const key = email || d.id;
    if (!key) return;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, d);
      return;
    }
    const existingPrio = ASSIGNABLE_ROLE_PRIORITY[existing.role || 'driver'] || 0;
    const nextPrio = ASSIGNABLE_ROLE_PRIORITY[d.role || 'driver'] || 0;
    if (nextPrio > existingPrio) {
      byKey.set(key, d);
    }
  });
  return Array.from(byKey.values());
};