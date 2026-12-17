import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { User, Camera, CheckCircle } from 'lucide-react';
import { resizeImage } from '../../utils/helpers';
import InAppCamera from '../ui/InAppCamera';

export default function DriverOnboarding({ driver, db, showAlert, uploadImageToStorage }) {
  const [docs, setDocs] = useState({ 
    photo: driver.photo || null, 
    idFront: driver.idFront || null, 
    idBack: driver.idBack || null, 
    licenseFront: driver.licenseFront || null, 
    licenseBack: driver.licenseBack || null 
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [cameraConfig, setCameraConfig] = useState({ isOpen: false, title: '', field: null });

  const handleUpload = async (file, field) => {
    if (!file) return;
    setLocalError(null);
    try {
      const compressed = await resizeImage(file, 800, 0.5);
      setDocs(prev => ({ ...prev, [field]: compressed }));
    } catch (error) {
      console.error("[ERR-ONBOARD-IMG-01] Error de imagen:", error);
      const msg = "❌ [ERR-ONBOARD-IMG-01] Error al procesar la imagen. Intente de nuevo.";
      if (showAlert) showAlert(msg);
      else setLocalError(msg);
    }
  };

  const isComplete = docs.photo && docs.idFront && docs.idBack && docs.licenseFront && docs.licenseBack;

  const submitDocs = async () => {
    if (!isComplete) return;
    setIsSubmitting(true);
    setLocalError(null);
    try {
      const finalDocs = { ...docs };
      if (typeof uploadImageToStorage === 'function') {
        for (const field of ['photo', 'idFront', 'idBack', 'licenseFront', 'licenseBack']) {
          const val = finalDocs[field];
          if (typeof val === 'string' && val.startsWith('data:image')) {
            finalDocs[field] = await uploadImageToStorage(val, `drivers/${driver.id}`, `${field}_${Date.now()}.jpg`);
          }
        }
      }
      await updateDoc(doc(db, 'drivers', driver.id), finalDocs);
    } catch (error) {
      console.error("[ERR-ONBOARD-SAVE-01] Error guardando docs:", error);
      const msg = "❌ [ERR-ONBOARD-SAVE-01] Error al guardar los documentos. Revisa tu conexión.";
      if (showAlert) showAlert(msg);
      else setLocalError(msg);
      setIsSubmitting(false);
    }
  };

  const uploadBtn = (field, label) => (
    <button 
      type="button"
      onClick={() => setCameraConfig({ isOpen: true, title: label, field })}
      className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all cursor-pointer shadow-sm active:scale-[0.98] ${docs[field] ? 'bg-green-50 dark:bg-green-900/30 border-green-400' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-400'}`}
    >
      <div className="flex items-center gap-3">
         <div className={`p-2.5 rounded-full shadow-inner ${docs[field] ? 'bg-green-500 text-white' : 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400'}`}>
            {docs[field] ? <CheckCircle className="w-5 h-5 animate-in zoom-in"/> : <Camera className="w-5 h-5"/>}
         </div>
         <span className={`font-bold text-sm text-left ${docs[field] ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-slate-300'}`}>{label}</span>
      </div>
      
      {docs[field] ? (
         <img src={docs[field]} alt="OK" className="w-10 h-10 object-cover rounded-lg border border-green-200 dark:border-green-800/50 shadow-sm animate-in fade-in" />
      ) : (
         <span className="text-[10px] font-black uppercase text-blue-500 tracking-widest bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded-md flex items-center gap-1"><Camera className="w-3 h-3"/> Tomar</span>
      )}
    </button>
  );

  return (
    <>
      <div className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-xl shadow-lg border border-slate-100 dark:border-slate-800 space-y-6 max-w-md mx-auto animate-in zoom-in-95 duration-500">
        <div className="text-center space-y-2">
          <div className="bg-blue-600 w-16 h-16 rounded-xl mx-auto flex items-center justify-center shadow-lg shadow-blue-200 mb-4"><User className="w-8 h-8 text-white"/></div>
          <h2 className="text-2xl font-black text-slate-800 dark:text-slate-200">Completa tu Perfil</h2>
          <p className="text-sm font-bold text-slate-500 dark:text-slate-400">Por normativa de la empresa, debes subir las fotografías de tu documentación para acceder a la ruta.</p>
        </div>

        <div className="space-y-3">
           {uploadBtn('photo', 'Foto de Perfil (Selfie)')}
           {uploadBtn('idFront', 'Carnet de Identidad (Frente)')}
           {uploadBtn('idBack', 'Carnet de Identidad (Reverso)')}
           {uploadBtn('licenseFront', 'Licencia de Conducir (Frente)')}
           {uploadBtn('licenseBack', 'Licencia de Conducir (Reverso)')}
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
           {localError && (
             <div className="mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-700 dark:text-red-400">
               {localError}
             </div>
           )}
           <button onClick={submitDocs} disabled={!isComplete || isSubmitting} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-4 rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:shadow-none flex justify-center items-center gap-2 text-lg">
              {isSubmitting ? 'Guardando Perfil...' : 'Comenzar a Trabajar'}
           </button>
           {!isComplete && <p className="text-[10px] font-bold text-slate-400 text-center mt-3 uppercase tracking-widest">Debes subir las 5 fotos para continuar</p>}
        </div>
      </div>

      {/* --- CÁMARA INTERNA CENTRALIZADA --- */}
      <InAppCamera 
        isOpen={cameraConfig.isOpen} 
        title={cameraConfig.title}
        onClose={() => setCameraConfig(prev => ({ ...prev, isOpen: false }))}
        onCapture={(file) => handleUpload(file, cameraConfig.field)}
      />
    </>
  );
}