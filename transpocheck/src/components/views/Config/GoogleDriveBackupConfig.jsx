// src/components/views/Config/GoogleDriveBackupConfig.jsx
import { useState, useEffect, useMemo } from 'react';
import {
  FolderUp,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Eye,
  EyeOff,
  Save,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Clock,
  Sparkles,
  KeyRound
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  DEFAULT_DRIVE_CONFIG,
  DRIVE_CONFIG_COLLECTION,
  DRIVE_CONFIG_DOC_ID,
  extractDriveFolderId,
  generateBackupToken,
  generateGoogleAppsScriptCode,
  isValidAppsScriptUrl,
  saveDriveBackupConfig,
  testDriveBackupConnection
} from '../../../utils/googleDriveBackup';
import { copyTextToClipboard } from '../../../utils/helpers';

export default function GoogleDriveBackupConfig({ db, currentUserEmail, showAlert, showConfirm }) {
  const [config, setConfig] = useState({ ...DEFAULT_DRIVE_CONFIG });
  const [loading, setLoading] = useState(() => Boolean(db));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [showToken, setShowToken] = useState(false);
  const [showScriptGuide, setShowScriptGuide] = useState(false);

  useEffect(() => {
    if (!db) return;
    const ref = doc(db, DRIVE_CONFIG_COLLECTION, DRIVE_CONFIG_DOC_ID);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setConfig({ ...DEFAULT_DRIVE_CONFIG, ...snap.data() });
        } else {
          setConfig((prev) => ({
            ...DEFAULT_DRIVE_CONFIG,
            secretToken: prev.secretToken || generateBackupToken()
          }));
        }
        setLoading(false);
      },
      (err) => {
        console.warn('[ERR-DRIVE-CFG-SUB-01]', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db]);

  const generatedScript = useMemo(
    () =>
      generateGoogleAppsScriptCode({
        rootFolderName: config.rootFolderName,
        rootFolderId: config.rootFolderId,
        secretToken: config.secretToken
      }),
    [config.rootFolderName, config.rootFolderId, config.secretToken]
  );

  const handleFieldChange = (field, value) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
    if (testResult) setTestResult(null);
  };

  const handleRegenerateToken = () => {
    showConfirm(
      '⚠️ Al regenerar el token secreto deberás actualizar también la línea SECRET_TOKEN en tu Google Apps Script (e implementar una nueva versión).\n\n¿Deseas generar un nuevo token?',
      () => {
        const nextToken = generateBackupToken();
        setConfig((prev) => ({ ...prev, secretToken: nextToken }));
        setTestResult(null);
        showAlert('🔑 Nuevo token generado. Recuerda guardar los cambios y actualizar tu Apps Script.');
      }
    );
  };

  const handleCopyScript = async () => {
    const ok = await copyTextToClipboard(generatedScript);
    if (ok) {
      showAlert('✅ Código de Google Apps Script copiado al portapapeles.');
    } else {
      showAlert('❌ [ERR-DRIVE-COPY-01] No se pudo copiar el código automáticamente.');
    }
  };

  const handleSave = async () => {
    if (saving || testing) return;

    const trimmedUrl = String(config.webAppUrl || '').trim();
    if (config.enabled && !trimmedUrl) {
      return showAlert('⚠️ [ERR-DRIVE-VAL-01] Debes ingresar la URL del Web App de Google Apps Script antes de activar el respaldo.');
    }
    if (trimmedUrl && !isValidAppsScriptUrl(trimmedUrl)) {
      return showAlert('⚠️ [ERR-DRIVE-VAL-02] La URL no parece válida. Debe comenzar con https://script.google.com/macros/s/ y terminar en /exec.');
    }
    if (!String(config.rootFolderName || '').trim() && !String(config.rootFolderId || '').trim()) {
      return showAlert('⚠️ [ERR-DRIVE-VAL-03] Indica el nombre o el ID de la carpeta raíz en Google Drive.');
    }

    try {
      setSaving(true);
      const tokenToSave = String(config.secretToken || '').trim() || generateBackupToken();
      const saved = await saveDriveBackupConfig(
        db,
        {
          ...config,
          secretToken: tokenToSave,
          rootFolderId: extractDriveFolderId(config.rootFolderId)
        },
        currentUserEmail
      );
      setConfig((prev) => ({ ...prev, ...saved }));
      showAlert('✅ Configuración de respaldo en Google Drive guardada correctamente.');
    } catch (err) {
      console.error('[ERR-DRIVE-CFG-SAVE-02]', err);
      showAlert(`❌ ${err?.message || '[ERR-DRIVE-CFG-SAVE-02] Error al guardar configuración de Drive.'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (testing || saving) return;
    if (!String(config.webAppUrl || '').trim()) {
      return showAlert('⚠️ [ERR-DRIVE-TEST-01] Pega primero la URL del Web App (/exec) de Google Apps Script.');
    }

    try {
      setTesting(true);
      setTestResult(null);
      const res = await testDriveBackupConnection(config);
      setTestResult({ ok: true, data: res });
      showAlert(`✅ Conexión exitosa con "${res.rootFolderName}" (${res.monthFoldersCount || 0} subcarpetas detectadas).`);
    } catch (err) {
      console.error('[ERR-DRIVE-TEST-02]', err);
      setTestResult({ ok: false, error: err?.message || '[ERR-DRIVE-TEST-02] Error de conexión.' });
      showAlert(`❌ ${err?.message || '[ERR-DRIVE-TEST-02] No se pudo conectar con Google Drive.'}`);
    } finally {
      setTesting(false);
    }
  };

  const isConfigured = Boolean(config.webAppUrl && isValidAppsScriptUrl(config.webAppUrl));
  const lastSummary = config.lastBackupSummary;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5 animate-in fade-in duration-300">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 shrink-0">
            <FolderUp className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-black text-slate-800 dark:text-slate-100">
                Respaldo Automático Google Drive
              </h3>
              {config.enabled && isConfigured ? (
                <span className="bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  Activo
                </span>
              ) : isConfigured ? (
                <span className="bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                  Pausado
                </span>
              ) : (
                <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700">
                  Sin configurar
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
              Sube cada PDF automáticamente a <span className="text-slate-700 dark:text-slate-200">{config.rootFolderName || 'CHECKLIST LOGISTICA TS'} / MES / DÍA</span> mediante Google Apps Script.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none shrink-0 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
            {config.enabled ? 'Habilitado' : 'Deshabilitado'}
          </span>
          <div className="relative">
            <input
              type="checkbox"
              className="sr-only"
              checked={Boolean(config.enabled)}
              onChange={(e) => handleFieldChange('enabled', e.target.checked)}
              disabled={loading}
            />
            <div className={`w-10 h-5 rounded-full transition-colors ${config.enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`} />
            <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${config.enabled ? 'translate-x-5' : ''}`} />
          </div>
        </label>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-slate-400 text-xs font-bold gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Cargando configuración de Drive...
        </div>
      ) : (
        <>
          {/* CAMPOS PRINCIPALES */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                URL del Web App de Google Apps Script (/exec)
              </label>
              <input
                type="url"
                value={config.webAppUrl}
                onChange={(e) => handleFieldChange('webAppUrl', e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-sm font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 transition-colors"
                autoComplete="off"
                spellCheck="false"
              />
            </div>

            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Nombre de Carpeta Raíz en Drive
              </label>
              <input
                type="text"
                value={config.rootFolderName}
                onChange={(e) => handleFieldChange('rootFolderName', e.target.value)}
                placeholder="CHECKLIST LOGISTICA TS"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-sm font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                ID o Link de Carpeta Raíz (Opcional)
              </label>
              <input
                type="text"
                value={config.rootFolderId}
                onChange={(e) => handleFieldChange('rootFolderId', e.target.value)}
                onBlur={(e) => handleFieldChange('rootFolderId', extractDriveFolderId(e.target.value))}
                placeholder="Pega la URL o ID si hay carpetas repetidas"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-sm font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 transition-colors"
                autoComplete="off"
                spellCheck="false"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" /> Token Secreto de Seguridad
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={config.secretToken}
                    onChange={(e) => handleFieldChange('secretToken', e.target.value)}
                    placeholder="Token compartido con Google Apps Script"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-sm font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 transition-colors"
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title={showToken ? 'Ocultar token' : 'Mostrar token'}
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleRegenerateToken}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition-colors shrink-0 flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Regenerar
                </button>
              </div>
              <p className="text-[11px] font-medium text-slate-400 mt-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                Solo administradores pueden ver o modificar esta configuración. Protege tu Web App contra subidas no autorizadas.
              </p>
            </div>
          </div>

          {/* OPCIONES */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.backupOnCleanDb !== false}
                onChange={(e) => handleFieldChange('backupOnCleanDb', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
              />
              <div>
                <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">Automático al Limpiar DB</p>
                <p className="text-[10px] font-semibold text-slate-400">Respalda PDFs antes de borrar.</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.skipExistingFiles !== false}
                onChange={(e) => handleFieldChange('skipExistingFiles', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
              />
              <div>
                <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">Omitir Duplicados</p>
                <p className="text-[10px] font-semibold text-slate-400">Si el PDF ya existe, lo salta.</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.createMissingFolders !== false}
                onChange={(e) => handleFieldChange('createMissingFolders', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
              />
              <div>
                <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">Crear Carpetas Faltantes</p>
                <p className="text-[10px] font-semibold text-slate-400">Crea Mes o Día si no existen.</p>
              </div>
            </label>
          </div>

          {/* RESULTADO DE PRUEBA */}
          {testResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-bold flex items-start gap-2.5 ${
                testResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 min-w-0">
                {testResult.ok ? (
                  <>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>Carpeta conectada: <strong>{testResult.data.rootFolderName}</strong></span>
                      {testResult.data.rootFolderUrl && (
                        <a
                          href={testResult.data.rootFolderUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 underline"
                        >
                          Abrir en Drive <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <p className="font-semibold opacity-90">
                      Subcarpetas de mes detectadas ({testResult.data.monthFoldersCount || 0}):{' '}
                      {testResult.data.monthFolders?.length
                        ? testResult.data.monthFolders.join(', ')
                        : 'Ninguna aún (se crearán automáticamente si activaste la opción).'}
                    </p>
                  </>
                ) : (
                  <p className="break-words">{testResult.error}</p>
                )}
              </div>
            </div>
          )}

          {/* BOTONES DE ACCIÓN */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || testing}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md shadow-emerald-500/20 transition-all active:scale-95 disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Guardando...' : 'Guardar Configuración'}</span>
            </button>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition-all active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-emerald-600 ${testing ? 'animate-spin' : ''}`} />
              <span>{testing ? 'Probando...' : 'Probar Conexión'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowScriptGuide((v) => !v)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-xs font-extrabold transition-all ml-auto"
            >
              <span>Guía y Código Apps Script</span>
              {showScriptGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {/* GUÍA + CÓDIGO APPS SCRIPT */}
          {showScriptGuide && (
            <div className="bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 animate-in fade-in duration-200">
              <div className="space-y-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <p className="font-black text-slate-800 dark:text-slate-100 text-sm">
                  Instalación única en Google Drive (2 minutos)
                </p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    Inicia sesión con el correo dueño de la carpeta <strong>{config.rootFolderName || 'CHECKLIST LOGISTICA TS'}</strong> y abre{' '}
                    <a href="https://script.google.com/home/start" target="_blank" rel="noreferrer" className="text-blue-600 dark:text-blue-400 underline font-bold inline-flex items-center gap-0.5">
                      script.google.com <ExternalLink className="w-3 h-3" />
                    </a>.
                  </li>
                  <li>
                    Haz clic en <strong>Nuevo proyecto</strong>, borra el código de ejemplo y pega el código de abajo (ya incluye tu carpeta y token).
                  </li>
                  <li>
                    Ve a <strong>Implementar → Nueva implementación</strong>, elige tipo <strong>Aplicación web</strong>, selecciona:<br />
                    <span className="ml-5 inline-block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded mt-1">
                      Ejecutar como: <strong>Yo</strong> &nbsp;|&nbsp; Quién tiene acceso: <strong>Cualquier usuario</strong>
                    </span>
                  </li>
                  <li>
                    Autoriza los permisos de Drive (si aparece "Google no ha verificado esta app", pulsa <em>Configuración avanzada → Ir al proyecto</em>), copia la <strong>URL de aplicación web (/exec)</strong>, pégala arriba, guarda y pulsa <strong>Probar Conexión</strong>.
                  </li>
                </ol>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                    Código listo para pegar (Code.gs)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-extrabold hover:opacity-90 transition-opacity"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar Código
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 text-emerald-300 p-3 text-[11px] font-mono leading-relaxed border border-slate-800">
                  {generatedScript}
                </pre>
              </div>
            </div>
          )}

          {/* PIE CON ÚLTIMO RESPALDO */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pt-2 text-[11px] font-bold text-slate-400 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {config.lastBackupAt
                  ? `Último respaldo Drive: ${new Date(config.lastBackupAt).toLocaleString('es-CL')}`
                  : 'Aún no se han realizado respaldos automáticos a Google Drive.'}
              </span>
            </div>

            {lastSummary && (
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {lastSummary.uploaded || 0} subidos · {lastSummary.skipped || 0} ya existían
                  {(lastSummary.failed || 0) > 0 ? ` · ${lastSummary.failed} con error` : ''}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
