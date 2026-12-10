import { useState, useEffect, useCallback } from 'react';
import { collection, addDoc, updateDoc, doc, deleteDoc, getDocs } from 'firebase/firestore';
import { ClipboardCheck, Plus, Save, Trash2, Edit2, Building2, CheckCircle2 } from 'lucide-react';
import { formatMoney } from '../../../utils/helpers';

const EMPTY_PRICES = {
  revision: '',
  gases: '',
  inspeccion: '',
  frenos: ''
};

export default function ConfigRT({ db, showAlert, showConfirm }) {
  const [prtList, setPrtList] = useState([]);
  const [selectedPrtId, setSelectedPrtId] = useState('');
  const [prices, setPrices] = useState(EMPTY_PRICES);
  const [isSaving, setIsSaving] = useState(false);

  const [showNewPlantForm, setShowNewPlantForm] = useState(false);
  const [newPlantName, setNewPlantName] = useState('');
  const [newPlantComuna, setNewPlantComuna] = useState('');
  const [newPlantAddress, setNewPlantAddress] = useState('');
  const [newPlantPlusCode, setNewPlantPlusCode] = useState('');
  const [isCreatingPlant, setIsCreatingPlant] = useState(false);

  const loadPricesIntoForm = useCallback((plant) => {
    if (!plant) {
      setPrices(EMPTY_PRICES);
      return;
    }
    const p = plant.procedurePrices || {};
    setPrices({
      revision: p.revision !== undefined && p.revision !== null && p.revision !== '' ? String(p.revision) : '',
      gases: p.gases !== undefined && p.gases !== null && p.gases !== '' ? String(p.gases) : '',
      inspeccion: p.inspeccion !== undefined && p.inspeccion !== null && p.inspeccion !== '' ? String(p.inspeccion) : '',
      frenos: p.frenos !== undefined && p.frenos !== null && p.frenos !== '' ? String(p.frenos) : ''
    });
  }, []);

  const fetchPrts = useCallback(async (preferredId = null) => {
    try {
      const snap = await getDocs(collection(db, 'prts'));
      const list = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
      setPrtList(list);

      const targetId = preferredId && list.some(p => p.id === preferredId)
        ? preferredId
        : (list.some(p => p.id === selectedPrtId) ? selectedPrtId : (list[0]?.id || ''));

      setSelectedPrtId(targetId);
      const selectedObj = list.find(p => p.id === targetId);
      loadPricesIntoForm(selectedObj);
    } catch (err) {
      console.error('[ERR-CFG-RT-LOAD-01] Error cargando plantas PRT:', err);
      showAlert('❌ [ERR-CFG-RT-LOAD-01] No se pudieron cargar las plantas RT guardadas.');
    }
  }, [db, selectedPrtId, loadPricesIntoForm, showAlert]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'prts'));
        if (cancelled) return;
        const list = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
        setPrtList(list);
        const firstId = list[0]?.id || '';
        setSelectedPrtId(firstId);
        loadPricesIntoForm(list[0]);
      } catch (err) {
        if (cancelled) return;
        console.error('[ERR-CFG-RT-LOAD-01] Error cargando plantas PRT:', err);
        showAlert('❌ [ERR-CFG-RT-LOAD-01] No se pudieron cargar las plantas RT guardadas.');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  const handleSelectPlant = (plantId) => {
    setSelectedPrtId(plantId);
    const plant = prtList.find(p => p.id === plantId);
    loadPricesIntoForm(plant);
  };

  const handleSavePrices = async (e) => {
    e.preventDefault();
    if (!selectedPrtId) {
      return showAlert('⚠️ [ERR-CFG-RT-SEL-01] Selecciona una planta de Revisión Técnica primero.');
    }
    if (isSaving) return;

    setIsSaving(true);
    try {
      const payload = {
        procedurePrices: {
          revision: Math.max(0, Number(prices.revision) || 0),
          gases: Math.max(0, Number(prices.gases) || 0),
          inspeccion: Math.max(0, Number(prices.inspeccion) || 0),
          frenos: Math.max(0, Number(prices.frenos) || 0)
        },
        updatedAt: Date.now()
      };

      await updateDoc(doc(db, 'prts', selectedPrtId), payload);
      await fetchPrts(selectedPrtId);
      showAlert('✅ Valores de trámites RT guardados correctamente.');
    } catch (err) {
      console.error('[ERR-CFG-RT-SAVE-01] Error guardando valores RT:', err);
      showAlert(`❌ [ERR-CFG-RT-SAVE-01] Error al guardar los valores RT: ${err.message || 'Sin conexión'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreatePlant = async (e) => {
    e.preventDefault();
    const cleanName = newPlantName.trim();
    if (!cleanName) {
      return showAlert('⚠️ [ERR-CFG-RT-NEW-01] Ingresa el nombre de la planta RT.');
    }
    if (prtList.some(p => (p.name || '').trim().toLowerCase() === cleanName.toLowerCase())) {
      return showAlert('⚠️ [ERR-CFG-RT-DUP-01] Ya existe una planta RT con ese nombre.');
    }
    if (isCreatingPlant) return;

    setIsCreatingPlant(true);
    try {
      const docRef = await addDoc(collection(db, 'prts'), {
        name: cleanName,
        comuna: newPlantComuna.trim(),
        address: newPlantAddress.trim(),
        plusCode: newPlantPlusCode.trim(),
        procedurePrices: {
          revision: Math.max(0, Number(prices.revision) || 0),
          gases: Math.max(0, Number(prices.gases) || 0),
          inspeccion: Math.max(0, Number(prices.inspeccion) || 0),
          frenos: Math.max(0, Number(prices.frenos) || 0)
        },
        createdAt: Date.now()
      });
      setNewPlantName('');
      setNewPlantComuna('');
      setNewPlantAddress('');
      setNewPlantPlusCode('');
      setShowNewPlantForm(false);
      await fetchPrts(docRef.id);
      showAlert(`✅ Planta "${cleanName}" guardada.`);
    } catch (err) {
      console.error('[ERR-CFG-RT-NEW-02] Error creando planta PRT:', err);
      showAlert(`❌ [ERR-CFG-RT-NEW-02] Error al crear planta RT: ${err.message || 'Sin conexión'}`);
    } finally {
      setIsCreatingPlant(false);
    }
  };

  const handleDeletePlant = (plant) => {
    showConfirm(`¿Eliminar la planta "${plant.name}" de la lista de plantas RT?`, async () => {
      try {
        await deleteDoc(doc(db, 'prts', plant.id));
        const nextId = selectedPrtId === plant.id ? null : selectedPrtId;
        await fetchPrts(nextId);
        showAlert(`✅ Planta "${plant.name}" eliminada.`);
      } catch (err) {
        console.error('[ERR-CFG-RT-DEL-01] Error eliminando planta PRT:', err);
        showAlert(`❌ [ERR-CFG-RT-DEL-01] No se pudo eliminar la planta: ${err.message || 'Sin permisos'}`);
      }
    });
  };

  const selectedPlant = prtList.find(p => p.id === selectedPrtId);

  return (
    <div className="grid md:grid-cols-2 gap-6 w-full min-w-0 animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h3 className="font-extrabold flex items-center gap-2 text-slate-800 dark:text-slate-200">
            <ClipboardCheck className="text-indigo-600 dark:text-indigo-400 w-5 h-5" />
            Valores de Trámites RT
          </h3>
          <button
            type="button"
            onClick={() => setShowNewPlantForm(v => !v)}
            className="text-[11px] font-bold px-3 py-2 min-h-[36px] rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {showNewPlantForm ? 'Cancelar Nueva' : 'Nueva Planta'}
          </button>
        </div>

        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
          Selecciona una planta de Revisión Técnica guardada y asigna los valores de cada trámite. Al crear un traslado RT se incluirán automáticamente en el formato de WhatsApp.
        </p>

        {showNewPlantForm && (
          <form onSubmit={handleCreatePlant} className="bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 p-4 rounded-xl space-y-3">
            <p className="text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-widest">Registrar Nueva Planta RT</p>
            <div className="space-y-1">
              <label htmlFor="new-prt-name" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                Nombre de la Planta <span className="text-red-500">*</span>
              </label>
              <input
                id="new-prt-name"
                type="text"
                value={newPlantName}
                onChange={(e) => setNewPlantName(e.target.value)}
                placeholder="Ej: PRT San Bernardo"
                required
                className="w-full border border-indigo-200 dark:border-indigo-800 p-2.5 rounded-lg text-sm font-bold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="new-prt-comuna" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1">Comuna (Opcional)</label>
                <input
                  id="new-prt-comuna"
                  type="text"
                  value={newPlantComuna}
                  onChange={(e) => setNewPlantComuna(e.target.value)}
                  placeholder="Ej: San Bernardo"
                  className="w-full border border-indigo-200 dark:border-indigo-800 p-2.5 rounded-lg text-sm font-semibold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-prt-plus" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1">Plus Code (Opcional)</label>
                <input
                  id="new-prt-plus"
                  type="text"
                  value={newPlantPlusCode}
                  onChange={(e) => setNewPlantPlusCode(e.target.value)}
                  placeholder="Ej: 8MP3+VX"
                  className="w-full border border-indigo-200 dark:border-indigo-800 p-2.5 rounded-lg text-sm font-semibold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="new-prt-addr" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1">Dirección (Opcional)</label>
              <input
                id="new-prt-addr"
                type="text"
                value={newPlantAddress}
                onChange={(e) => setNewPlantAddress(e.target.value)}
                placeholder="Ej: Av. Portales 1234"
                className="w-full border border-indigo-200 dark:border-indigo-800 p-2.5 rounded-lg text-sm font-semibold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={isCreatingPlant}
              className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 rounded-lg text-xs uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isCreatingPlant ? 'Guardando Planta...' : 'Crear Planta RT'}
            </button>
          </form>
        )}

        <form onSubmit={handleSavePrices} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="rt-plant-select" className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
              Planta de Revisión Técnica Guardada <span className="text-red-500">*</span>
            </label>
            <select
              id="rt-plant-select"
              value={selectedPrtId}
              onChange={(e) => handleSelectPlant(e.target.value)}
              className="w-full border-2 border-slate-200 dark:border-slate-700 p-3 rounded-xl text-sm outline-none focus:border-indigo-500 font-bold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {prtList.length === 0 ? (
                <option value="">No hay plantas RT guardadas</option>
              ) : (
                prtList.map(plant => (
                  <option key={plant.id} value={plant.id}>
                    {plant.name}{plant.comuna ? ` (${plant.comuna})` : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 rounded-xl border border-indigo-100 dark:border-indigo-800/50">
            <div className="sm:col-span-2 text-[10px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-widest border-b border-indigo-200 dark:border-indigo-800/50 pb-1.5">
              Valores por Trámite {selectedPlant ? `— ${selectedPlant.name}` : ''}
            </div>

            <div className="space-y-1">
              <label htmlFor="rt-price-revision" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 ml-1">
                Revisión ($)
              </label>
              <input
                id="rt-price-revision"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={prices.revision}
                onChange={(e) => setPrices(p => ({ ...p, revision: e.target.value }))}
                placeholder="0"
                className="w-full border border-indigo-200 dark:border-indigo-800/60 p-2.5 rounded-lg text-sm font-mono font-bold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rt-price-gases" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 ml-1">
                Gases ($)
              </label>
              <input
                id="rt-price-gases"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={prices.gases}
                onChange={(e) => setPrices(p => ({ ...p, gases: e.target.value }))}
                placeholder="0"
                className="w-full border border-indigo-200 dark:border-indigo-800/60 p-2.5 rounded-lg text-sm font-mono font-bold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rt-price-inspeccion" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 ml-1">
                Inspección Ocular ($)
              </label>
              <input
                id="rt-price-inspeccion"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={prices.inspeccion}
                onChange={(e) => setPrices(p => ({ ...p, inspeccion: e.target.value }))}
                placeholder="0"
                className="w-full border border-indigo-200 dark:border-indigo-800/60 p-2.5 rounded-lg text-sm font-mono font-bold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rt-price-frenos" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 ml-1">
                Certificados de Frenos ($)
              </label>
              <input
                id="rt-price-frenos"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={prices.frenos}
                onChange={(e) => setPrices(p => ({ ...p, frenos: e.target.value }))}
                placeholder="0"
                className="w-full border border-indigo-200 dark:border-indigo-800/60 p-2.5 rounded-lg text-sm font-mono font-bold bg-white dark:bg-slate-900 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving || !selectedPrtId}
            className="w-full min-h-[48px] bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl font-black text-sm transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Guardando Valores...' : 'Guardar Valores RT'}
          </button>
        </form>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between mb-4 shrink-0 border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-500" />
            Plantas RT Guardadas ({prtList.length})
          </h3>
        </div>

        <div className="space-y-2.5 overflow-y-auto pr-1 flex-1">
          {prtList.length === 0 ? (
            <p className="text-sm font-bold text-slate-400 text-center py-6">
              No hay plantas RT guardadas aún.
            </p>
          ) : (
            prtList.map(plant => {
              const p = plant.procedurePrices || {};
              const rev = Number(p.revision) || 0;
              const gases = Number(p.gases) || 0;
              const insp = Number(p.inspeccion) || 0;
              const frenos = Number(p.frenos) || 0;
              const hasAnyPrice = rev > 0 || gases > 0 || insp > 0 || frenos > 0;
              const isSelected = plant.id === selectedPrtId;

              return (
                <div
                  key={plant.id}
                  onClick={() => handleSelectPlant(plant.id)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex justify-between items-start gap-3 ${
                    isSelected
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-800'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate">
                        {plant.name}
                      </p>
                      {hasAnyPrice ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Con tarifas
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          Sin valores
                        </span>
                      )}
                    </div>

                    {(plant.comuna || plant.address) && (
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {[plant.address, plant.comuna].filter(Boolean).join(', ')}
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] font-mono">
                      <span className="bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded px-2 py-1 text-slate-700 dark:text-slate-300">
                        Rev: <strong>{formatMoney(rev)}</strong>
                      </span>
                      <span className="bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded px-2 py-1 text-slate-700 dark:text-slate-300">
                        Gases: <strong>{formatMoney(gases)}</strong>
                      </span>
                      <span className="bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded px-2 py-1 text-slate-700 dark:text-slate-300">
                        Insp. Ocular: <strong>{formatMoney(insp)}</strong>
                      </span>
                      <span className="bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded px-2 py-1 text-slate-700 dark:text-slate-300">
                        Frenos: <strong>{formatMoney(frenos)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectPlant(plant.id);
                      }}
                      aria-label={`Editar valores de ${plant.name}`}
                      title="Editar valores"
                      className="p-2 bg-indigo-100 dark:bg-indigo-900/40 hover:bg-indigo-200 text-indigo-600 dark:text-indigo-400 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeletePlant(plant);
                      }}
                      aria-label={`Eliminar planta ${plant.name}`}
                      title="Eliminar planta"
                      className="p-2 bg-red-100 dark:bg-red-900/40 hover:bg-red-200 text-red-500 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
