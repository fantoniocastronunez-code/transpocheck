import React from 'react';
import { Camera, CheckCircle, RotateCw, X, AlertTriangle } from 'lucide-react';
import { useChecklist } from '../ChecklistContext';
import { VehicleCroquis } from '../components/VehicleCroquis';
import { resizeImage, rotateImage90Degrees, hasSplitLateralPhotos } from '../../../../utils/helpers';

export const StepPhotos = ({ openCamera }) => {
  const { job, formData, setF, setFormData, uploadImageToStorage, showAlert, saveDraftToIndexedDB, persistStoragePhoto } = useChecklist();

  const handlePic = async (eOrFile, id) => {
    const f = eOrFile.target ? eOrFile.target.files[0] : eOrFile;
    if (!f) return;
    try {
      const dataUrl = await resizeImage(f, 1024, 0.6);

      setFormData(prev => {
        const newData = { ...prev, photos: { ...prev.photos, [id]: dataUrl } };
        if (prev.pendingPin && prev.pendingPin.id === id) {
          newData.detailPins = [...(prev.detailPins || []), prev.pendingPin];
          newData.pendingPin = null;
        }
        if (saveDraftToIndexedDB) saveDraftToIndexedDB(newData);
        return newData;
      });

      if (job?.id !== 'NEW_QUICK_JOB' && uploadImageToStorage) {
        const storageUrl = await uploadImageToStorage(
          dataUrl,
          `checklists/${job.id}`,
          `photo_${id}_${Date.now()}.jpg`
        );
        if (storageUrl) {
          setFormData(prev => {
            const updated = {
              ...prev,
              photos: { ...prev.photos, [id]: storageUrl }
            };
            if (saveDraftToIndexedDB) saveDraftToIndexedDB(updated);
            return updated;
          });
          if (persistStoragePhoto) {
            persistStoragePhoto('photos', id, storageUrl);
          }
        }
      }
    } catch (err) {
      console.error("[ERR-PHOTO-PROCESS-01] Error al procesar la foto:", err);
      showAlert("Error al procesar la foto. Intenta con una imagen más pequeña. [ERR-PHOTO-PROCESS-01]");
    }
  };

  const triggerCamera = (id, label, enableAnnotation = false) => {
    if (openCamera) {
      openCamera(label, f => handlePic(f, id), enableAnnotation);
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.capture = 'environment';
      input.onchange = (e) => handlePic(e, id);
      input.click();
    }
  };

  const handlePhotoClick = (id, label, enableAnnotation = false) => {
    if (formData.photos[id]) {
      const evt = new CustomEvent('openFullScreenImage', { detail: { url: formData.photos[id], id, label }});
      window.dispatchEvent(evt);
    } else {
      triggerCamera(id, label, enableAnnotation);
    }
  };

  const handleRotateInline = async (id) => {
    const currentUrl = formData.photos[id];
    if (!currentUrl) return;
    try {
      const rotated = await rotateImage90Degrees(currentUrl);
      const evt = new CustomEvent('rotateImage', { detail: { id, url: rotated } });
      window.dispatchEvent(evt);
    } catch (err) {
      console.error("[ERR-PHOTO-ROTATE-INLINE] Error al rotar imagen:", err);
    }
  };

  React.useEffect(() => {
    const handleDelete = (e) => {
      const { id } = e.detail;
      setFormData(prev => {
        const updated = {
          ...prev,
          photos: { ...prev.photos, [id]: false },
          detailPins: (prev.detailPins || []).filter(p => p.id !== id)
        };
        if (saveDraftToIndexedDB) saveDraftToIndexedDB(updated);
        return updated;
      });
      if (persistStoragePhoto) persistStoragePhoto('photos', id, false);
    };

    const handleRetake = (e) => {
      const { id, label } = e.detail;
      const isDetail = typeof id === 'string' && id.startsWith('det');

      // 1. Limpiar foto previa
      setFormData(prev => ({
        ...prev,
        photos: { ...prev.photos, [id]: false }
      }));

      // 2. Abrir inmediatamente la cámara sin verificar si ya existía
      setTimeout(() => {
        triggerCamera(id, label || 'Fotografiar', isDetail);
      }, 150);
    };

    const handleRotate = async (e) => {
      const { id, url: newUrl } = e.detail;
      if (!id || !newUrl) return;

      setFormData(prev => {
        const updated = {
          ...prev,
          photos: { ...prev.photos, [id]: newUrl }
        };
        if (saveDraftToIndexedDB) saveDraftToIndexedDB(updated);
        return updated;
      });

      if (job?.id && job.id !== 'NEW_QUICK_JOB' && uploadImageToStorage) {
        try {
          const storageUrl = await uploadImageToStorage(
            newUrl,
            `checklists/${job.id}`,
            `photo_${id}_${Date.now()}.jpg`
          );
          if (storageUrl) {
            setFormData(prev => {
              const updated = {
                ...prev,
                photos: { ...prev.photos, [id]: storageUrl }
              };
              if (saveDraftToIndexedDB) saveDraftToIndexedDB(updated);
              return updated;
            });
            if (persistStoragePhoto) {
              persistStoragePhoto('photos', id, storageUrl);
            }
          }
        } catch (upErr) {
          console.warn("[ERR-PHOTO-ROTATE-UPLOAD] Falló subir foto rotada a Storage:", upErr);
        }
      }
    };

    window.addEventListener('deleteImage', handleDelete);
    window.addEventListener('retakeImage', handleRetake);
    window.addEventListener('rotateImage', handleRotate);

    return () => {
      window.removeEventListener('deleteImage', handleDelete);
      window.removeEventListener('retakeImage', handleRetake);
      window.removeEventListener('rotateImage', handleRotate);
    };
  }, [setFormData, openCamera, job, uploadImageToStorage]);


  const isSplitLaterals = hasSplitLateralPhotos(formData.vehicleType);
  const corePhotoSlots = isSplitLaterals
    ? [
        { id: 'front', label: 'FRENTE' },
        { id: 'left_cab', label: 'LAT. CABINA (PILOTO)' },
        { id: 'left_body', label: 'LAT. CARROC. (PILOTO)' },
        { id: 'back', label: 'ATRÁS' },
        { id: 'right_body', label: 'LAT. CARROC. (COPILOTO)' },
        { id: 'right_cab', label: 'LAT. CABINA (COPILOTO)' },
        { id: 'interior_front', label: 'INT. ADELANTE' }
      ]
    : [
        { id: 'front', label: 'FRENTE' },
        { id: 'left', label: 'LATERAL PILOTO' },
        { id: 'back', label: 'ATRÁS' },
        { id: 'right', label: 'LATERAL COPILOTO' },
        { id: 'interior_front', label: 'INT. ADELANTE' }
      ];

  const takenCoreCount = corePhotoSlots.filter(s => Boolean(formData.photos?.[s.id])).length;
  const nextMissingSlot = corePhotoSlots.find(s => !formData.photos?.[s.id]);
  const detailPins = formData.detailPins || [];

  const handleRemoveDetailPin = (pinId) => {
    setFormData(prev => {
      const updated = {
        ...prev,
        photos: { ...(prev.photos || {}), [pinId]: false },
        detailPins: (prev.detailPins || []).filter(p => p.id !== pinId)
      };
      if (saveDraftToIndexedDB) saveDraftToIndexedDB(updated);
      return updated;
    });
    if (persistStoragePhoto) persistStoragePhoto('photos', pinId, false);
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150 pt-3 pb-4">

      {/* Barra de progreso de fotos + Captura rápida guiada */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              Fotos Base del Vehículo
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {takenCoreCount} de {corePhotoSlots.length} tomadas{detailPins.length > 0 ? ` · ${detailPins.length} daño${detailPins.length > 1 ? 's' : ''}` : ''}
            </p>
          </div>
          {nextMissingSlot ? (
            <button
              type="button"
              onClick={() => handlePhotoClick(nextMissingSlot.id, nextMissingSlot.label)}
              className="shrink-0 bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="truncate max-w-[130px]">{nextMissingSlot.label}</span>
            </button>
          ) : (
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
              <CheckCircle className="w-3.5 h-3.5" /> Completas
            </span>
          )}
        </div>
        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${takenCoreCount === corePhotoSlots.length ? 'bg-emerald-500' : 'bg-blue-600'}`}
            style={{ width: `${Math.round((takenCoreCount / corePhotoSlots.length) * 100)}%` }}
          />
        </div>
      </div>

      {/* Vehiculo Sucio Checkbox */}
      <div>
        <label className="flex items-start gap-3 cursor-pointer group bg-amber-50 dark:bg-amber-950/30 p-3 rounded-lg border border-amber-200 dark:border-amber-800/50 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors">
          <div className="relative flex items-center justify-center mt-0.5">
            <input 
              type="checkbox" 
              checked={formData.isDirtyVehicle || false}
              onChange={e => setF('isDirtyVehicle', e.target.checked)}
              className="appearance-none w-5 h-5 border border-amber-400 dark:border-amber-700 rounded-md checked:bg-amber-600 checked:border-amber-600 transition-colors cursor-pointer"
            />
            {formData.isDirtyVehicle && <CheckCircle className="w-3.5 h-3.5 text-white absolute pointer-events-none" />}
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-300">Vehículo sucio</span>
            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400/90 mt-0.5 leading-tight">Al marcar esto aceptas que puede incluir rayas, piquetes o daños que no se muestren en las fotos.</span>
          </div>
        </label>
      </div>

      {/* Header y Selector de Vehículo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 shadow-xs">
        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider shrink-0">
          Croquis Pericial de Daños
        </h3>
        <select 
          value={formData.vehicleType || 'auto'} 
          onChange={e => setF('vehicleType', e.target.value)} 
          className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-semibold px-3 py-2 rounded-lg outline-none text-slate-800 dark:text-slate-200 cursor-pointer sm:w-52 focus:border-blue-600 transition-colors"
        >
          <option value="auto">Auto / SUV</option>
          <option value="camioneta">Camioneta</option>
          <option value="furgon_pequeno">Furgón Peq.</option>
          <option value="furgon_grande">Furgón Grande</option>
          <option value="camion">Camión Simple</option>
          <option value="camion_doble">Camión Doble Cab.</option>
          <option value="camion_2ejes">Camión (2 Ejes)</option>
          <option value="camion_3ejes">Camión (3 Ejes)</option>
          <option value="camion_8x4">Camión Rígido (8x4)</option>
          <option value="carro_arrastre">Carro Arrastre</option>
          <option value="maquinaria">Maquinaria</option>
        </select>
      </div>

      {/* Contenedor Interactivo Principal */}
      <div className="relative w-full max-w-[360px] mx-auto mt-2 mb-0 flex justify-center items-center">
        
        {/* El Croquis Extraído */}
        <VehicleCroquis handlePhotoClick={handlePhotoClick} />

      </div>

      {/* Tira resumen de pines de daño marcados */}
      {detailPins.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 rounded-lg p-3 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-red-700 dark:text-red-400 uppercase tracking-wider flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Daños Marcados ({detailPins.length})
            </span>
            <span className="text-[10px] text-slate-400">Toca una foto para ampliar</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {detailPins.map((pin, idx) => {
              const src = formData.photos?.[pin.id];
              return (
                <div key={pin.id} className="relative w-16 h-16 rounded-lg border border-red-200 dark:border-red-800/60 bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePhotoClick(pin.id, `Detalle Daño #${idx + 1}`, true)}
                    className="w-full h-full flex items-center justify-center cursor-pointer"
                  >
                    {src ? (
                      <img src={src} alt={`Daño ${idx + 1}`} className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-4 h-4 text-slate-400" />
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-slate-950/75 text-white text-[9px] font-mono font-bold text-center py-0.5">
                      #{idx + 1}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleRemoveDetailPin(pin.id); }}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-700"
                    title="Eliminar daño"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Otras Fotos (Extras) */}
      <div className="grid grid-cols-2 gap-3 mt-0 pt-4 border-t border-slate-200 dark:border-slate-800">
        {(() => {
          const extraPhotos = [
            { id: 'tire', l: 'Repuesto' }, 
            { id: 'interior_front', l: 'Int. Adelante' }, 
            { id: 'interior_back', l: 'Int. Atrás' }
          ];
          
          if (formData.client && formData.client.toLowerCase().includes('kovacs')) {
            extraPhotos.unshift({ id: 'vin', l: 'Número VIN (Oblig.)' });
          }
          
          return extraPhotos.map(p => (
            <div 
              key={p.id} 
              className={`w-full h-14 rounded-lg border flex items-center justify-between px-3 cursor-pointer relative overflow-hidden bg-white dark:bg-slate-900 transition-colors 
              ${formData.photos[p.id] 
                ? 'border-emerald-500' 
                : (p.id === 'vin' 
                  ? 'border-dashed border-red-300 dark:border-red-700 hover:bg-red-50 dark:hover:bg-red-950/30' 
                  : 'border-dashed border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800')
              }`}
            >
              {formData.photos[p.id] ? (
                <>
                  <img 
                    src={formData.photos[p.id]} 
                    className="absolute inset-0 w-full h-full object-cover opacity-25 cursor-pointer" 
                    onClick={() => handlePhotoClick(p.id, p.l)}
                    alt=""
                  />
                  <div 
                    className="flex items-center gap-1.5 flex-1 truncate z-10 mr-1 cursor-pointer"
                    onClick={() => handlePhotoClick(p.id, p.l)}
                  >
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 bg-white dark:bg-slate-900 rounded-full" />
                    <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300 truncate">{p.l}</span>
                  </div>
                  <button
                    type="button"
                    title="Girar imagen 90°"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRotateInline(p.id);
                    }}
                    className="relative z-20 w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors shrink-0"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <div 
                  onClick={() => handlePhotoClick(p.id, p.l)}
                  className="w-full h-full flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className={`w-4 h-4 ${p.id === 'vin' ? 'text-red-500' : 'text-slate-400'}`} />
                  <span className={`text-[10px] font-bold uppercase ${p.id === 'vin' ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{p.l}</span>
                </div>
              )}
            </div>
          ));
        })()}
      </div>
    </div>
  );
};
