import { useState } from 'react';
import { Receipt, MoreVertical } from 'lucide-react';
import { getPrtRejectionTimestamp, getPrtDeadlineInfo, getPrtDeadlineBadgeClass, isPrtJobRejected, isPrtJobApproved, parseLocalDateMs } from '../../../utils/helpers';

const getDriverInitials = (nameOrEmail) => {
  const raw = String(nameOrEmail || '').trim();
  if (!raw) return '??';
  const clean = raw.includes('@') ? raw.split('@')[0].replace(/[._-]+/g, ' ') : raw;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
};

export default function HistoryJobCard({ j, ...props }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { jobs, drivers, getJobIdentifier, setSelectedHistoryJob, latestVehiclePhotos, setFullScreenPhoto, auditMode, isAdminView, setEditDateJob, handleSingleRecalculate, processingId, onEditJob, handleDuplicateJob, generatePDF, handleShareWhatsAppPDF, handleDeleteJob, updateDoc, doc, deleteField, db, showConfirm, getRtFinalDestination, LicensePlateBadge, VinPlateBadge, Edit2, MapPin, FileText, Clock, MapIcon, CheckCircle, Repeat, FileDown, Trash2, Share2, cpyWapp, Copy } = props;
  const drv = drivers?.find(d => d.email === j.acceptedByEmail);
  const driverName = drv ? drv.name : (j.checklist?.assignedDriverName || j.acceptedByEmail || 'No registrado');
  const isFailed = j.status === 'failed';
  const ident = getJobIdentifier(j);

  const rtRejStatus = (() => {
    if (j.tripType !== 'revision') return null;
    if (isPrtJobRejected(j)) {
      const rejTs = getPrtRejectionTimestamp(j);
      const cleanPlate = j.plate && j.plate !== 'S/N' ? String(j.plate).trim().toUpperCase() : '';
      const cleanVin = j.vin && j.vin !== 'S/N' ? String(j.vin).trim().toUpperCase() : '';
      const resolvedLater = Array.isArray(jobs) && (cleanPlate || cleanVin) && jobs.some(other => {
        if (!other || other.id === j.id || !isPrtJobApproved(other)) return false;
        const oPlate = other.plate && other.plate !== 'S/N' ? String(other.plate).trim().toUpperCase() : '';
        const oVin = other.vin && other.vin !== 'S/N' ? String(other.vin).trim().toUpperCase() : '';
        const matchesVehicle = (cleanPlate && (oPlate === cleanPlate || oVin === cleanPlate)) || (cleanVin && (oVin === cleanVin || oPlate === cleanVin));
        if (!matchesVehicle) return false;
        const otherTs = parseLocalDateMs(other.completedAt) || parseLocalDateMs(other.createdAt) || 0;
        return otherTs > (rejTs || 0);
      });
      if (resolvedLater) {
        return { resolved: true };
      }
      const deadline = rejTs ? getPrtDeadlineInfo(rejTs) : null;
      return deadline ? { resolved: false, deadline } : null;
    }
    return null;
  })();

  const durationStr = (() => {
    const endTime = j.arrivedDestinationAt || j.completedAt || Date.now();
    const startTime = j.pickedUpAt || j.createdAt || endTime;
    const diffMs = endTime - startTime;
    const diffMins = Math.max(0, Math.floor(diffMs / 60000));
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins} min`;
  })();

  const prtDocHref = j.checklist && (j.checklist.scandocPdf || j.checklist.scandocPdfInbox || j.checklist.scannerLink);
  const historyDocHref = j.guideLink || j.guideUrl || j.docLink || j.docUrl || j.rtLink || j.rtDoc || (j.rtData && j.rtData.link) || j.pdfUrl || j.fileUrl || j.checklist?.guiaDespachoPdf || j.checklist?.guiaDespachoLink;

  return (
    <div
      key={j.id}
      onClick={() => { if (menuOpen) { setMenuOpen(false); return; } setSelectedHistoryJob(j); }}
      className={`bg-white dark:bg-slate-900 p-3.5 rounded-lg shadow-xs border border-slate-200 dark:border-slate-800 flex flex-col justify-between relative hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer ${menuOpen ? 'z-40' : 'z-10'}`}
    >
      {/* Side Status Bar */}
      <div className="absolute inset-0 rounded-lg overflow-hidden pointer-events-none">
        <div className={`absolute top-0 left-0 bottom-0 w-1 ${isFailed ? 'bg-red-600' : 'bg-emerald-600'}`}></div>
      </div>

      {/* Top Bar: Status & Date */}
      <div className="flex justify-between items-center mb-2.5 pl-2 relative z-10">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${isFailed ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-900/50' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60'}`}>
            {isFailed ? 'RECHAZADO' : 'ENTREGADO'}
          </div>
          {j.expenses && j.expenses.length > 0 && (
            <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1">
              <Receipt className="w-3 h-3" /> {j.expenses.length} (${j.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0).toLocaleString('es-CL')})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <p className="text-slate-500 dark:text-slate-400 font-mono font-medium text-[11px]">{new Date(j.completedAt || j.createdAt).toLocaleDateString('es-CL')}</p>
          {isAdminView && auditMode && (
            <button onClick={(e) => { e.stopPropagation(); setEditDateJob(j); }} className="text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 p-1 rounded transition-colors" title="Corregir Fecha">
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Main Info: Photo + Title + Plate + Driver Avatar */}
      <div className="flex items-start mb-2.5 pl-2 gap-2.5 relative">
        {(() => {
          const displayPhoto = j.checklist?.photos?.front || latestVehiclePhotos[ident];
          if (!displayPhoto) return null;
          return (
            <img
              src={displayPhoto}
              alt="Frente"
              onClick={(e) => { e.stopPropagation(); setFullScreenPhoto(displayPhoto); }}
              className="w-10 h-10 rounded-md object-cover border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-80 transition-opacity shrink-0 mt-0.5"
            />
          );
        })()}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 flex-wrap">
            {j.tripType === 'simple' ? (
              <p className="text-xs font-bold uppercase text-slate-900 dark:text-slate-100 leading-tight truncate">{j.description || 'Servicio en Terreno'}</p>
            ) : (
              <p className="text-xs font-bold uppercase text-slate-900 dark:text-slate-100 leading-tight truncate">{j.brand} {j.model}</p>
            )}
          </div>
          {ident !== 'S/N' && (
            <div className="mt-1 transform scale-[0.78] origin-left">
              {j.plate && j.plate !== 'S/N' ? (
                <LicensePlateBadge text={j.plate} />
              ) : (
                <VinPlateBadge vin={j.vin || ident} compact />
              )}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-1 min-w-0">
            <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[9px] font-bold flex items-center justify-center shrink-0">
              {getDriverInitials(driverName)}
            </span>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              <span className="text-slate-700 dark:text-slate-200 font-semibold">{driverName}</span>
              {j.client ? ` · ${j.client}` : ''}
            </p>
          </div>
        </div>
      </div>

      {isFailed && <p className="text-red-600 dark:text-red-400 text-xs mb-2 ml-2 font-medium line-clamp-2">Razón: {j.failedReason}</p>}
      {j.tripType === 'revision' && j.rtData?.isRejection && (
        <div className="mb-2 ml-2 inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider w-fit">
          Por rechazo: {j.rtData.rejectionType === 'mecanico' ? 'Mecánico' : 'Visual'}{j.rtData.rejectionReason ? ` · ${j.rtData.rejectionReason}` : ''}
        </div>
      )}
      {rtRejStatus && (
        <div className={`mb-2 ml-2 inline-flex items-center gap-1.5 border px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider w-fit ${
          rtRejStatus.resolved
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400'
            : getPrtDeadlineBadgeClass(rtRejStatus.deadline.status)
        }`}>
          <Clock className="w-3 h-3 shrink-0" />
          <span>{rtRejStatus.resolved ? 'Re-revisión aprobada posteriormente' : rtRejStatus.deadline.label}</span>
        </div>
      )}

      {/* Ruta a ancho completo + Tira horizontal de métricas */}
      <div className="pl-2 mb-2.5 flex flex-col gap-2">
        <div className="bg-slate-50/90 dark:bg-slate-800/40 rounded-lg border border-slate-200/80 dark:border-slate-800 px-3 py-2">
          <div className="relative pl-5 flex flex-col gap-2">
            <div className="absolute left-[4px] top-[9px] bottom-[9px] w-px bg-slate-300 dark:bg-slate-700 z-10"></div>

            {/* Origin */}
            <div className="relative z-20 flex items-center gap-2">
              <div className="absolute -left-[20px] w-2.5 h-2.5 rounded-full bg-slate-400 dark:bg-slate-500 ring-2 ring-slate-50 dark:ring-slate-900"></div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-tight truncate w-full uppercase">{j.origin || '-'}</span>
            </div>

            {/* Waypoints / PRT */}
            {(j.waypoints?.length > 0 || j.tripType === 'revision') && (
              <div className="relative z-20 flex items-center gap-2">
                <div className="absolute -left-[20px] w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-slate-50 dark:ring-slate-900"></div>
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 leading-tight truncate uppercase w-full">
                  {j.tripType === 'revision' ? (j.destination?.includes('->') ? (j.destination.split('->').length > 2 ? j.destination.split('->')[1].trim() : j.destination.split('->')[0].trim()) : 'PRT') : `${j.waypoints.length} PARADAS`}
                </span>
              </div>
            )}

            {/* Destination */}
            <div className="relative z-20 flex items-center gap-2">
              <div className="absolute -left-[20px] w-2.5 h-2.5 rounded-full bg-blue-600 ring-2 ring-slate-50 dark:ring-slate-900"></div>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 leading-tight truncate w-full uppercase">
                {j.tripType === 'revision' ? getRtFinalDestination(j) : (j.destination || '-')}
              </span>
            </div>
          </div>
        </div>

        {/* Tira horizontal compacta de Tiempo y Distancia */}
        <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/40 px-2.5 py-1.5 rounded-md border border-slate-200/80 dark:border-slate-800 text-[11px]">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">{durationStr}</span>
          </div>
          <div className="h-3 w-px bg-slate-200 dark:bg-slate-700"></div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">{j.drivenDistance || 'Sin km'}</span>
            {isAdminView && auditMode && (
              <button onClick={(e) => { e.stopPropagation(); handleSingleRecalculate(j); }} disabled={processingId === `${j.id}-recalc-km`} className="text-blue-600 dark:text-blue-400 hover:text-blue-700 disabled:opacity-50 p-0.5" title="Recalcular km">
                {processingId === `${j.id}-recalc-km` ? <Clock className="w-3 h-3 animate-spin" /> : <MapIcon className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* AVISO VISUAL DE ACTA YA COMPARTIDA/RENDIDA */}
      {j.sharedCount > 0 && (
        <div className="mb-2.5 ml-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold px-2.5 py-1 rounded-md text-center flex items-center justify-center gap-1.5">
          <CheckCircle className="w-3.5 h-3.5" /> Acta Rendida ({j.sharedCount} {j.sharedCount === 1 ? 'vez' : 'veces'})
        </div>
      )}

      {/* SELECTOR RÁPIDO DE PRT PARA ADMIN */}
      {isAdminView && j.tripType === 'revision' && (j.status === 'completed' || j.status === 'failed') && (
        <div className="mb-2.5 ml-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-md p-2 flex flex-col gap-1.5">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center">Auditar Resultado PRT:</span>
          <div className="flex gap-1">
            <button
              onClick={(e) => { e.stopPropagation(); showConfirm("¿Aprobado Legal?", async () => { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'aprobado', checklist: { ...(j.checklist || {}), rtStatus: 'aprobado' }, status: 'completed', failedReason: deleteField() }); }); }}
              className={`flex-1 py-1.5 rounded text-[10px] font-semibold uppercase transition-colors ${j.prt_result === 'aprobado' || j.checklist?.rtStatus === 'aprobado' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-emerald-600'}`}>Legal</button>
            <button
              onClick={(e) => { e.stopPropagation(); showConfirm("¿Aprobado con Ayuda?", async () => { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'aprobado_ayuda', checklist: { ...(j.checklist || {}), rtStatus: 'aprobado_ayuda' }, status: 'completed', failedReason: deleteField() }); }); }}
              className={`flex-1 py-1.5 rounded text-[10px] font-semibold uppercase transition-colors ${j.prt_result === 'aprobado_ayuda' || j.checklist?.rtStatus === 'aprobado_ayuda' ? 'bg-amber-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-amber-600'}`}>Ayuda</button>
            <button
              onClick={(e) => { e.stopPropagation(); showConfirm("¿Rechazado?", async () => { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'rechazado', prtRejectedAt: j.prtRejectedAt || Date.now(), checklist: { ...(j.checklist || {}), rtStatus: 'rechazado' }, status: 'failed', failedReason: 'Rechazo en Planta PRT (Editado por Admin)' }); }); }}
              className={`flex-1 py-1.5 rounded text-[10px] font-semibold uppercase transition-colors ${j.prt_result === 'rechazado' || j.checklist?.rtStatus === 'rechazado' ? 'bg-red-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-red-600'}`}>Rechazo</button>
          </div>
        </div>
      )}

      {/* Acciones limpias: PDF + WhatsApp + Menú ⋯ */}
      <div className="flex items-center gap-1.5 mt-auto border-t border-slate-100 dark:border-slate-800 pt-2.5 pl-2 relative">
        <button
          onClick={(e) => { e.stopPropagation(); generatePDF(j); }}
          disabled={processingId === `${j.id}-pdf`}
          className="flex-1 py-1.5 px-2.5 flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition-colors border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
          title="Descargar PDF"
        >
          {processingId === `${j.id}-pdf` ? <Clock className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
          <span>PDF</span>
        </button>

        <button
          onClick={(e) => { e.stopPropagation(); handleShareWhatsAppPDF(j); }}
          disabled={processingId === `${j.id}-wapp`}
          className="flex-1 py-1.5 px-2.5 flex items-center justify-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-md transition-colors border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold disabled:opacity-50"
          title="Compartir PDF por WhatsApp"
        >
          {processingId === `${j.id}-wapp` ? <Clock className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
          <span>WhatsApp</span>
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setMenuOpen(prev => !prev); }}
            className="p-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-md transition-colors border border-slate-200 dark:border-slate-700"
            title="Más acciones"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 bottom-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg rounded-lg w-48 z-[999] overflow-hidden text-xs text-slate-700 dark:text-slate-200 divide-y divide-slate-100 dark:divide-slate-800"
            >
              {cpyWapp && (
                <button
                  onClick={() => { cpyWapp(j); setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar Resumen
                </button>
              )}
              {prtDocHref && (
                <a
                  href={prtDocHref}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                >
                  <FileText className="w-3.5 h-3.5" /> Ver Doc. PRT
                </a>
              )}
              {historyDocHref && (
                <a
                  href={historyDocHref}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                >
                  <FileText className="w-3.5 h-3.5" /> Ver Guía / Doc
                </a>
              )}
              {isAdminView && (
                <button
                  onClick={() => { onEditJob(j); setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Edit2 className="w-3.5 h-3.5 text-slate-500" /> Editar Traslado
                </button>
              )}
              {isAdminView && (
                <button
                  onClick={() => { handleDuplicateJob(j); setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Repeat className="w-3.5 h-3.5 text-slate-500" /> Repetir Vehículo
                </button>
              )}
              {isAdminView && (
                <button
                  onClick={() => { handleDeleteJob(j.id); setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 font-semibold flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
