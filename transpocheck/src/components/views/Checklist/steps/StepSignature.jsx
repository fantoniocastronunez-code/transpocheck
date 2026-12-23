import { FileSignature, CheckCircle, Camera, AlertTriangle, FileText, CheckSquare, ArrowRight } from 'lucide-react';
import { useChecklist } from '../ChecklistContext';
import SignaturePad from '../../../ui/SignaturePad';
import { hasSplitLateralPhotos } from '../../../../utils/helpers';

export const StepSignature = () => {
  const { job, formData, setF, setStep, showAlert } = useChecklist();

  const saveSignature = (dataUrl) => {
    if (!dataUrl) {
      return showAlert("⚠️ [ERR-SIGN-01] Por favor firme antes de guardar.");
    }
    setF('signatureData', dataUrl);
  };

  // Resumen pre-cierre
  const isSplit = hasSplitLateralPhotos(formData.vehicleType);
  const photos = formData.photos || {};
  const corePhotoChecks = isSplit
    ? [
        Boolean(photos.front),
        Boolean(photos.back),
        Boolean(photos.left_cab || photos.left),
        Boolean(photos.left_body || photos.left),
        Boolean(photos.right_cab || photos.right),
        Boolean(photos.right_body || photos.right),
        Boolean(photos.interior_front || photos.interior_back)
      ]
    : [
        Boolean(photos.front),
        Boolean(photos.back),
        Boolean(photos.left || photos.left_cab),
        Boolean(photos.right || photos.right_cab),
        Boolean(photos.interior_front || photos.interior_back)
      ];
  const corePhotosTaken = corePhotoChecks.filter(Boolean).length;
  const corePhotosTotal = corePhotoChecks.length;
  const missingPhotosCount = corePhotosTotal - corePhotosTaken;

  const damagePinsCount = (formData.detailPins || []).length;
  const eqCount = Object.values(formData.equipment || {}).filter(Boolean).length;
  const docKeys = ['permiso', 'soap', 'revTecnica', 'gases'];
  const docsDoneCount = formData.isNewVehicle
    ? 4
    : docKeys.filter(k => Boolean(formData.docs?.[k]) || Boolean(formData.docsExpiry?.[k]) || Boolean(formData.docsPhotos?.[k])).length;

  const vehicleName = `${formData.brand || job?.brand || ''} ${formData.model || job?.model || ''}`.trim() || 'Vehículo';
  const vehicleIdent = formData.plateOrVin || job?.plate || job?.vin || 'S/N';

  return (
    <div className="space-y-4 animate-in fade-in duration-150 pt-3 pb-4">

      {/* RESUMEN PRE-CIERRE */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Resumen antes de firmar</p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{vehicleName}</p>
          </div>
          <span className="shrink-0 font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 px-2 py-1 rounded-md">
            {vehicleIdent}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-md p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              <Camera className="w-3 h-3 text-blue-600 dark:text-blue-400" /> Fotos
            </div>
            <p className={`text-xs font-mono font-bold mt-0.5 ${missingPhotosCount === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {corePhotosTaken}/{corePhotosTotal}
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-md p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              <FileText className="w-3 h-3 text-blue-600 dark:text-blue-400" /> Docs
            </div>
            <p className={`text-xs font-mono font-bold mt-0.5 ${docsDoneCount === 4 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
              {formData.isNewVehicle ? 'Nuevo' : `${docsDoneCount}/4`}
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-md p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              {damagePinsCount > 0 ? <AlertTriangle className="w-3 h-3 text-red-500" /> : <CheckSquare className="w-3 h-3 text-emerald-600" />}
              {damagePinsCount > 0 ? 'Daños' : 'Equip.'}
            </div>
            <p className={`text-xs font-mono font-bold mt-0.5 ${damagePinsCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'}`}>
              {damagePinsCount > 0 ? `${damagePinsCount} marcados` : `${eqCount} ítems`}
            </p>
          </div>
        </div>

        {missingPhotosCount > 0 && (
          <div className="flex items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3 py-2">
            <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Falta{missingPhotosCount > 1 ? 'n' : ''} {missingPhotosCount} foto{missingPhotosCount > 1 ? 's' : ''} base
            </span>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="shrink-0 text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 dark:hover:bg-amber-900 px-2.5 py-1 rounded flex items-center gap-1 transition-colors cursor-pointer"
            >
              Ir a Fotos <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Opción Sin Recepción */}
      {!formData.signatureData && (
        <label className={`flex p-3.5 rounded-lg border transition-colors cursor-pointer items-center gap-3 ${formData.noReception ? 'border-red-500 bg-red-50 dark:bg-red-950/30' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'}`}>
          <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors border ${formData.noReception ? 'bg-red-600 border-red-600' : 'bg-transparent border-slate-300 dark:border-slate-600'}`}>
            <input type="checkbox" checked={formData.noReception || false} onChange={e => setF('noReception', e.target.checked)} className="hidden" />
            {formData.noReception && <CheckCircle className="w-3.5 h-3.5 text-white" />}
          </div>
          <div>
            <p className="font-bold text-slate-800 dark:text-slate-200 text-xs tracking-wider uppercase">Sin Recepción</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-tight mt-0.5">Se cerrará el acta sin firma de cliente (dejar fuera de horario, etc).</p>
          </div>
        </label>
      )}

      {/* Firma en Pantalla */}
      {!formData.noReception && (
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Firma en Dispositivo
          </h3>

          <div className="space-y-2.5">
            <input type="text" placeholder="Nombre de quien recibe" value={formData.receiverName || ''} onChange={e => setF('receiverName', e.target.value)} className="w-full border border-slate-300 dark:border-slate-700 p-3 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-950 outline-none focus:border-blue-600 transition-colors" />
            <input type="text" placeholder="RUT (Ej: 12.345.678-9)" value={formData.receiverRut || ''} onChange={e => {
              let val = e.target.value.replace(/[^0-9kK]/g, '').toUpperCase();
              if (val.length > 1) {
                const dv = val.slice(-1);
                const digits = val.slice(0, -1);
                val = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
              }
              setF('receiverRut', val);
            }} className="w-full border border-slate-300 dark:border-slate-700 p-3 rounded-lg text-sm font-mono font-medium bg-slate-50 dark:bg-slate-950 outline-none focus:border-blue-600 transition-colors" />
          </div>

          {!formData.signatureLocked ? (
            <div className="mt-2 relative">
              <SignaturePad
                initialData={formData.signatureData || null}
                onChange={(dataUrl) => setF('signatureData', dataUrl)}
                onSave={(dataUrl) => {
                  saveSignature(dataUrl);
                  setF('signatureLocked', true);
                }}
                onClear={() => {
                  setF('signatureData', null);
                  setF('signatureLocked', false);
                }}
              />
            </div>
          ) : (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 p-5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 text-center relative overflow-hidden mt-3">
              <div className="absolute top-0 right-0 p-3"><CheckCircle className="w-5 h-5 text-emerald-600" /></div>
              <h3 className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider mb-3">
                Acta Firmada
              </h3>
              <img src={formData.signatureData} alt="Firma" className="mx-auto h-24 object-contain opacity-90 mix-blend-multiply dark:mix-blend-screen dark:invert" />
              <button type="button" onClick={() => setF('signatureLocked', false)} className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline mt-3 cursor-pointer">Volver a firmar</button>
            </div>
          )}
        </div>
      )}

    </div>
  );
};
