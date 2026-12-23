import { useChecklist } from '../ChecklistContext';
import { Check, ClipboardList, Camera, PenTool, FileText, Eye } from 'lucide-react';
import { hasSplitLateralPhotos } from '../../../../utils/helpers';

export const TabsHeader = () => {
  const { job, formData, step, setStep } = useChecklist();

  const isSimple = job?.tripType === 'simple';

  // Estado real de completitud por paso
  const getStepStatus = (tabId) => {
    if (isSimple) {
      if (tabId === 1) return (formData.observations?.trim() || formData.client) ? 'done' : 'empty';
      if (tabId === 2) {
        const count = Object.values(formData.photos || {}).filter(Boolean).length;
        return count > 0 ? 'done' : 'empty';
      }
      if (tabId === 3) return (formData.noReception || formData.signatureData || formData.signatureLocked) ? 'done' : 'empty';
      return 'empty';
    }

    if (tabId === 1) {
      const hasId = Boolean((formData.plateOrVin || job?.plate || job?.vin || '').trim());
      const hasVehicle = Boolean((formData.brand || formData.model || job?.brand || '').trim());
      if (hasId && hasVehicle) return 'done';
      if (hasId || hasVehicle) return 'partial';
      return 'empty';
    }

    if (tabId === 2) {
      if (formData.isNewVehicle) return 'done';
      const docKeys = ['permiso', 'soap', 'revTecnica', 'gases'];
      const doneCount = docKeys.filter(k =>
        Boolean(formData.docs?.[k]) ||
        Boolean(formData.docsExpiry?.[k]) ||
        Boolean(formData.docsPhotos?.[k])
      ).length;
      if (doneCount === docKeys.length) return 'done';
      if (doneCount > 0) return 'partial';
      return 'empty';
    }

    if (tabId === 3) {
      const eqCount = Object.values(formData.equipment || {}).filter(Boolean).length;
      if (eqCount > 0 || (formData.observations && formData.observations.trim() !== '') || formData.hasEquipment) {
        return 'done';
      }
      return 'empty';
    }

    if (tabId === 4) {
      const split = hasSplitLateralPhotos(formData.vehicleType);
      const photos = formData.photos || {};
      const requiredSlots = split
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
      const taken = requiredSlots.filter(Boolean).length;
      if (taken === requiredSlots.length) return 'done';
      if (taken > 0) return 'partial';
      return 'empty';
    }

    if (tabId === 5) {
      if (formData.noReception) return 'done';
      const hasName = Boolean(formData.receiverName && formData.receiverName.trim() !== '');
      const hasSign = Boolean(formData.signatureData || formData.signatureLocked);
      if (hasName && hasSign) return 'done';
      if (hasName || hasSign) return 'partial';
      return 'empty';
    }

    return 'empty';
  };

  // Badge opcional de avance para paso de Fotos
  const photoBadge = (() => {
    if (isSimple) return null;
    const split = hasSplitLateralPhotos(formData.vehicleType);
    const photos = formData.photos || {};
    const requiredSlots = split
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
    const taken = requiredSlots.filter(Boolean).length;
    return taken > 0 ? `${taken}/${requiredSlots.length}` : null;
  })();

  const tabs = isSimple
    ? [
        { id: 1, label: 'Detalles', icon: ClipboardList },
        { id: 2, label: 'Evidencia', icon: Camera },
        { id: 3, label: 'Cierre', icon: PenTool }
      ]
    : [
        { id: 1, label: 'Datos', icon: ClipboardList },
        { id: 2, label: 'Docs', icon: FileText },
        { id: 3, label: 'Revisión', icon: Eye },
        { id: 4, label: 'Fotos', icon: Camera, badge: photoBadge },
        { id: 5, label: 'Firma', icon: PenTool }
      ];

  const totalSteps = tabs.length;

  return (
    <div className="shrink-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 py-2.5 transition-colors w-full overflow-hidden">
      <div className="max-w-2xl mx-auto w-full px-5 sm:px-8 relative pb-4">

        {/* Progress Track Container */}
        <div className="absolute top-4 left-9 sm:left-12 right-9 sm:right-12 h-0.5 z-0">
          <div className="absolute inset-0 bg-slate-200 dark:bg-slate-800 rounded-full"></div>
          <div
            className="absolute top-0 left-0 bottom-0 bg-blue-600 rounded-full transition-all duration-300 ease-out"
            style={{ width: `${((step - 1) / (totalSteps - 1)) * 100}%` }}
          ></div>
        </div>

        <div className="relative z-10 flex justify-between items-center w-full">
          {tabs.map((t) => {
            const isActive = step === t.id;
            const status = getStepStatus(t.id);
            const isDone = status === 'done';
            const isPartial = status === 'partial';

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setStep(t.id)}
                className="flex flex-col items-center gap-1 cursor-pointer relative group focus:outline-none"
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors border relative z-10
                  ${isActive
                    ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                    : isDone
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : isPartial
                        ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 group-hover:border-slate-300 dark:group-hover:border-slate-600'
                  }`}
                >
                  {isDone && !isActive ? (
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  ) : (
                    <t.icon className="w-3.5 h-3.5" />
                  )}

                  {/* Indicador ámbar cuando falta completar algo en el paso */}
                  {isPartial && !isActive && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border-2 border-white dark:border-slate-900" />
                  )}
                </div>

                {/* Label */}
                <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-colors absolute top-9 whitespace-nowrap text-center leading-none
                  ${isActive
                    ? 'text-blue-600 dark:text-blue-400'
                    : isDone
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isPartial
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {t.badge && (isActive || isPartial) ? `${t.label} ${t.badge}` : t.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
