// src/components/ui/DriveBackupProgressModal.jsx
import { FolderUp, CheckCircle2, AlertTriangle, SkipForward, RefreshCw, X } from 'lucide-react';

export default function DriveBackupProgressModal({ state, onCancel, onClose }) {
  if (!state?.open) return null;

  const {
    title = 'Respaldando PDFs en Google Drive',
    subtitle = 'No cierres la aplicación mientras se completan las subidas.',
    current = 0,
    total = 0,
    fileName = '',
    targetPath = '',
    phase = 'generating',
    uploaded = 0,
    skipped = 0,
    failed = 0,
    finished = false,
    cancelled = false,
    errors = []
  } = state;

  const percent = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

  const phaseLabel = finished
    ? cancelled
      ? 'Respaldo detenido por el usuario'
      : failed > 0
        ? 'Respaldo finalizado con observaciones'
        : '¡Respaldo completado con éxito!'
    : phase === 'uploading'
      ? 'Subiendo PDF a Google Drive...'
      : phase === 'skipped'
        ? 'Archivo ya existía en Drive (omitido)'
        : phase === 'done'
          ? 'PDF guardado en Drive'
          : phase === 'error'
            ? 'Error al subir archivo (continuando...)'
            : 'Generando PDF del checklist...';

  return (
    <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center z-[350] p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 ${
              finished
                ? failed > 0 || cancelled
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
                : 'bg-emerald-600'
            }`}
          >
            {finished ? (
              failed > 0 || cancelled ? (
                <AlertTriangle className="w-6 h-6" />
              ) : (
                <CheckCircle2 className="w-6 h-6" />
              )
            ) : (
              <FolderUp className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-black text-slate-800 dark:text-slate-100 truncate">
              {title}
            </h3>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                {!finished && <RefreshCw className="w-3.5 h-3.5 text-emerald-600 animate-spin" />}
                {phaseLabel}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono">
                {current}/{total} ({percent}%)
              </span>
            </div>
            <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  finished && failed > 0 ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.max(percent, total > 0 ? 3 : 0)}%` }}
              />
            </div>
          </div>

          {/* Current file card */}
          {!finished && (fileName || targetPath) && (
            <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                Carpeta destino
              </p>
              <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 break-all">
                {targetPath || 'CHECKLIST LOGISTICA TS'}
              </p>
              {fileName && (
                <p className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 break-all pt-0.5">
                  {fileName}
                </p>
              )}
            </div>
          )}

          {/* Counters */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/50 rounded-xl p-3 text-center">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto mb-1" />
              <p className="text-lg font-black text-emerald-700 dark:text-emerald-300 leading-none">{uploaded}</p>
              <p className="text-[10px] font-bold uppercase text-emerald-600/80 dark:text-emerald-400/80 mt-1">Subidos</p>
            </div>
            <div className="bg-sky-50 dark:bg-sky-900/20 border border-sky-100 dark:border-sky-800/50 rounded-xl p-3 text-center">
              <SkipForward className="w-4 h-4 text-sky-600 dark:text-sky-400 mx-auto mb-1" />
              <p className="text-lg font-black text-sky-700 dark:text-sky-300 leading-none">{skipped}</p>
              <p className="text-[10px] font-bold uppercase text-sky-600/80 dark:text-sky-400/80 mt-1">Ya existían</p>
            </div>
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800/50 rounded-xl p-3 text-center">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 mx-auto mb-1" />
              <p className="text-lg font-black text-red-700 dark:text-red-300 leading-none">{failed}</p>
              <p className="text-[10px] font-bold uppercase text-red-600/80 dark:text-red-400/80 mt-1">Errores</p>
            </div>
          </div>

          {/* Errors list */}
          {errors.length > 0 && (
            <div className="bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl p-3 max-h-36 overflow-y-auto space-y-1.5">
              <p className="text-[11px] font-black uppercase text-red-700 dark:text-red-300">
                Detalle de errores ({errors.length})
              </p>
              {errors.map((e, idx) => (
                <div key={e.jobId || idx} className="text-[11px] leading-snug border-t border-red-100 dark:border-red-900/40 pt-1">
                  <p className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all">{e.fileName}</p>
                  <p className="text-red-600 dark:text-red-400 font-semibold break-words">{e.error}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
          {!finished ? (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1.5 transition-colors"
            >
              <X className="w-3.5 h-3.5" /> Detener al terminar actual
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors"
            >
              Entendido
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
