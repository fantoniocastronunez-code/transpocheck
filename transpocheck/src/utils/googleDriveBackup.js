// src/utils/googleDriveBackup.js
// Utilidad para respaldar automáticamente actas PDF en Google Drive
// usando un Web App de Google Apps Script conectado al Drive del correo.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getLocalDateString } from './helpers';

export const DRIVE_CONFIG_COLLECTION = 'system_config';
export const DRIVE_CONFIG_DOC_ID = 'drive_backup';

export const MONTH_NAMES_ES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE'
];

export const DEFAULT_DRIVE_CONFIG = {
  enabled: false,
  webAppUrl: '',
  secretToken: '',
  rootFolderName: 'CHECKLIST LOGISTICA TS',
  rootFolderId: '',
  createMissingFolders: true,
  skipExistingFiles: true,
  backupOnCleanDb: true,
  lastBackupAt: null,
  lastBackupSummary: null
};

/** Genera un token secreto aleatorio para autenticar peticiones hacia Apps Script. */
export const generateBackupToken = () => {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

/** Extrae un Folder ID limpio si el usuario pega una URL completa de Google Drive. */
export const extractDriveFolderId = (input = '') => {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  return trimmed;
};

/** Valida que la URL corresponda a un Web App de Google Apps Script. */
export const isValidAppsScriptUrl = (url = '') => {
  const trimmed = String(url || '').trim();
  return /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec(\?.*)?$/.test(trimmed);
};

/** Carga la configuración de respaldo a Google Drive desde Firestore. */
export const loadDriveBackupConfig = async (db) => {
  if (!db) return { ...DEFAULT_DRIVE_CONFIG };
  try {
    const ref = doc(db, DRIVE_CONFIG_COLLECTION, DRIVE_CONFIG_DOC_ID);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ...DEFAULT_DRIVE_CONFIG };
    return { ...DEFAULT_DRIVE_CONFIG, ...snap.data() };
  } catch (err) {
    console.warn('[ERR-DRIVE-CFG-READ-01] No se pudo leer configuración de Drive:', err);
    return { ...DEFAULT_DRIVE_CONFIG };
  }
};

/** Guarda la configuración de respaldo a Google Drive en Firestore. */
export const saveDriveBackupConfig = async (db, partialConfig, updatedBy = '') => {
  if (!db) throw new Error('[ERR-DRIVE-CFG-SAVE-01] Base de datos no disponible.');
  const ref = doc(db, DRIVE_CONFIG_COLLECTION, DRIVE_CONFIG_DOC_ID);
  const payload = {
    ...partialConfig,
    rootFolderName: String(partialConfig.rootFolderName || 'CHECKLIST LOGISTICA TS').trim(),
    rootFolderId: extractDriveFolderId(partialConfig.rootFolderId || ''),
    webAppUrl: String(partialConfig.webAppUrl || '').trim(),
    secretToken: String(partialConfig.secretToken || '').trim(),
    updatedAt: Date.now(),
    updatedBy: updatedBy || ''
  };
  await setDoc(ref, payload, { merge: true });
  return payload;
};

/** Registra el resumen de la última ejecución de respaldo. */
export const saveDriveBackupStatus = async (db, summary, updatedBy = '') => {
  if (!db) return;
  try {
    const ref = doc(db, DRIVE_CONFIG_COLLECTION, DRIVE_CONFIG_DOC_ID);
    await setDoc(
      ref,
      {
        lastBackupAt: Date.now(),
        lastBackupSummary: summary,
        updatedAt: Date.now(),
        updatedBy: updatedBy || ''
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[ERR-DRIVE-STATUS-01] No se pudo guardar el estado del último respaldo:', err);
  }
};

/** Determina año, mes (1-12) y día (1-31) del traslado usando fecha local. */
export const getJobBackupDateParts = (job) => {
  const scheduled = typeof job?.scheduledDate === 'string' ? job.scheduledDate.trim() : '';
  let isoDate;

  if (/^\d{4}-\d{2}-\d{2}$/.test(scheduled)) {
    isoDate = scheduled;
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(scheduled)) {
    const [d, m, y] = scheduled.split('/');
    isoDate = `${y}-${m}-${d}`;
  } else {
    isoDate = getLocalDateString(job?.completedAt || job?.createdAt || Date.now());
  }

  const parts = isoDate.split('-').map((n) => parseInt(n, 10));
  const now = new Date();
  const year = parts.length === 3 && !isNaN(parts[0]) ? parts[0] : now.getFullYear();
  const month = parts.length === 3 && !isNaN(parts[1]) ? parts[1] : now.getMonth() + 1;
  const day = parts.length === 3 && !isNaN(parts[2]) ? parts[2] : now.getDate();

  return {
    year,
    month,
    day,
    monthName: MONTH_NAMES_ES[Math.max(0, Math.min(11, month - 1))],
    dayPadded: String(day).padStart(2, '0'),
    isoDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  };
};

/** Convierte un Blob a Base64 puro (sin prefijo data:...). */
export const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('[ERR-DRIVE-B64-01] No se pudo convertir el PDF a Base64.'));
    reader.readAsDataURL(blob);
  });

/** Ejecuta un POST compatible con Google Apps Script (sin preflight CORS). */
const postToAppsScript = async (webAppUrl, payload, timeoutMs = 45000) => {
  const url = String(webAppUrl || '').trim();
  if (!isValidAppsScriptUrl(url)) {
    throw new Error('[ERR-DRIVE-URL-01] URL de Google Apps Script inválida. Debe terminar en /exec.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      // text/plain evita el preflight OPTIONS que Google Apps Script rechaza en navegadores.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal
    });

    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      const snippet = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new Error(
        `[ERR-DRIVE-RESP-01] Respuesta inesperada del Web App (HTTP ${response.status}). Verifica que el acceso esté en "Cualquier usuario". ${snippet}`
      );
    }

    if (!response.ok || !data?.ok) {
      const code = data?.errorCode || 'ERR-DRIVE-SCRIPT-01';
      throw new Error(`[${code}] ${data?.error || 'Error desconocido en Google Apps Script.'}`);
    }

    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('[ERR-DRIVE-TIMEOUT-01] Tiempo de espera agotado al conectar con Google Drive.', { cause: err });
    }
    if (String(err?.message || '').includes('[ERR-DRIVE-')) {
      throw err;
    }
    throw new Error(
      `[ERR-DRIVE-NET-01] No se pudo conectar con Google Apps Script (${err?.message || 'error de red'}). Revisa la URL y que el Web App esté publicado como "Cualquier usuario".`,
      { cause: err }
    );
  } finally {
    clearTimeout(timer);
  }
};

/** Prueba la conexión con el Web App y verifica la carpeta raíz en Google Drive. */
export const testDriveBackupConnection = async (config) => {
  return postToAppsScript(
    config.webAppUrl,
    {
      action: 'ping',
      token: String(config.secretToken || '').trim(),
      rootFolderName: String(config.rootFolderName || 'CHECKLIST LOGISTICA TS').trim(),
      rootFolderId: extractDriveFolderId(config.rootFolderId || '')
    },
    25000
  );
};

/** Sube un único PDF en Blob a la carpeta MES/DÍA correspondiente en Google Drive (con 1 reintento). */
export const uploadPdfBlobToDrive = async (
  config,
  { blob, fileName, year, month, day }
) => {
  const pdfBase64 = await blobToBase64(blob);
  const payload = {
    action: 'upload',
    token: String(config.secretToken || '').trim(),
    rootFolderName: String(config.rootFolderName || 'CHECKLIST LOGISTICA TS').trim(),
    rootFolderId: extractDriveFolderId(config.rootFolderId || ''),
    year,
    month,
    day,
    fileName,
    pdfBase64,
    createMissingFolders: config.createMissingFolders !== false,
    skipExistingFiles: config.skipExistingFiles !== false
  };

  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await postToAppsScript(config.webAppUrl, payload, 60000);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      // No reintentar errores de autenticación, URL o carpeta inexistente
      if (
        msg.includes('ERR-DRIVE-AUTH') ||
        msg.includes('ERR-DRIVE-URL') ||
        msg.includes('ERR-DRIVE-ROOT') ||
        msg.includes('ERR-DRIVE-FOLDER')
      ) {
        throw err;
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  throw lastErr;
};

/**
 * Respalda en serie un arreglo de traslados hacia Google Drive,
 * generando el PDF de cada uno y reportando progreso en vivo.
 */
export const backupJobsToDrive = async (
  config,
  jobs,
  {
    buildPDFDoc,
    getJobIdentifier,
    getDStr,
    generateStandardFileName,
    onProgress,
    shouldCancel
  }
) => {
  const summary = {
    total: jobs.length,
    uploaded: 0,
    skipped: 0,
    failed: 0,
    cancelled: false,
    errors: [],
    failedJobs: []
  };

  for (let i = 0; i < jobs.length; i++) {
    if (shouldCancel?.()) {
      summary.cancelled = true;
      break;
    }

    const job = jobs[i];
    const dateParts = getJobBackupDateParts(job);
    const cleanPlate = getJobIdentifier(job);
    const fileName = generateStandardFileName(job, getDStr(job), cleanPlate);
    const targetPath = `${config.rootFolderName || 'CHECKLIST LOGISTICA TS'} / ${dateParts.monthName} / ${dateParts.dayPadded}`;

    onProgress?.({
      current: i + 1,
      total: jobs.length,
      fileName,
      targetPath,
      phase: 'generating',
      uploaded: summary.uploaded,
      skipped: summary.skipped,
      failed: summary.failed
    });

    try {
      const docPDF = await buildPDFDoc(job);
      const blob = docPDF.output('blob');

      onProgress?.({
        current: i + 1,
        total: jobs.length,
        fileName,
        targetPath,
        phase: 'uploading',
        uploaded: summary.uploaded,
        skipped: summary.skipped,
        failed: summary.failed
      });

      const res = await uploadPdfBlobToDrive(config, {
        blob,
        fileName,
        year: dateParts.year,
        month: dateParts.month,
        day: dateParts.day
      });

      if (res?.skipped) {
        summary.skipped++;
      } else {
        summary.uploaded++;
      }

      onProgress?.({
        current: i + 1,
        total: jobs.length,
        fileName,
        targetPath: res?.folderPath || targetPath,
        phase: res?.skipped ? 'skipped' : 'done',
        uploaded: summary.uploaded,
        skipped: summary.skipped,
        failed: summary.failed
      });
    } catch (err) {
      summary.failed++;
      const errorMsg = err?.message || '[ERR-DRIVE-UPLOAD-01] Error subiendo PDF a Google Drive.';
      console.error(`[ERR-DRIVE-UPLOAD-01] Fallo respaldando ${fileName}:`, err);
      summary.errors.push({ fileName, targetPath, error: errorMsg, jobId: job.id });
      summary.failedJobs.push(job);

      onProgress?.({
        current: i + 1,
        total: jobs.length,
        fileName,
        targetPath,
        phase: 'error',
        error: errorMsg,
        uploaded: summary.uploaded,
        skipped: summary.skipped,
        failed: summary.failed
      });
    }
  }

  return summary;
};

/** Genera el código listo para pegar en Google Apps Script (Code.gs). */
export const generateGoogleAppsScriptCode = ({
  rootFolderName = 'CHECKLIST LOGISTICA TS',
  rootFolderId = '',
  secretToken = ''
} = {}) => {
  const safeName = JSON.stringify(String(rootFolderName || 'CHECKLIST LOGISTICA TS').trim());
  const safeId = JSON.stringify(extractDriveFolderId(rootFolderId || ''));
  const safeToken = JSON.stringify(String(secretToken || '').trim());

  return `/**
 * LogisticAPP — Respaldo automático de PDFs en Google Drive
 * Estructura: ${String(rootFolderName || 'CHECKLIST LOGISTICA TS').trim()} / MES / DÍA
 *
 * Pasos de instalación (solo una vez):
 * 1. Abre https://script.google.com con el correo dueño de la carpeta en Drive.
 * 2. Crea un proyecto nuevo, borra el contenido y pega todo este código.
 * 3. Clic en "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web".
 * 4. "Ejecutar como": Yo | "Quién tiene acceso": Cualquier usuario.
 * 5. Autoriza el acceso a Drive, copia la URL /exec y pégala en LogisticAPP.
 */

const CONFIG = {
  ROOT_FOLDER_NAME: ${safeName},
  ROOT_FOLDER_ID: ${safeId}, // Opcional: si lo indicas, busca directamente por ID
  SECRET_TOKEN: ${safeToken}
};

const MONTHS_ES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toUpperCase()
    .replace(/\\s+/g, ' ')
    .trim();
}

function safeEquals(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function getRootFolder(overrideId, overrideName) {
  const id = String(overrideId || CONFIG.ROOT_FOLDER_ID || '').trim();
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (f && !f.isTrashed()) return f;
    } catch (e) {
      throw { code: 'ERR-DRIVE-ROOT-ID-01', message: 'No se encontró o no hay acceso al Folder ID: ' + id };
    }
  }

  const targetName = String(overrideName || CONFIG.ROOT_FOLDER_NAME || '').trim();
  const targetNorm = normalizeText(targetName);
  const iter = DriveApp.getFolders();
  let exactMatch = null;
  while (iter.hasNext()) {
    const folder = iter.next();
    if (folder.isTrashed()) continue;
    const fNorm = normalizeText(folder.getName());
    if (fNorm === targetNorm) {
      exactMatch = folder;
      break;
    }
  }
  if (!exactMatch) {
    throw {
      code: 'ERR-DRIVE-ROOT-01',
      message: 'No se encontró la carpeta "' + targetName + '" en este Google Drive. Verifica el nombre o ingresa su Folder ID.'
    };
  }
  return exactMatch;
}

function listChildFolders(parentFolder) {
  const list = [];
  const iter = parentFolder.getFolders();
  while (iter.hasNext()) {
    const f = iter.next();
    if (!f.isTrashed()) list.push(f);
  }
  return list;
}

function findOrCreateMonthFolder(rootFolder, monthNum, year, createMissing) {
  const monthName = MONTHS_ES[monthNum - 1];
  const monthPad = String(monthNum).padStart(2, '0');
  const yearStr = String(year);
  const children = listChildFolders(rootFolder);

  // Prioridad 1: nombre contiene el mes y el año (ej: "DICIEMBRE 2026" o "12 - DICIEMBRE 2026")
  let match = children.find(function(f) {
    const n = normalizeText(f.getName());
    return n.indexOf(monthName) !== -1 && n.indexOf(yearStr) !== -1;
  });

  // Prioridad 2: coincidencia exacta con el nombre del mes (ej: "DICIEMBRE")
  if (!match) {
    match = children.find(function(f) {
      return normalizeText(f.getName()) === monthName;
    });
  }

  // Prioridad 3: contiene el nombre del mes (ej: "12 DICIEMBRE", "12 - DICIEMBRE", "MES DICIEMBRE")
  if (!match) {
    match = children.find(function(f) {
      const n = normalizeText(f.getName());
      return n.indexOf(monthName) !== -1;
    });
  }

  // Prioridad 4: carpetas numéricas (ej: "12", "12-2026", "2026-12")
  if (!match) {
    const numRe = new RegExp('^(?:' + monthPad + '|' + monthNum + ')(?:[\\\\s._/-]+' + yearStr + ')?$|^' + yearStr + '[\\\\s._/-]+(?:' + monthPad + '|' + monthNum + ')$');
    match = children.find(function(f) {
      return numRe.test(normalizeText(f.getName()));
    });
  }

  if (match) return match;
  if (!createMissing) {
    throw {
      code: 'ERR-DRIVE-FOLDER-MONTH-01',
      message: 'No existe la carpeta del mes "' + monthName + '" dentro de "' + rootFolder.getName() + '".'
    };
  }
  return rootFolder.createFolder(monthName);
}

function findOrCreateDayFolder(monthFolder, dayNum, monthNum, year, createMissing) {
  const dayPad = String(dayNum).padStart(2, '0');
  const dayStr = String(dayNum);
  const monthPad = String(monthNum).padStart(2, '0');
  const monthName = MONTHS_ES[monthNum - 1];
  const children = listChildFolders(monthFolder);

  // Prioridad 1: coincidencia exacta "05" o "5"
  let match = children.find(function(f) {
    const n = normalizeText(f.getName());
    return n === dayPad || n === dayStr;
  });

  // Prioridad 2: prefijo "DIA 05" / "DIA 5"
  if (!match) {
    const diaRe = new RegExp('^DIA\\\\s+0?' + dayStr + '$');
    match = children.find(function(f) {
      return diaRe.test(normalizeText(f.getName()));
    });
  }

  // Prioridad 3: formato fecha al inicio (ej: "05-12-2026", "05/12", "5-12", "05 DICIEMBRE")
  if (!match) {
    const dateRe = new RegExp('^0?' + dayStr + '(?:[\\\\s._/-]+0?' + monthNum + '(?:[\\\\s._/-]+' + year + ')?|\\\\s+' + monthName + '\\\\b)?$');
    match = children.find(function(f) {
      return dateRe.test(normalizeText(f.getName()));
    });
  }

  if (match) return match;
  if (!createMissing) {
    throw {
      code: 'ERR-DRIVE-FOLDER-DAY-01',
      message: 'No existe la carpeta del día "' + dayPad + '" dentro de "' + monthFolder.getName() + '".'
    };
  }
  return monthFolder.createFolder(dayPad);
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'LogisticAPP Drive Backup Web App',
    rootFolderName: CONFIG.ROOT_FOLDER_NAME
  });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (CONFIG.SECRET_TOKEN && !safeEquals(body.token, CONFIG.SECRET_TOKEN)) {
      return jsonResponse({
        ok: false,
        errorCode: 'ERR-DRIVE-AUTH-01',
        error: 'Token secreto inválido. Verifica que coincida con el configurado en LogisticAPP.'
      });
    }

    const action = body.action || 'upload';
    const rootFolder = getRootFolder(body.rootFolderId, body.rootFolderName);

    if (action === 'ping') {
      const monthFolders = listChildFolders(rootFolder)
        .map(function(f) { return f.getName(); })
        .sort();
      return jsonResponse({
        ok: true,
        rootFolderName: rootFolder.getName(),
        rootFolderId: rootFolder.getId(),
        rootFolderUrl: rootFolder.getUrl(),
        monthFoldersCount: monthFolders.length,
        monthFolders: monthFolders.slice(0, 24)
      });
    }

    if (action === 'upload') {
      const year = parseInt(body.year, 10);
      const month = parseInt(body.month, 10);
      const day = parseInt(body.day, 10);
      const fileName = String(body.fileName || '').trim();
      const pdfBase64 = String(body.pdfBase64 || '').trim();

      if (!year || !month || month < 1 || month > 12 || !day || day < 1 || day > 31) {
        return jsonResponse({ ok: false, errorCode: 'ERR-DRIVE-DATE-01', error: 'Fecha inválida para ubicar carpeta.' });
      }
      if (!fileName || !pdfBase64) {
        return jsonResponse({ ok: false, errorCode: 'ERR-DRIVE-PAYLOAD-01', error: 'Falta nombre de archivo o contenido PDF.' });
      }

      const lock = LockService.getScriptLock();
      const gotLock = lock.tryLock(15000);
      try {
        const createMissing = body.createMissingFolders !== false;
        const skipExisting = body.skipExistingFiles !== false;

        const monthFolder = findOrCreateMonthFolder(rootFolder, month, year, createMissing);
        const dayFolder = findOrCreateDayFolder(monthFolder, day, month, year, createMissing);
        const folderPath = rootFolder.getName() + ' / ' + monthFolder.getName() + ' / ' + dayFolder.getName();

        if (skipExisting) {
          const existing = dayFolder.getFilesByName(fileName);
          while (existing.hasNext()) {
            const ef = existing.next();
            if (!ef.isTrashed()) {
              return jsonResponse({
                ok: true,
                skipped: true,
                fileId: ef.getId(),
                fileUrl: ef.getUrl(),
                fileName: fileName,
                folderPath: folderPath
              });
            }
          }
        }

        const decoded = Utilities.base64Decode(pdfBase64);
        const blob = Utilities.newBlob(decoded, 'application/pdf', fileName);
        const created = dayFolder.createFile(blob);

        return jsonResponse({
          ok: true,
          skipped: false,
          fileId: created.getId(),
          fileUrl: created.getUrl(),
          fileName: created.getName(),
          sizeBytes: decoded.length,
          folderPath: folderPath
        });
      } finally {
        if (gotLock) lock.releaseLock();
      }
    }

    return jsonResponse({ ok: false, errorCode: 'ERR-DRIVE-ACTION-01', error: 'Acción no soportada: ' + action });
  } catch (err) {
    const code = (err && err.code) || 'ERR-DRIVE-SCRIPT-01';
    const msg = (err && err.message) || String(err);
    return jsonResponse({ ok: false, errorCode: code, error: msg });
  }
}

/** Opcional: ejecútala una vez desde el editor si deseas verificar permisos de Drive manualmente. */
function probarPermisosDrive() {
  const folder = getRootFolder();
  Logger.log('Carpeta encontrada: ' + folder.getName() + ' (' + folder.getId() + ')');
}
`;
};
