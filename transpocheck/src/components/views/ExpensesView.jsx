import { useState, useEffect } from 'react';
import { doc, addDoc, collection, deleteDoc, runTransaction, writeBatch } from 'firebase/firestore';
import {
  Wallet, ArrowUpCircle, ArrowDownCircle, CheckCircle,
  Clock, X, Edit2, Trash2, Camera, Receipt, ClipboardList, FileSpreadsheet
} from 'lucide-react';
import { formatMoney, resizeImage, isQuoterProfile, getLocalDateString } from '../../utils/helpers';
import { authFetch } from '../../utils/apiClient';
import InAppCamera from '../ui/InAppCamera';
import TripExpensesView from './TripExpensesView';

const isHistoryOnlyExpense = (exp) => (
  exp?.affectsWallet === false ||
  exp?.source === 'job_card' ||
  (exp?.type === 'expense' && Number(exp?.deductedAmount) === 0)
);

const TransactionIcon = ({ type, historyOnly = false }) => {
  if (historyOnly) return <Receipt className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />;
  if (type === 'assignment') return <ArrowUpCircle className="w-5 h-5 text-green-500 shrink-0" />;
  if (type === 'pending_return') return <Clock className="w-5 h-5 text-amber-500 shrink-0" />;
  if (type === 'expense') return <ArrowDownCircle className="w-5 h-5 text-red-500 shrink-0" />;
  return <CheckCircle className="w-5 h-5 text-blue-500 shrink-0" />;
};

const EditExpenseModal = ({ expense, onClose, isAdminView, drivers, db, showAlert }) => {
  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!isAdminView) {
      showAlert("⚠️ [ERR-EXP-EDIT-01] Solo un administrador puede modificar movimientos financieros.");
      return onClose();
    }
    const newAmount = Number(e.target.amount.value);
    if (!newAmount || isNaN(newAmount) || newAmount <= 0) {
      return showAlert("⚠️ [ERR-EXP-EDIT-03] Ingresa un monto válido mayor a $0.");
    }
    const newDetail = e.target.detail.value;
    const historyOnly = isHistoryOnlyExpense(expense);

    try {
      let newlyDeducted = historyOnly ? 0 : newAmount;
      let currentDriverBalance = 0;

      await runTransaction(db, async (tx) => {
        const expRef = doc(db, 'expenses', expense.id);
        const expSnap = await tx.get(expRef);
        if (!expSnap.exists()) throw new Error('EXPENSE_NOT_FOUND');

        const freshExp = expSnap.data();
        const freshHistoryOnly = isHistoryOnlyExpense(freshExp);
        newlyDeducted = freshHistoryOnly ? 0 : newAmount;

        if (freshExp.driverId && !freshHistoryOnly) {
          const driverRef = doc(db, 'drivers', freshExp.driverId);
          const driverSnap = await tx.get(driverRef);
          if (driverSnap.exists()) {
            currentDriverBalance = Number(driverSnap.data().balance) || 0;
            if (freshExp.type === 'assignment') {
              currentDriverBalance += (newAmount - Number(freshExp.amount || 0));
            } else if (freshExp.type === 'expense' || freshExp.type === 'return') {
              const oldDeducted = freshExp.deductedAmount !== undefined ? Number(freshExp.deductedAmount) : Number(freshExp.amount || 0);
              currentDriverBalance = currentDriverBalance + oldDeducted - newAmount;
              newlyDeducted = newAmount;
            }
            tx.update(driverRef, { balance: currentDriverBalance });
          }
        }
        tx.update(expRef, { amount: newAmount, detail: newDetail, deductedAmount: newlyDeducted });
      });

      const driverSnapshot = drivers.find(d => d.id === expense.driverId);
      if (!historyOnly && driverSnapshot && driverSnapshot.notifications && driverSnapshot.notifications.modificacion) {
        authFetch('/api/notify-finance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: driverSnapshot.email,
            driverName: driverSnapshot.name,
            type: 'modificacion',
            oldAmount: expense.amount,
            newAmount: newAmount,
            detail: newDetail,
            newBalance: currentDriverBalance
          })
        }).catch(err => console.warn("Aviso de modificación falló:", err));
      }

      showAlert("✅ Registro actualizado.");
      onClose();
    } catch (error) {
      console.error("[ERR-EXP-EDIT-02]", error);
      showAlert(`❌ Error al actualizar registro [ERR-EXP-EDIT-02]: ${error.message === 'EXPENSE_NOT_FOUND' ? 'El movimiento ya no existe.' : (error.message || 'Error de conexión')}`);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[100] p-4">
      <form onSubmit={handleUpdateSubmit} className="bg-white dark:bg-slate-900 rounded-xl shadow-lg w-full max-w-md p-6">
        <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-extrabold text-slate-800 dark:text-slate-200">Editar Registro</h3><button type="button" onClick={onClose} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700"><X className="w-5 h-5" /></button></div>
        <div className="space-y-4">
          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Detalle</label>
            <input name="detail" defaultValue={expense.detail} required autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 border-slate-200 dark:border-slate-700 p-3 rounded-xl outline-none focus:border-blue-500 font-bold text-sm text-slate-700 dark:text-slate-300 shadow-sm mt-1" />
          </div>
          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Monto Editado</label>
            <div className="relative mt-1">
              <input name="amount" type="number" defaultValue={expense.amount} required autoComplete="off" className="w-full border-2 border-slate-200 dark:border-slate-700 p-3 pl-10 rounded-xl outline-none focus:border-blue-500 font-black text-lg text-slate-800 dark:text-slate-200 shadow-sm" />
              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-lg text-slate-400">$</span>
            </div>
          </div>
        </div>
        <div className="flex gap-4 mt-6"><button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:bg-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-400">Cancelar</button><button type="submit" className="flex-[2] py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">Guardar</button></div>
      </form>
    </div>
  );
};

export default function ExpensesView({ role, drivers: rawDrivers, jobs, expenses: rawExpenses, db, currentUserEmail, actualUserEmail, showAlert, showConfirm }) {
  // SEGURO DE VIDA: Si Firebase demora un milisegundo en enviar los datos, usamos listas vacías temporalmente para que la app no se estrelle.
  const drivers = rawDrivers || [];
  const expenses = rawExpenses || [];

  const isAdminView = role === 'admin';
  const normalizedCurrentEmail = (currentUserEmail || '').trim().toLowerCase();
  const matchingDrivers = normalizedCurrentEmail
    ? drivers.filter(d => (d.email || '').trim().toLowerCase() === normalizedCurrentEmail)
    : [];
  const myDriver =
    matchingDrivers.find(d => !d.isHidden && (d.role === 'super_admin' || d.role === 'admin' || d.role === 'part_time')) ||
    matchingDrivers.find(d => d.photo) ||
    matchingDrivers[0] ||
    null;
  const [expenseTabMode, setExpenseTabMode] = useState('wallet'); // 'wallet' | 'trip_report'
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [viewingReceipt, setViewingReceipt] = useState(null);
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [returnReceipt, setReturnReceipt] = useState(null);
  const [returnMethod, setReturnMethod] = useState('transferencia');
  const [editingExpense, setEditingExpense] = useState(null);
  const [adminTxType, setAdminTxType] = useState('assignment');
  const [selectedJobId, setSelectedJobId] = useState(''); // <-- NUEVO ESTADO PARA LA TARJETA DE TRABAJO 
  const [expenseReceipt, setExpenseReceipt] = useState(null); // <-- NUEVO ESTADO PARA LA BOLETA DE GASTO

  // NUEVO: Pestañas rápidas y Peajes para Gastos
  const [expenseCategory, setExpenseCategory] = useState('combustible'); // 'combustible', 'peaje', 'otro'
  const [tollsList, setTollsList] = useState([]);

  useEffect(() => {
    if (!db) return;
    import('firebase/firestore').then(({ collection, getDocs }) => {
      getDocs(collection(db, 'tolls')).then(snap => {
        setTollsList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }).catch(() => { });
    });
  }, [db]);

  const activeOrPendingJobs = jobs?.filter(j => j.status === 'pending' || j.status === 'accepted') || [];
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 6. SKELETON SCREENS (Carga Fantasma)
  const [isAppReady, setIsAppReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsAppReady(true), 800);
    return () => clearTimeout(timer);
  }, []);

  const addExp = async (e, type, amount, detail, driverId, dName, dEmail, receiptImage = null) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!amount || isNaN(amount) || amount <= 0) {
      return showAlert("[ERR-EXP-03] Debes ingresar un monto válido mayor a $0.");
    }

    const currentBalance = drivers.find(d => d.id === driverId)?.balance || 0;

    if (!isAdminView && type === 'expense' && (currentBalance <= 0 || amount > currentBalance)) {
      return showAlert(`[ERR-EXP-01] Saldo insuficiente. Tienes ${formatMoney(currentBalance)}. Solicita asignación de dinero al administrador para registrar este gasto.`);
    }
    const assocJobId = e.target.jobId?.value || '';
    let detailString = detail || (type === 'assignment' ? 'Asignación de fondos' : 'Gasto registrado por Admin');

    const isFuel = detailString.toLowerCase().includes('combustible') || detailString.toLowerCase().includes('bencina');

    if (!isAdminView && type === 'expense' && !receiptImage && isFuel) {
      return showAlert(`[ERR-EXP-02] Debes adjuntar la foto de la boleta o comprobante de combustible.`);
    }

    setIsSubmitting(true);

    if (assocJobId) {
      const jb = activeOrPendingJobs.find(x => x.id === assocJobId);
      if (jb) detailString += ` (Asoc. a patente ${jb.plate || jb.vin || 'S/N'})`;
    }

    let newBalance = currentBalance;
    const deductedAmount = amount;

    try {
      await runTransaction(db, async (tx) => {
        const driverRef = doc(db, 'drivers', driverId);
        const driverSnap = await tx.get(driverRef);
        const serverBalance = driverSnap.exists() ? (Number(driverSnap.data().balance) || 0) : currentBalance;

        if (!isAdminView && type === 'expense' && (serverBalance <= 0 || amount > serverBalance)) {
          throw new Error(`INSUFFICIENT_BALANCE:${serverBalance}`);
        }

        if (type === 'assignment') {
          newBalance = serverBalance + amount;
        } else if (type === 'expense') {
          newBalance = serverBalance - amount;
        } else {
          newBalance = serverBalance;
        }

        tx.update(driverRef, { balance: newBalance });
        const expRef = doc(collection(db, 'expenses'));
        tx.set(expRef, {
          driverId,
          driverEmail: dEmail,
          driverName: dName,
          type,
          amount,
          detail: detailString,
          jobId: assocJobId,
          deductedAmount,
          receiptImage,
          createdAt: Date.now()
        });
      });

      // --- NUEVO: NOTIFICACIÓN POR CORREO AL CONDUCTOR ---
      const targetDriver = drivers.find(d => d.id === driverId);
      if (targetDriver && targetDriver.notifications) {
        const notifType = type === 'assignment' ? 'asignacion' : 'nuevo_monto';
        if (targetDriver.notifications[notifType]) {
          authFetch('/api/notify-finance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: targetDriver.email,
              driverName: targetDriver.name,
              type: notifType,
              amount: amount,
              detail: detailString,
              newBalance: newBalance
            })
          }).catch(err => console.warn("Aviso de correo al conductor falló:", err));
        }
      }
      // ---------------------------------------------------

      e.target.reset();
      if (!isAdminView) setExpenseReceipt(null);
      showAlert(type === 'assignment' ? "✅ Fondo asignado correctamente." : "✅ Gasto registrado exitosamente.");
    } catch (err) {
      if (String(err?.message || '').startsWith('INSUFFICIENT_BALANCE:')) {
        const srvBal = Number(String(err.message).split(':')[1]) || 0;
        showAlert(`[ERR-EXP-01] Saldo insuficiente. Tienes ${formatMoney(srvBal)}. Solicita asignación de dinero al administrador para registrar este gasto.`);
      } else {
        console.error("[ERR-EXP-SAVE-01]", err);
        showAlert(`❌ Error al registrar gasto [ERR-EXP-SAVE-01]: ${err.message || 'Error de conexión'}`);
      }
    } finally {
      setTimeout(() => setIsSubmitting(false), 300);
    }
  };

  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  const [cameraConfig, setCameraConfig] = useState({ isOpen: false, title: '', target: '' }); // <-- NUEVO ESTADO PARA LA CÁMARA

  const submitReturn = async () => {
    if (returnMethod === 'transferencia' && !returnReceipt) return showAlert("[ERR-RETURN-01] Sube la foto del comprobante de transferencia.");
    if (!myDriver?.balance) return;
    if (isSubmittingReturn) return;
    setIsSubmittingReturn(true);

    const det = returnMethod === 'efectivo' ? 'Rendición en Efectivo (En revisión)' : 'Rendición de Vuelto (En revisión)';

    try {
      await addDoc(collection(db, 'expenses'), {
        driverId: myDriver.id,
        driverEmail: myDriver.email,
        driverName: myDriver.name,
        type: 'pending_return',
        amount: myDriver.balance,
        detail: det,
        receiptImage: returnReceipt,
        createdAt: Date.now()
      });

      // Disparamos el correo al administrador en segundo plano
      authFetch('/api/notify-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'rendicion',
          driverName: myDriver.name,
          amount: myDriver.balance,
          detail: det
        })
      }).catch(mailErr => console.warn("Aviso de correo al admin falló:", mailErr));

      // --- NUEVO: COPIA AL CORREO DEL CONDUCTOR (RENDICIÓN PENDIENTE) ---
      if (myDriver.notifications && myDriver.notifications.rendicion_pendiente) {
        authFetch('/api/notify-finance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: myDriver.email,
            driverName: myDriver.name,
            type: 'rendicion_pendiente',
            amount: myDriver.balance,
            detail: det
          })
        }).catch(err => console.warn("Copia al conductor falló:", err));
      }
      // ------------------------------------------------------------------

      setIsReturnOpen(false); setReturnReceipt(null); showAlert("✅ Rendición enviada. Esperando validación de Admin.");
    } catch (e) {
      console.error("[ERR-RETURN-02]", e);
      showAlert(`❌ Ocurrió un error al enviar la rendición [ERR-RETURN-02]: ${e.message || 'Error de conexión'}`);
    }
    finally { setTimeout(() => setIsSubmittingReturn(false), 300); }
  };


  const approveReturn = async (exp) => {
    try {
      let newDriverBalance = 0;
      await runTransaction(db, async (tx) => {
        const expRef = doc(db, 'expenses', exp.id);
        const expSnap = await tx.get(expRef);
        if (!expSnap.exists() || expSnap.data().type !== 'pending_return') {
          throw new Error('RETURN_ALREADY_PROCESSED');
        }
        if (exp.driverId) {
          const driverRef = doc(db, 'drivers', exp.driverId);
          const driverSnap = await tx.get(driverRef);
          if (driverSnap.exists()) {
            newDriverBalance = Math.max(0, (Number(driverSnap.data().balance) || 0) - Number(exp.amount || 0));
            tx.update(driverRef, { balance: newDriverBalance });
          }
        }
        tx.update(expRef, { type: 'return', detail: 'Rendición Aprobada' });
      });

      const d = drivers.find(x => x.id === exp.driverId);
      // --- NUEVO: NOTIFICAR APROBACIÓN AL CONDUCTOR ---
      if (d && d.notifications && d.notifications.nuevo_monto) {
        authFetch('/api/notify-finance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: d.email,
            driverName: d.name,
            type: 'rendicion_aprobada',
            amount: exp.amount,
            detail: 'Rendición Aprobada',
            newBalance: newDriverBalance
          })
        }).catch(err => console.warn("Aviso de aprobación falló:", err));
      }
      // ------------------------------------------------

      showAlert("✅ Rendición aprobada. El balance del conductor volvió a 0.");
    } catch (e) {
      console.error("[ERR-RETURN-03]", e);
      showAlert(`❌ Error al aprobar la rendición [ERR-RETURN-03]: ${e.message === 'RETURN_ALREADY_PROCESSED' ? 'Esta rendición ya fue procesada o cancelada.' : 'Revisa tu conexión.'}`);
    }
  };

  const delExp = (exp) => {
    if (!isAdminView) return showAlert("⚠️ [ERR-EXP-DEL-01] Solo un administrador puede eliminar movimientos registrados.");
    const historyOnly = isHistoryOnlyExpense(exp);
    const confirmMsg = historyOnly
      ? "¿Eliminar este registro del historial? No afectará el saldo de la billetera."
      : "¿Eliminar registro financiero? El saldo se recalculará.";
    showConfirm(confirmMsg, async () => {
      try {
        await runTransaction(db, async (tx) => {
          const expRef = doc(db, 'expenses', exp.id);
          const expSnap = await tx.get(expRef);
          if (!expSnap.exists()) throw new Error('EXPENSE_NOT_FOUND');

          const freshExp = expSnap.data();
          const freshHistoryOnly = isHistoryOnlyExpense(freshExp);
          let driverSnap = null;
          let driverRef = null;
          if (!freshHistoryOnly && freshExp.driverId) {
            driverRef = doc(db, 'drivers', freshExp.driverId);
            driverSnap = await tx.get(driverRef);
          }

          tx.delete(expRef);

          if (!freshHistoryOnly && driverSnap && driverSnap.exists()) {
            const amountToRestore = freshExp.type === 'assignment'
              ? -Number(freshExp.amount || 0)
              : (freshExp.deductedAmount !== undefined ? Number(freshExp.deductedAmount) : Number(freshExp.amount || 0));
            const currentSrvBalance = Number(driverSnap.data().balance) || 0;
            tx.update(driverRef, { balance: currentSrvBalance + amountToRestore });
          }
        });
        showAlert(historyOnly ? "✅ Registro eliminado del historial." : "✅ Registro eliminado y saldo recalculado.");
      } catch (e) {
        console.error("[ERR-EXP-DEL-02]", e);
        showAlert(`❌ Error al eliminar el registro financiero [ERR-EXP-DEL-02]: ${e.message === 'EXPENSE_NOT_FOUND' ? 'El movimiento ya fue eliminado.' : (e.message || 'Error de conexión')}`);
      }
    });
  };

  const resetBalance = (d) => {
    if (!d.balance || d.balance === 0) return showAlert("⚠️ [ERR-EXP-RESET-01] El saldo de este conductor ya es $0.");
    showConfirm(`¿Confirmas realizar un corte de caja? El saldo de ${d.name} quedará en $0 y se creará un registro de ajuste automático.`, async () => {
      try {
        await runTransaction(db, async (tx) => {
          const driverRef = doc(db, 'drivers', d.id);
          const driverSnap = await tx.get(driverRef);
          const serverBalance = driverSnap.exists() ? (Number(driverSnap.data().balance) || 0) : Number(d.balance || 0);
          if (serverBalance === 0) throw new Error('ALREADY_ZERO');

          const type = serverBalance > 0 ? 'expense' : 'assignment';
          const amount = Math.abs(serverBalance);
          const detailString = "Corte de Caja (Reinicio a $0 por Administrador)";

          tx.update(driverRef, { balance: 0 });
          const expRef = doc(collection(db, 'expenses'));
          tx.set(expRef, {
            driverId: d.id,
            driverEmail: d.email,
            driverName: d.name,
            type,
            amount,
            detail: detailString,
            jobId: '',
            deductedAmount: amount,
            createdAt: Date.now()
          });
        });

        showAlert(`✅ Saldo de ${d.name} reiniciado correctamente a $0.`);
      } catch (e) {
        console.error("[ERR-EXP-RESET-02]", e);
        showAlert(`❌ Error al reiniciar el saldo a $0 [ERR-EXP-RESET-02]: ${e.message === 'ALREADY_ZERO' ? 'El saldo ya era $0.' : (e.message || 'Error de conexión')}`);
      }
    });
  };

  const exportAndClearExpenses = async () => {
    if (expenses.length === 0) return showAlert("⚠️ [ERR-EXP-EXPORT-01] No hay movimientos para exportar.");
    showConfirm("⚠️ ATENCIÓN: Esto descargará el historial en Excel (CSV) y luego BORRARÁ todos los registros de gastos, dejando los saldos en $0. ¿Estás completamente seguro?", async () => {
      try {
        setIsSubmitting(true);

        // 1. Construir el CSV con BOM para que Excel lea las tildes (UTF-8)
        let csvContent = "Conductor,Email,Tipo de Movimiento,Monto,Detalle,Fecha\n";

        expenses.forEach(exp => {
          const d = new Date(exp.createdAt);
          const dateStr = isNaN(d.getTime()) ? 'Fecha inválida' : d.toLocaleString();
          const typeStr = exp.type === 'assignment'
            ? 'Fondo Asignado'
            : (isHistoryOnlyExpense(exp)
              ? 'Gasto en Traslado (Solo historial)'
              : (exp.type === 'expense' ? 'Gasto' : (exp.type === 'return' ? 'Rendición Aprobada' : 'Rendición Pendiente')));
          const safeDetail = `"${(exp.detail || '').replace(/"/g, '""')}"`;
          csvContent += `"${exp.driverName || 'Desconocido'}","${exp.driverEmail || ''}","${typeStr}",${exp.amount},${safeDetail},"${dateStr}"\n`;
        });

        // 2. Descargar el archivo
        const blob = new Blob(["\uFEFF", csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `Historial_Viaticos_${getLocalDateString()}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        // 3. Limpiar Base de Datos y reiniciar saldos usando writeBatch en lotes de <= 400 operaciones
        const operations = [
          ...expenses.map(exp => ({ kind: 'delete', ref: doc(db, 'expenses', exp.id) })),
          ...drivers
            .filter(d => d.balance && d.balance !== 0)
            .map(d => ({ kind: 'update', ref: doc(db, 'drivers', d.id), data: { balance: 0 } }))
        ];

        for (let i = 0; i < operations.length; i += 400) {
          const batch = writeBatch(db);
          operations.slice(i, i + 400).forEach(op => {
            if (op.kind === 'delete') batch.delete(op.ref);
            else batch.update(op.ref, op.data);
          });
          await batch.commit();
        }

        showAlert("✅ Historial exportado y sistema limpiado correctamente.");
      } catch (error) {
        console.error("[ERR-EXP-EXPORT-02]", error);
        showAlert(`❌ Error al exportar y limpiar el sistema [ERR-EXP-EXPORT-02]: ${error.message || 'Error de conexión'}`);
      } finally {
        setIsSubmitting(false);
      }
    });
  };

  // Removed components to root scope
  const safeDateRender = (timestamp) => {
    try {
      const d = new Date(timestamp);
      if (isNaN(d.getTime())) return 'Fecha inválida';
      return d.toLocaleDateString();
    } catch { return 'Fecha inválida'; }
  };

  /** Renderiza una fila del historial distinguiendo gastos informativos de movimientos de billetera. */
  const renderExpenseRow = (exp, { stopPropagation = false, photoLabel = 'Ver comprobante', isAdminList = false } = {}) => {
    const historyOnly = isHistoryOnlyExpense(exp);
    const amountColorClass = historyOnly
      ? 'text-slate-700 dark:text-slate-200'
      : (exp.type === 'expense' ? 'text-red-500' : 'text-green-600 dark:text-green-400');
    const amountPrefix = historyOnly ? '' : (exp.type === 'expense' ? '-' : '+');
    const canEditOrDelete = isAdminList
      ? exp.type !== 'pending_return'
      : false;

    return (
      <div
        key={exp.id}
        className={isAdminList
          ? "bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex gap-3 items-start text-xs font-bold w-full overflow-hidden"
          : "flex items-start gap-4 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800"}
      >
        <div className="mt-1"><TransactionIcon type={exp.type} historyOnly={historyOnly} /></div>
        <div className="flex-1 min-w-0">
          <p className={isAdminList ? "text-slate-800 dark:text-slate-200 break-words" : "text-sm font-extrabold text-slate-800 dark:text-slate-200 break-words"}>{exp.detail}</p>
          <p className={isAdminList ? "text-[10px] text-slate-400 truncate" : "text-[10px] font-bold text-slate-400"}>{safeDateRender(exp.createdAt)}</p>
          {historyOnly && (
            <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-black uppercase tracking-wider">
              Solo historial · Sin desc. billetera
            </span>
          )}
          {exp.receiptImage && (
            <button
              type="button"
              onClick={(e) => { if (stopPropagation) e.stopPropagation(); setViewingReceipt(exp.receiptImage); }}
              className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 bg-blue-100 dark:bg-blue-900/40/50 px-2 py-1 rounded-md transition-colors w-fit"
            >
              <Camera className="w-3.5 h-3.5" /> {photoLabel}
            </button>
          )}
        </div>
        <div className={isAdminList ? "flex items-center gap-1.5 shrink-0 ml-1" : "flex items-center gap-2 shrink-0"}>
          <span className={`font-extrabold ${isAdminList ? 'text-sm ' : ''}${amountColorClass}`}>{amountPrefix}{formatMoney(exp.amount)}</span>
          {isAdminList && exp.type === 'pending_return' && (
            <button type="button" onClick={(e) => { e.stopPropagation(); approveReturn(exp); }} className="ml-1 text-xs font-bold bg-green-600 text-white hover:bg-green-700 px-3 py-1.5 rounded-lg transition-colors">
              Aprobar
            </button>
          )}
          {canEditOrDelete ? (
            <div className={`flex gap-1 border-l ${isAdminList ? 'border-slate-300 dark:border-slate-600' : 'border-slate-200 dark:border-slate-700'} pl-2 ml-1`}>
              <button type="button" onClick={(e) => { if (stopPropagation) e.stopPropagation(); setEditingExpense(exp); }} className="p-1.5 text-blue-500 hover:bg-blue-100 dark:bg-blue-900/40 rounded-lg transition-colors" title="Editar"><Edit2 className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={(e) => { if (stopPropagation) e.stopPropagation(); delExp(exp); }} className="p-1.5 text-red-500 hover:bg-red-100 dark:bg-red-900/40 rounded-lg transition-colors" title="Eliminar"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ) : (
            !isAdminList && (
              <div className="pl-2 ml-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">{exp.type === 'assignment' ? 'Fondo' : 'Espera'}</span>
              </div>
            )
          )}
        </div>
      </div>
    );
  };

  // Muestra el Carga Fantasma mientras inicia la vista
  if (!isAppReady) {
    return (
      <main className={`${isAdminView ? 'max-w-3xl' : 'max-w-md'} mx-auto p-4 pt-20 sm:pt-24 space-y-6 pb-24`}>
        <div className="h-8 w-48 bg-slate-200 dark:bg-slate-700/60 rounded-lg mb-6"></div>
        <div className="h-32 bg-slate-200 dark:bg-slate-700/50 rounded-xl w-full mb-6"></div>
        <div className="space-y-4">
          <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl w-full"></div>
          <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl w-full"></div>
          <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl w-full"></div>
        </div>
      </main>
    );
  }

  const expenseModeSwitcher = (
    <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 mb-6 gap-1.5">
      <button
        type="button"
        onClick={() => setExpenseTabMode('wallet')}
        className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${expenseTabMode === 'wallet'
          ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
      >
        <Wallet className="w-4 h-4" />
        <span>{isAdminView ? 'Control Viáticos' : 'Billetera Gastos'}</span>
      </button>
      <button
        type="button"
        onClick={() => setExpenseTabMode('trip_report')}
        className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${expenseTabMode === 'trip_report'
          ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
      >
        <FileSpreadsheet className="w-4 h-4" />
        <span>Rendición de Viaje</span>
      </button>
    </div>
  );

  if (expenseTabMode === 'trip_report') {
    return (
      <main className="max-w-3xl mx-auto p-4 pt-20 sm:pt-24 pb-24">
        {expenseModeSwitcher}
        <TripExpensesView
          key={`${isAdminView ? 'admin' : 'driver'}:${normalizedCurrentEmail || 'anon'}`}
          isAdminView={isAdminView}
          drivers={drivers}
          jobs={jobs}
          tollsList={tollsList}
          db={db}
          currentUserEmail={currentUserEmail}
          actualUserEmail={actualUserEmail}
          myDriver={myDriver}
          showAlert={showAlert}
          showConfirm={showConfirm}
        />
      </main>
    );
  }

  if (isAdminView) {
    return (
      <main className="max-w-3xl mx-auto p-4 pt-20 sm:pt-24 pb-24">
        {expenseModeSwitcher}
        {editingExpense && <EditExpenseModal expense={editingExpense} onClose={() => setEditingExpense(null)} isAdminView={isAdminView} drivers={drivers} db={db} showAlert={showAlert} />}
        {viewingReceipt && <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[150] p-4"><div className="bg-white dark:bg-slate-900 rounded-xl p-4 w-full max-w-md relative"><button onClick={() => setViewingReceipt(null)} className="absolute top-4 right-4 p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:bg-slate-700 rounded-full transition-colors"><X className="w-5 h-5 text-slate-700 dark:text-slate-300" /></button><h3 className="font-extrabold text-slate-800 dark:text-slate-200 mb-4 ml-2">Comprobante</h3><img src={viewingReceipt} alt="Comprobante" className="w-full h-auto max-h-[70vh] object-contain rounded-xl shadow-sm" /></div></div>}

        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h2 className="text-2xl font-extrabold flex items-center gap-2"><Wallet className="text-blue-600 dark:text-blue-400" /> Control Viáticos</h2>
          <button
            type="button"
            onClick={exportAndClearExpenses}
            disabled={isSubmitting || expenses.length === 0}
            className="flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors shadow-sm disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" /> Cierre de Ciclo
          </button>
        </div>

        <div className="space-y-4 mb-8">
          <h3 className="text-sm font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-widest ml-2 mb-4">Directorio de Conductores</h3>
          {drivers.filter(d => !isQuoterProfile(d, drivers) && (!d.isHidden || Number(d.balance || 0) !== 0)).map(d => (
            <div key={d.id} className={`bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border transition-all ${selectedDriverId === d.id ? 'border-blue-500 shadow-md ring-4 ring-blue-50' : 'border-slate-200 dark:border-slate-700 shadow-sm hover:border-blue-300 dark:border-blue-700/50'}`}>

              <div className="flex justify-between items-center cursor-pointer" onClick={() => { setSelectedDriverId(d.id === selectedDriverId ? null : d.id); setAdminTxType('assignment'); setSelectedJobId(''); }}>
                <div>
                  <p className="font-extrabold text-lg text-slate-800 dark:text-slate-200">{d.name}</p>
                  <p className="text-xs text-slate-400 font-bold">{d.email}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase font-bold text-slate-400">Saldo</p>
                  <p className={`font-black text-xl ${d.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>{formatMoney(d.balance || 0)}</p>
                </div>
              </div>

              {selectedDriverId === d.id && (
                <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-5 animate-in slide-in-from-top-2 duration-300">

                  <form onSubmit={(e) => addExp(e, adminTxType, Number(e.target.amount.value), adminTxType === 'expense' ? e.target.detail?.value : '', d.id, d.name, d.email)} className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3 mb-6 relative">
                    <div className="absolute -top-3 left-4 bg-white dark:bg-slate-900 px-2 text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-widest border border-slate-200 dark:border-slate-700 rounded-full">Nuevo Registro</div>

                    <div className="flex gap-2 mb-2 pt-1">
                      <button type="button" onClick={() => setAdminTxType('assignment')} className={`flex-1 py-2 rounded-xl text-xs font-bold transition-colors ${adminTxType === 'assignment' ? 'bg-green-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800'}`}>+ Entregar Fondo</button>
                      <button type="button" onClick={() => setAdminTxType('expense')} className={`flex-1 py-2 rounded-xl text-xs font-bold transition-colors ${adminTxType === 'expense' ? 'bg-red-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800'}`}>- Anotar Gasto</button>
                    </div>

                    {adminTxType === 'expense' && (
                      <input name="detail" type="text" required placeholder="Detalle del gasto (ej. Peaje, Bencina)" autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/30 p-3 rounded-xl text-sm font-bold text-red-900 dark:text-red-300 outline-none focus:border-red-400 shadow-sm placeholder:text-red-300" />
                    )}

                    <div className="relative">
                      <input name="amount" type="number" required placeholder={adminTxType === 'assignment' ? "Monto a entregar" : "Monto del gasto"} autoComplete="off" className={`w-full border-2 p-3 pl-10 rounded-xl text-lg font-black outline-none shadow-sm ${adminTxType === 'assignment' ? 'border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/30 text-green-900 dark:text-green-300 focus:border-green-500 placeholder:text-green-300' : 'border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/30 text-red-900 dark:text-red-300 focus:border-red-500 placeholder:text-red-300'}`} />
                      <span className={`absolute left-4 top-1/2 -translate-y-1/2 font-black text-lg ${adminTxType === 'assignment' ? 'text-green-500' : 'text-red-500'}`}>$</span>
                    </div>

                    <input type="hidden" name="jobId" value={selectedJobId} />
                    <div className="mt-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                        Asociar a un Traslado (Opcional)
                      </p>
                      {activeOrPendingJobs.length === 0 ? (
                        <p className="text-xs text-slate-400 font-bold text-center py-2 bg-slate-50 dark:bg-slate-900 rounded-lg">No hay traslados activos.</p>
                      ) : (
                        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                          <label className={`relative flex items-center p-3 rounded-xl border-2 cursor-pointer transition-all ${selectedJobId === '' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-blue-200 dark:border-blue-800/50'}`}>
                            <input type="radio" name="jobSelection" className="hidden" checked={selectedJobId === ''} onChange={() => setSelectedJobId('')} />
                            <div className="flex-1">
                              <span className={`block text-xs font-black ${selectedJobId === '' ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>Ninguno (Gasto general)</span>
                            </div>
                            <CheckCircle className={`w-5 h-5 transition-transform duration-200 shrink-0 ${selectedJobId === '' ? 'scale-100 text-blue-600 dark:text-blue-400' : 'scale-0 text-slate-300'}`} />
                          </label>

                          {activeOrPendingJobs.map(j => (
                            <label key={j.id} className={`relative flex items-center p-3 rounded-xl border-2 cursor-pointer transition-all shadow-sm ${selectedJobId === j.id ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-200 dark:border-blue-800/50'}`}>
                              <input type="radio" name="jobSelection" className="hidden" checked={selectedJobId === j.id} onChange={() => setSelectedJobId(j.id)} />
                              <div className="flex-1 min-w-0">
                                <span className={`block text-sm font-black truncate ${selectedJobId === j.id ? 'text-blue-800 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'}`}>
                                  {j.brand} {j.model}
                                  <span className={`ml-2 text-[9px] px-1.5 py-0.5 rounded-md ${selectedJobId === j.id ? 'bg-blue-200 text-blue-800 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'}`}>
                                    {j.plate || j.vin || 'S/N'}
                                  </span>
                                </span>
                                <span className={`block text-[10px] font-bold truncate mt-1 ${selectedJobId === j.id ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  Cliente: {j.client}
                                </span>
                                <span className={`block text-[10px] font-bold truncate mt-0.5 ${selectedJobId === j.id ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {j.origin || 'Origen'} → {j.destination || 'Destino'}
                                </span>
                              </div>
                              <CheckCircle className={`w-5 h-5 transition-transform duration-200 shrink-0 ml-2 ${selectedJobId === j.id ? 'scale-100 text-blue-600 dark:text-blue-400' : 'scale-0 text-slate-300'}`} />
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    <button disabled={isSubmitting} className={`w-full py-3 rounded-xl font-extrabold text-sm transition-colors text-white disabled:opacity-50 shadow-md mt-4 ${adminTxType === 'assignment' ? 'bg-green-600 hover:bg-green-700 shadow-green-200' : 'bg-red-600 hover:bg-red-700 shadow-red-200'}`}>{isSubmitting ? 'Procesando...' : `Confirmar ${adminTxType === 'assignment' ? 'Fondo' : 'Gasto'}`}</button>
                  </form>

                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-2 text-sm">
                      <ClipboardList className="w-4 h-4 text-slate-400" /> Historial de Movimientos
                    </h4>
                    <button type="button" onClick={() => resetBalance(d)} disabled={!d.balance || d.balance === 0} className="text-[10px] font-black uppercase bg-slate-800 text-white px-3 py-1.5 rounded-lg hover:bg-slate-900 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1">
                      <CheckCircle className="w-3.5 h-3.5" /> Volver a $0
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
                    {expenses.filter(e => e.driverId === d.id).length === 0 ? (
                      <p className="text-slate-400 font-bold text-xs text-center py-4 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">Sin movimientos registrados.</p>
                    ) : expenses.filter(e => e.driverId === d.id).map(exp => renderExpenseRow(exp, { stopPropagation: true, photoLabel: 'Ver comprobante', isAdminList: true }))}
                  </div>

                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    );
  }

  if (!myDriver) return (
    <main className="max-w-md mx-auto p-4 pt-20 sm:pt-24 pb-24">
      {expenseModeSwitcher}
      <p className="p-8 text-center text-slate-500 dark:text-slate-400 font-bold">No estás registrado como conductor. Pide al admin que te agregue.</p>
    </main>
  );
  const myBalance = myDriver.balance || 0;
  const hasPendingReturn = expenses.some(e => e.driverId === myDriver.id && e.type === 'pending_return');

  return (
    <main className="max-w-md mx-auto p-4 pt-20 sm:pt-24 space-y-6 pb-24">
      {expenseModeSwitcher}
      {viewingReceipt && <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[150] p-4"><div className="bg-white dark:bg-slate-900 rounded-xl p-4 w-full max-w-md relative"><button onClick={() => setViewingReceipt(null)} className="absolute top-4 right-4 p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:bg-slate-700 rounded-full transition-colors"><X className="w-5 h-5 text-slate-700 dark:text-slate-300" /></button><h3 className="font-extrabold text-slate-800 dark:text-slate-200 mb-4 ml-2">Comprobante</h3><img src={viewingReceipt} alt="Comprobante" className="w-full h-auto max-h-[70vh] object-contain rounded-xl shadow-sm" /></div></div>}

      {isReturnOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[100] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-lg w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4"><h3 className="text-xl font-extrabold text-slate-800 dark:text-slate-200">Rendir Vuelto</h3><button onClick={() => { setIsReturnOpen(false); setReturnReceipt(null); }} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700"><X className="w-5 h-5" /></button></div>
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-4 border-b border-slate-100 dark:border-slate-800 pb-4">Monto total a transferir/rendir: <span className="text-blue-600 dark:text-blue-400 text-xl font-extrabold block mt-1">{formatMoney(myBalance)}</span></p>

            <div className="flex gap-2 mb-4">
              <button onClick={() => setReturnMethod('transferencia')} className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors ${returnMethod === 'transferencia' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>Transferencia</button>
              <button onClick={() => setReturnMethod('efectivo')} className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors ${returnMethod === 'efectivo' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>Efectivo</button>
            </div>

            {returnMethod === 'transferencia' ? (
              <button
                type="button"
                onClick={() => setCameraConfig({ isOpen: true, title: 'Comprobante de Transferencia', target: 'return' })}
                className={`block w-full border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors relative overflow-hidden ${returnReceipt ? 'border-green-400 bg-green-50 dark:bg-green-900/30' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:bg-slate-900'}`}
              >
                {returnReceipt ? (
                  <div className="relative z-10"><CheckCircle className="w-10 h-10 text-green-500 mx-auto mb-2 bg-white dark:bg-slate-900 rounded-full" /><p className="text-sm font-extrabold text-green-700 dark:text-green-400 mb-2">Comprobante Cargado</p><img src={returnReceipt} className="h-28 object-contain mx-auto rounded-lg shadow-sm border border-green-200 dark:border-green-800/50" alt="preview" /><p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-3 underline">Cambiar foto</p></div>
                ) : (
                  <div className="py-4"><Camera className="w-10 h-10 text-slate-400 mx-auto mb-3" /><p className="text-sm font-extrabold text-slate-600 dark:text-slate-400">Tomar foto o subir comprobante</p></div>
                )}
              </button>
            ) : (
              <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-center"><p className="text-sm font-bold text-slate-600 dark:text-slate-400">Se registrará que entregaste el dinero en mano.</p></div>
            )}

            <div className="flex gap-4 mt-6"><button onClick={() => { setIsReturnOpen(false); setReturnReceipt(null); }} className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:bg-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-400">Cancelar</button><button onClick={submitReturn} disabled={isSubmittingReturn} className="flex-[2] py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-extrabold transition-all shadow-lg shadow-green-200 disabled:opacity-50">{isSubmittingReturn ? 'Enviando...' : 'Confirmar'}</button></div>
          </div>
        </div>
      )}

      {editingExpense && <EditExpenseModal expense={editingExpense} onClose={() => setEditingExpense(null)} isAdminView={isAdminView} drivers={drivers} db={db} showAlert={showAlert} />}

      <div className={`${myBalance < 0 ? 'bg-red-700 border border-red-800' : 'bg-slate-900 border border-slate-800'} p-6 rounded-xl shadow-md text-center text-white relative overflow-hidden`}>
        <Wallet className="absolute -right-4 -bottom-4 w-32 h-32 opacity-10" />
        <p className={`font-bold uppercase tracking-wider text-xs mb-1 ${myBalance < 0 ? 'text-red-200' : 'text-blue-100'}`}>Fondo Asignado Actual</p>
        <p className="text-4xl font-extrabold tracking-tight">{formatMoney(myBalance)}</p>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 animate-in fade-in">
        <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-4"><Receipt className="w-5 h-5 text-red-500" /> Registrar Gasto</h3>

        <div className="flex gap-2 mb-4 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl overflow-x-auto scrollbar-none">
          <button type="button" onClick={() => setExpenseCategory('combustible')} className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all whitespace-nowrap ${expenseCategory === 'combustible' ? 'bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}>Combustible</button>
          <button type="button" onClick={() => setExpenseCategory('peaje')} className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all whitespace-nowrap ${expenseCategory === 'peaje' ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}>Peaje</button>
          <button type="button" onClick={() => setExpenseCategory('otro')} className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all whitespace-nowrap ${expenseCategory === 'otro' ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}>Otro</button>
        </div>

        <form onSubmit={e => {
          const rawDetail = e.target.detail ? e.target.detail.value : '';
          let detailValue = rawDetail;
          if (expenseCategory === 'combustible') {
            detailValue = `Carga de Combustible (${rawDetail || 'General'})`;
          } else if (expenseCategory === 'peaje') {
            const vType = document.getElementById('vehicleTypeSelect')?.value || 'Auto / SUV';
            const tollName = e.target.tollSelect ? e.target.tollSelect.value : 'Manual';
            detailValue = `Peaje: ${tollName} [${vType}] ${rawDetail ? `(${rawDetail})` : ''}`;
          }
          addExp(e, 'expense', Number(e.target.amount.value), detailValue, myDriver.id, myDriver.name, myDriver.email, expenseReceipt);
        }} className="space-y-4">

          {expenseCategory === 'peaje' && tollsList.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in slide-in-from-top-2">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tipo de Vehículo</label>
                <select
                  id="vehicleTypeSelect"
                  className="w-full border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl outline-none focus:border-blue-500 font-bold text-sm text-slate-700 dark:text-slate-300 shadow-sm cursor-pointer"
                  onChange={(e) => {
                    const tollName = document.getElementById('tollSelectNode')?.value;
                    if (tollName) {
                      const toll = tollsList.find(t => t.name === tollName);
                      if (toll && toll.prices && toll.prices[e.target.value]) {
                        const input = document.getElementById('driverAmountInput');
                        if (input) input.value = toll.prices[e.target.value];
                      }
                    }
                  }}
                >
                  <option value="Auto / SUV">Auto / SUV</option>
                  <option value="Camioneta">Camioneta</option>
                  <option value="Furgón Pequeño">Furgón Pequeño</option>
                  <option value="Furgón Grande">Furgón Grande</option>
                  <option value="Camión Simple">Camión Simple</option>
                  <option value="Camión Doble Cabina">Camión Doble Cabina</option>
                  <option value="Camión (2 Ejes traseros)">Camión (2 Ejes traseros)</option>
                  <option value="Camión (3 Ejes traseros)">Camión (3 Ejes traseros)</option>
                  <option value="Camión Rigid (8x4)">Camión Rigid (8x4)</option>
                  <option value="Carro Arrastre">Carro Arrastre</option>
                  <option value="Maquinaria">Maquinaria</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-blue-500 uppercase tracking-widest ml-1">Seleccionar Peaje</label>
                <select
                  id="tollSelectNode"
                  name="tollSelect"
                  className="w-full border-2 border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-900/30 p-3 rounded-xl outline-none focus:border-blue-500 font-bold text-sm text-blue-900 dark:text-blue-300 shadow-sm cursor-pointer"
                  onChange={(e) => {
                    const vType = document.getElementById('vehicleTypeSelect')?.value || 'Auto / SUV';
                    const toll = tollsList.find(t => t.name === e.target.value);
                    if (toll && toll.prices && toll.prices[vType]) {
                      const input = document.getElementById('driverAmountInput');
                      if (input) input.value = toll.prices[vType];
                    }
                  }}
                >
                  <option value="">Ingresar Manualmente...</option>
                  {tollsList.map(t => <option key={t.id} value={t.name}>{t.name} ({t.route})</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">{expenseCategory === 'combustible' ? 'Notas (Opcional)' : 'Detalle del Gasto'}</label>
            <input type="text" name="detail" placeholder={expenseCategory === 'combustible' ? 'Ej: Estación Copec' : '¿En qué gastaste?'} required={expenseCategory === 'otro'} autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 border-slate-200 dark:border-slate-700 p-3 rounded-xl outline-none focus:border-red-400 font-bold text-sm text-slate-700 dark:text-slate-300 shadow-sm" />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Monto Exacto</label>
            <div className="relative">
              <input id="driverAmountInput" type="number" name="amount" placeholder="Ej: 5000" required autoComplete="off" className="w-full border-2 border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/30 p-3 pl-10 rounded-xl outline-none focus:border-red-500 font-black text-lg text-red-900 dark:text-red-300 shadow-sm" />
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-red-500 font-black text-lg">$</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCameraConfig({ isOpen: true, title: 'Foto de Boleta / Comprobante', target: 'expense' })}
            className={`block w-full border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors relative overflow-hidden mt-4 ${expenseReceipt ? 'border-green-400 bg-green-50 dark:bg-green-900/30' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:bg-slate-900'}`}
          >
            {expenseReceipt ? (
              <div className="flex items-center gap-3 pl-2">
                <img src={expenseReceipt} className="h-12 w-12 object-cover rounded-lg shadow-sm border border-green-200 dark:border-green-800/50" alt="preview" />
                <div className="text-left">
                  <p className="text-sm font-extrabold text-green-700 dark:text-green-400">Comprobante Adjunto</p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 underline">Tocar para cambiar</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 py-1">
                <Camera className="w-6 h-6 text-slate-400" />
                <p className="text-sm font-extrabold text-slate-600 dark:text-slate-400">
                  Adjuntar Boleta {expenseCategory === 'combustible' ? '(Obligatorio)' : '(Opcional)'}
                </p>
              </div>
            )}
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`w-full py-4 rounded-xl font-extrabold text-sm transition-all mt-2 active:scale-[0.98] ${!isSubmitting
              ? 'bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-500/20 cursor-pointer'
              : 'bg-slate-200 dark:bg-slate-700 text-slate-400 cursor-not-allowed'
              }`}
          >
            {isSubmitting ? 'Procesando...' : 'Descontar Gasto de mi Saldo'}
          </button>
        </form>
      </div>

      {hasPendingReturn ? (
        <div className="bg-amber-50 dark:bg-amber-900/30 border-2 border-amber-200 dark:border-amber-800/50 p-4 rounded-xl text-center">
          <Clock className="w-6 h-6 text-amber-500 mx-auto mb-2" />
          <p className="font-extrabold text-sm text-amber-700 dark:text-amber-400">Rendición en Revisión</p>
          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-1">El administrador debe aprobar tu comprobante para actualizar el saldo a $0.</p>
          <button
            type="button"
            onClick={() => {
              showConfirm("¿Deseas cancelar esta rendición para seguir utilizando tu saldo normalmente?", async () => {
                try {
                  const pendingExp = expenses.find(e => e.driverId === myDriver.id && e.type === 'pending_return');
                  if (pendingExp) {
                    await deleteDoc(doc(db, 'expenses', pendingExp.id));
                    showAlert("✅ Rendición cancelada. Tu saldo sigue activo.");
                  }
                } catch (err) {
                  console.error("[ERR-CANCEL-RETURN-01]", err);
                  showAlert(`❌ Error al cancelar rendición [ERR-CANCEL-RETURN-01]: ${err.message}`);
                }
              });
            }}
            className="mt-3 text-xs font-black text-amber-700 dark:text-amber-300 underline hover:text-amber-800 dark:hover:text-amber-200 transition-colors cursor-pointer inline-block"
          >
            Cancelar Rendición Pendiente
          </button>
        </div>
      ) : (
        myBalance > 0 && (
          <button onClick={() => setIsReturnOpen(true)} className="w-full bg-green-50 dark:bg-green-900/30 hover:bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400 border-2 border-green-200 dark:border-green-800/50 py-4 rounded-xl font-extrabold text-sm flex justify-center items-center gap-2 transition-all">
            <CheckCircle className="w-5 h-5" /> Rendir Vuelto ($0)
          </button>
        )
      )}

      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800">
        <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-200 mb-4">Mis Movimientos</h3>
        <div className="space-y-3">
          {expenses.filter(e => e.driverId === myDriver.id).map(exp => renderExpenseRow(exp, { stopPropagation: false, photoLabel: 'Ver foto', isAdminList: false }))}
          {expenses.filter(e => e.driverId === myDriver.id).length === 0 && <p className="text-slate-400 font-bold text-sm text-center py-4">No has registrado movimientos.</p>}
        </div>
      </div>

      {/* --- CÁMARA INTERNA CENTRALIZADA --- */}
      <InAppCamera
        isOpen={cameraConfig.isOpen}
        title={cameraConfig.title}
        onClose={() => setCameraConfig({ isOpen: false, title: '', target: '' })}
        onCapture={async (f) => {
          try {
            const dataUrl = await resizeImage(f, 500, 0.4);
            if (cameraConfig.target === 'return') setReturnReceipt(dataUrl);
            else if (cameraConfig.target === 'expense') setExpenseReceipt(dataUrl);
          } catch (camErr) {
            console.error("[ERR-EXP-CAM-01]", camErr);
            showAlert("❌ Error procesando foto [ERR-EXP-CAM-01].");
          }
        }}
      />
    </main>
  );
}


