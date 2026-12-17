import { useState } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Search, ShieldCheck, User, MapPin, Camera, X, AlertTriangle, FileText, Clock, Activity, CheckSquare, Check, Wrench } from 'lucide-react';
import LicensePlateBadge from '../ui/LicensePlateBadge';
import VehicleShapeIcon from '../ui/VehicleShapeIcon';
import { getLatestPrtRejectionForVehicle, getPrtRejectionTimestamp, getPrtDeadlineInfo, getPrtDeadlineBadgeClass, isPrtJobRejected } from '../../utils/helpers';

export default function VehicleHistoryView({ db, showAlert }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [fullScreenImage, setFullScreenImage] = useState(null);

  const handleSearch = async (e) => {
    e.preventDefault();
    const term = searchTerm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!term) return;

    setSearchTerm(term); // Actualiza el input visualmente
    setIsSearching(true);
    setHasSearched(true);
    
    try {
      // Buscar por Patente
      const qPlate = query(collection(db, 'transport_jobs'), where('plate', '==', term));
      const snapPlate = await getDocs(qPlate);
      
      // Buscar por VIN (Chasis)
      const qVin = query(collection(db, 'transport_jobs'), where('vin', '==', term));
      const snapVin = await getDocs(qVin);

      const combined = [];
      const seenIds = new Set();

      const processDoc = (docSnap) => {
        if (!seenIds.has(docSnap.id)) {
          seenIds.add(docSnap.id);
          combined.push({ id: docSnap.id, ...docSnap.data() });
        }
      };

      snapPlate.forEach(processDoc);
      snapVin.forEach(processDoc);

      // Ordenar resultados desde el más reciente al más antiguo
      combined.sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0));

      setResults(combined);
    } catch (error) {
      console.error("Error buscando historial:", error);
      showAlert("Ocurrió un error al buscar en la base de datos histórica.");
    } finally {
      setIsSearching(false);
    }
  };

  const renderGallery = (photos, docsPhotos) => {
    const combinedPhotos = { ...(photos || {}), ...(docsPhotos || {}) };
    if (!photos && !docsPhotos) return <p className="text-xs text-slate-400 font-bold italic mt-2">Sin registro fotográfico.</p>;
    
    // Filtrar solo las fotos que realmente se subieron y tienen una URL
    const validPhotos = Object.entries(combinedPhotos).filter(([, v]) => v && typeof v === 'string' && v.startsWith('http'));
    
    if (validPhotos.length === 0) return <p className="text-xs text-slate-400 font-bold italic mt-2">Sin registro fotográfico.</p>;

    const labels = { 
      front: 'Frente', back: 'Atrás', left: 'Lat. Piloto', right: 'Lat. Copiloto', 
      dashboard: 'Tablero', tire: 'Repuesto', interior_front: 'Int. Adelante', interior_back: 'Int. Atrás',
      permiso: 'Permiso Circ.', soap: 'Seguro SOAP', revTecnica: 'Rev. Técnica', gases: 'Gases'
    };

    return (
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 mt-4">
        {validPhotos.map(([key, url]) => (
          <div key={key} onClick={() => setFullScreenImage(url)} className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-80 transition-opacity shadow-sm group">
            <img src={url} alt={`Evidencia ${key}`} className="w-full h-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 bg-slate-950/85 p-2 pt-4">
              <p className="text-[9px] text-white font-black uppercase text-center truncate tracking-wider">
                {labels[key] || key.replace('det', 'Daño ')}
              </p>
            </div>
            <div className="absolute inset-0 bg-blue-500/0 group-hover:bg-blue-500/20 transition-colors flex items-center justify-center">
               <Camera className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-md"/>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Encabezado y Buscador */}
      <div className="bg-slate-800 rounded-xl p-6 shadow-md relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
           <ShieldCheck className="w-48 h-48 text-white transform rotate-12" />
        </div>
        
        <div className="relative z-10">
          <h2 className="text-2xl font-black text-white flex items-center gap-2 mb-2">
            <ShieldCheck className="w-7 h-7 text-blue-400" /> Peritaje de Siniestros
          </h2>
          <p className="text-slate-300 text-sm font-bold mb-6 max-w-lg">
            Busca cualquier patente o VIN en el historial completo de la empresa. Encuentra fotos y observaciones para defenderte ante reclamos de clientes.
          </p>

          <form onSubmit={handleSearch} className="flex gap-2 max-w-xl">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Search className="w-5 h-5 text-slate-400" />
              </div>
              <input 
                type="text" 
                value={searchTerm} 
                onChange={(e) => setSearchTerm(e.target.value)} 
                placeholder="Ingresa Patente o VIN..." 
                className="w-full pl-11 pr-4 py-4 bg-white dark:bg-slate-900 border-2 border-transparent rounded-xl text-sm font-black uppercase text-slate-800 dark:text-slate-200 outline-none focus:border-blue-400 shadow-inner transition-colors"
                required
              />
            </div>
            <button type="submit" disabled={isSearching} className="bg-blue-500 hover:bg-blue-400 text-white px-6 py-4 rounded-xl font-black text-sm transition-colors shadow-lg disabled:opacity-50 flex items-center gap-2">
              {isSearching ? <><Clock className="w-5 h-5 animate-spin" /> Buscando...</> : 'Buscar'}
            </button>
          </form>
        </div>
      </div>

      {/* Resultados */}
      {hasSearched && !isSearching && results.length === 0 && (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-700 text-center shadow-sm">
          <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
          <h3 className="text-lg font-black text-slate-800 dark:text-slate-200">Sin Resultados</h3>
          <p className="text-slate-500 dark:text-slate-400 font-bold text-sm mt-1">No se encontró ningún traslado histórico para la patente/VIN: <span className="text-slate-800 dark:text-slate-200 uppercase">{searchTerm}</span></p>
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-6">
          {/* ALERTA DE PLAZO 15 DÍAS PRT SI EL ÚLTIMO TRÁMITE FUE RECHAZADO */}
          {(() => {
            const latestRej = getLatestPrtRejectionForVehicle(results, { plate: results[0]?.plate, vin: results[0]?.vin });
            if (!latestRej || latestRej.resolvedByJob) return null;
            const deadline = getPrtDeadlineInfo(latestRej.rejectionAt);
            if (!deadline) return null;
            const rejMotivo = latestRej.job?.checklist?.rtRejectReason || latestRej.job?.prt_reason || latestRej.job?.failedReason;
            return (
              <div className={`p-4 rounded-xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${getPrtDeadlineBadgeClass(deadline.status)}`}>
                <div className="space-y-1">
                  <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-4 h-4 shrink-0" /> Control de Plazo PRT (15 Días tras Rechazo)
                  </p>
                  <p className="text-sm font-bold">{deadline.label}</p>
                  {rejMotivo && (
                    <p className="text-xs font-semibold opacity-90">Motivo registrado: {rejMotivo}</p>
                  )}
                </div>
                <div className="text-xs font-mono font-bold bg-white/70 dark:bg-slate-900/70 px-3 py-2 rounded-lg border border-current/20 shrink-0">
                  <div>Rechazo: {deadline.rejectionDateStr}</div>
                  <div>Vence: {deadline.deadlineDateStr}</div>
                </div>
              </div>
            );
          })()}
          
          {/* MAPA DE CALOR HISTÓRICO */}
          {(() => {
            const allPins = [];
            const vehicleType = results[0]?.vehicleType || results[0]?.type || 'auto';
            
            results.forEach(job => {
              if (job.checklist?.detailPins && Array.isArray(job.checklist.detailPins)) {
                allPins.push(...job.checklist.detailPins);
              }
            });

            if (allPins.length === 0) return null;

            return (
              <div className="bg-white dark:bg-slate-900 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
                <h3 className="font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-2 mb-4">
                  <Activity className="w-5 h-5 text-red-500" /> Mapa de Calor de Daños ({allPins.length} incidentes históricos)
                </h3>
                <div className="relative w-full max-w-xs mx-auto aspect-[1/2] bg-slate-100 dark:bg-slate-800 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-4">
                  <div className="relative w-full h-full pointer-events-none">
                    <VehicleShapeIcon type={vehicleType} />
                    {allPins.map((pin, i) => (
                      <div 
                        key={i} 
                        className="absolute w-8 h-8 -ml-4 -mt-4 bg-red-500 rounded-full opacity-40 mix-blend-multiply dark:mix-blend-screen"
                        style={{ 
                          left: `${pin.x}%`, 
                          top: `${pin.y}%`, 
                          opacity: 0.6 // Opacidad acumulativa, se superponen y se vuelven más intensos
                        }}
                      />
                    ))}
                    {/* Renderizamos los puntos centrales también para mayor precisión visual */}
                    {allPins.map((pin, i) => (
                      <div 
                        key={`core-${i}`} 
                        className="absolute w-2 h-2 -ml-1 -mt-1 bg-red-600 dark:bg-red-400 rounded-full"
                        style={{ 
                          left: `${pin.x}%`, 
                          top: `${pin.y}%`
                        }}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-center text-xs font-bold text-slate-500 mt-4">
                  Las zonas más rojas indican áreas con daños recurrentes reportados por distintos conductores a lo largo del tiempo.
                </p>
              </div>
            );
          })()}

          <h3 className="font-extrabold text-slate-700 dark:text-slate-300 ml-2 mt-8">Línea de Tiempo del Vehículo ({results.length} traslados)</h3>
          
          <div className="relative border-l-4 border-slate-200 dark:border-slate-700 ml-4 space-y-8 pb-8">
            {results.map((job, index) => {
              const dateStr = new Date(job.completedAt || job.createdAt).toLocaleDateString('es-CL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
              const driverName = job.assignedDrivers?.[0]?.name || job.checklist?.assignedDriverName || job.acceptedByEmail || 'Conductor desconocido';

              return (
                <div key={job.id} className="relative pl-6 sm:pl-8">
                  {/* Pin de la línea de tiempo */}
                  <div className={`absolute -left-[14px] top-5 w-6 h-6 rounded-full border-4 border-slate-50 shadow-sm flex items-center justify-center ${index === 0 ? 'bg-blue-500' : 'bg-slate-400'}`}>
                    <div className="w-1.5 h-1.5 bg-white dark:bg-slate-900 rounded-full"></div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden hover:shadow-md transition-shadow">
                    
                    {/* Cabecera del Acta */}
                    <div className="bg-slate-50 dark:bg-slate-900 p-4 sm:p-5 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{dateStr}</p>
                        <div className="flex flex-col items-start gap-1 mb-2">
                          <div className="shrink-0"><LicensePlateBadge text={job.plate || job.vin} /></div>
                          <h4 className="text-lg font-black text-slate-800 dark:text-slate-200 truncate">{job.brand} {job.model}</h4>
                        </div>
                        <div className="flex items-center gap-1 flex-wrap text-sm font-bold text-slate-500 dark:text-slate-400 mt-1">
                           <MapPin className="w-4 h-4 text-slate-400 shrink-0"/> 
                           <span className="text-slate-700 dark:text-slate-300">{job.origin}</span>
                           {(job.destination || job.tripType !== 'simple') && (
                              <>
                                <span className="text-slate-300 font-black mx-1">-</span>
                                {job.waypoints && job.waypoints.length > 0 && (
                                   <span className="text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800/50 text-xs">+{job.waypoints.length} paradas</span>
                                )}
                                {job.waypoints && job.waypoints.length > 0 && <span className="text-slate-300 font-black mx-1">-</span>}
                                <span className="text-blue-600 dark:text-blue-400">{job.tripType === 'revision' ? 'PRT' : job.destination}</span>
                              </>
                           )}
                        </div>
                      </div>
                      <div className="text-left sm:text-right bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm shrink-0">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Responsable del Traslado</p>
                        <p className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center sm:justify-end gap-1.5"><User className="w-4 h-4"/> {driverName}</p>
                      </div>
                    </div>

                    {/* Cuerpo del Peritaje */}
                    <div className="p-4 sm:p-5 space-y-5">
                      {job.tripType === 'revision' && (job.rtData?.isRejection || isPrtJobRejected(job)) && (() => {
                        const rejTs = getPrtRejectionTimestamp(job);
                        const dl = rejTs ? getPrtDeadlineInfo(rejTs) : null;
                        return (
                          <div className={`p-3 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${dl ? getPrtDeadlineBadgeClass(dl.status) : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300'}`}>
                            <span>
                              {job.rtData?.isRejection
                                ? `Va por rechazo: ${job.rtData.rejectionType === 'mecanico' ? 'Mecánico' : 'Visual'}${job.rtData.rejectionReason ? ` (${job.rtData.rejectionReason})` : ''}`
                                : `Rechazo en PRT${(job.checklist?.rtRejectReason || job.prt_reason) ? `: ${job.checklist?.rtRejectReason || job.prt_reason}` : ''}`}
                            </span>
                            {dl && <span className="font-mono">{dl.label}</span>}
                          </div>
                        );
                      })()}
                      
                      {/* Observaciones (Lo más importante para siniestros) */}
                      <div>
                        <h5 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest flex items-center gap-1.5 mb-2"><FileText className="w-4 h-4 text-amber-500"/> Observaciones del Conductor</h5>
                        <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800/50 p-3.5 rounded-xl text-sm font-bold text-amber-900 dark:text-amber-300 italic">
                          "{job.checklist?.observations || 'Sin observaciones registradas al momento del retiro.'}"
                        </div>
                      </div>

                      {/* Equipamiento Verificado */}
                      {(job.checklist?.equipment || job.checklist?.hasEquipment) && (
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <h5 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest flex items-center gap-1.5">
                              <CheckSquare className="w-4 h-4 text-amber-500" /> Equipamiento Verificado
                            </h5>
                            {(() => {
                              const eq = job.checklist?.equipment || {};
                              const verifiedCount = Object.values(eq).filter(Boolean).length;
                              const totalCount = Object.keys(eq).length;
                              if (!totalCount) return null;
                              return (
                                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                                  {verifiedCount} de {totalCount} presentes
                                </span>
                              );
                            })()}
                          </div>

                          {(() => {
                            const eq = job.checklist?.equipment || {};
                            const entries = Object.entries(eq);
                            if (entries.length === 0) {
                              return <p className="text-xs text-slate-400 font-bold italic">Sin registro detallado de equipamiento.</p>;
                            }
                            return (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {entries.map(([item, isChecked]) => (
                                  <div
                                    key={item}
                                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                                      isChecked
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 opacity-60'
                                    }`}
                                  >
                                    <div
                                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                        isChecked ? 'bg-emerald-500 text-white' : 'border border-slate-300 dark:border-slate-600'
                                      }`}
                                    >
                                      {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                    </div>
                                    <span className="truncate">{item}</span>
                                  </div>
                                ))}
                              </div>
                            );
                          })()}

                          {job.checklist?.equipmentDetails && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium italic mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1">
                              <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              <span className="font-bold not-italic text-slate-700 dark:text-slate-300">Detalle: </span>
                              "{job.checklist.equipmentDetails}"
                            </p>
                          )}
                        </div>
                      )}

                      {/* Comentarios del Cliente (Receptor) */}
                      {job.checklist?.clientComments && (
                        <div>
                          <h5 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest flex items-center gap-1.5 mb-2"><FileText className="w-4 h-4 text-blue-500"/> Comentarios del Receptor</h5>
                          <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/50 p-3.5 rounded-xl text-sm font-bold text-blue-900 dark:text-blue-300 italic">
                            "{job.checklist.clientComments}"
                          </div>
                        </div>
                      )}

                      {/* Galería de Fotos */}
                      <div>
                        <h5 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest flex items-center gap-1.5 mb-1"><Camera className="w-4 h-4 text-slate-500 dark:text-slate-400"/> Evidencia Fotográfica</h5>
                        {renderGallery(job.checklist?.photos, job.checklist?.docsPhotos)}
                      </div>

                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal de Imagen a Pantalla Completa */}
      {fullScreenImage && (
        <div className="fixed inset-0 bg-slate-900/95 z-[9999] flex items-center justify-center p-4 cursor-zoom-out animate-in fade-in duration-200" onClick={() => setFullScreenImage(null)}>
          <button onClick={() => setFullScreenImage(null)} className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 p-2 rounded-full text-slate-800 dark:text-white transition-colors shadow-lg">
            <X className="w-6 h-6" />
          </button>
          <img src={fullScreenImage} alt="Evidencia Ampliada" className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-lg" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

    </div>
  );
}