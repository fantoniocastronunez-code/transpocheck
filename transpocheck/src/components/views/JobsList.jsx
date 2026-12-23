
import { useState, useEffect, useRef, useMemo } from 'react';
import { updateDoc, doc, deleteDoc, addDoc, collection, deleteField, getDocs, query, where, runTransaction } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../../firebase';
import {
  Edit2, MoreVertical, Navigation, Share2, Users, CheckCircle,
  Copy, X, XCircle, MapPin, Clock, FileDown, Search, ChevronUp, ChevronDown,
  Trash2, Car, Repeat, PenTool, Truck, Plus, FileText, AlertCircle, DollarSign, Map as MapIcon, RefreshCw, Save, HardDrive, FolderUp,
  LayoutGrid, List
} from 'lucide-react';
import LicensePlateBadge from '../ui/LicensePlateBadge';
import VinPlateBadge from '../ui/VinPlateBadge';
import WaitTimerBadge from '../ui/WaitTimerBadge';
import SwipeButton from '../ui/SwipeButton';
import SignaturePad from '../ui/SignaturePad';
import InAppCamera from '../ui/InAppCamera';
import AutocompleteInput from '../ui/AutocompleteInput';
import JobCard from './JobsList/JobCard';
import HistoryJobCard from './JobsList/HistoryJobCard';
import BulkReplaceModal from './JobsList/BulkReplaceModal';
import GuideUploadModal from './JobsList/GuideUploadModal';
import FullScreenPhotoModal from './JobsList/FullScreenPhotoModal';
import HistoryModal from './JobsList/HistoryModal';
import JobExpenseModal from './JobsList/JobExpenseModal';
import ArrivalModal from './JobsList/ArrivalModal';
import PickupModal from './JobsList/PickupModal';
import DriveBackupProgressModal from '../ui/DriveBackupProgressModal';
import { formatDateDisplay, analyzeJobStatus, generateStandardFileName, generateWhatsAppText, getRouteStr, resizeAndWatermarkImage, isTrailerVehicle, getRtFinalDestination, safeStorageSetJson, copyTextToClipboard, getAssignableDrivers, getLocalDateString } from '../../utils/helpers';
import { authFetch } from '../../utils/apiClient';
import { getPlatformConfig } from '../../utils/platformConfig';
import { purgeOrphanStoragePhotos, formatBytes } from '../../utils/storageMetrics';
import { saveJobToMonthlyStatsBeforeDelete, getMonthKey, extractLightweightJob, calculateStatsFromLightweightJobs } from '../../utils/statsSync';
import {
  loadDriveBackupConfig,
  saveDriveBackupStatus,
  backupJobsToDrive,
  isValidAppsScriptUrl
} from '../../utils/googleDriveBackup';

export default function JobsList({ jobs, drivers, role, isEasyMode = false, onStartChecklist, onEditJob, onNewJob, db, currentUserEmail, showAlert, showConfirm, allClientsList, onLoadMore, vehicles, syncQueue = [] }) {
  const [menuOpenId, setMenuOpenId] = useState(null);
  const attemptedReschedules = useRef(new Set());
  const [auditMode, setAuditMode] = useState(false); // <-- NUEVO: Estado del switch de auditoría
  const [viewMode, setViewMode] = useState(() => {
    try { return localStorage.getItem('monitor_view_mode') === 'compact' ? 'compact' : 'cards'; }
    catch { return 'cards'; }
  });
  const [expandedCompactId, setExpandedCompactId] = useState(null);
  const handleChangeViewMode = (mode) => {
    setViewMode(mode);
    setExpandedCompactId(null);
    try { localStorage.setItem('monitor_view_mode', mode); } catch { /* ignore */ }
  };
  const [driveBackupModal, setDriveBackupModal] = useState(null);
  const driveBackupCancelRef = useRef(false);
  const [jobToFail, setJobToFail] = useState(null);
  const [prtPromptJob, setPrtPromptJob] = useState(null);
  const [prtApprovePromptJob, setPrtApprovePromptJob] = useState(null);
  const [prtApproveType, setPrtApproveType] = useState('aprobado');
  const [prtReturnOpt, setPrtReturnOpt] = useState('origin');
  const [prtReturnDest, setPrtReturnDest] = useState('');
  const [relayPromptJob, setRelayPromptJob] = useState(null);
  const [forceCloseJob, setForceCloseJob] = useState(null);
  const [editPriceJob, setEditPriceJob] = useState(null); // <-- NUEVO: Estado para editar cobro
  const [editDateJob, setEditDateJob] = useState(null); // <-- NUEVO: Estado para editar fecha de término
  const [editDriverJob, setEditDriverJob] = useState(null); // <-- NUEVO: Estado para editar conductor
  const [editKmJob, setEditKmJob] = useState(null); // <-- NUEVO: Estado para editar kilometraje manual
  const [expenseModalJob, setExpenseModalJob] = useState(null); // <-- Modal para ingreso de gastos

  const [dupPromptJob, setDupPromptJob] = useState(null);
  const [dupMode, setDupMode] = useState('clone');
  const [dupDestination, setDupDestination] = useState('');
  const [dupDriverEmails, setDupDriverEmails] = useState([]); // AHORA ES UN ARREGLO
  const [directoryMemory, setDirectoryMemory] = useState([]); // <-- NUEVO: Memoria de directorio para sugerencias

  const destinationOptions = [...new Set([
    ...(directoryMemory || []).map(dir => dir.placeName || dir.name || dir.address),
    ...(allClientsList || [])
  ].filter(Boolean))].sort();

  const [showBulkSign, setShowBulkSign] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState([]);
  const [bulkReceiverName, setBulkReceiverName] = useState('');
  const [bulkReceiverRut, setBulkReceiverRut] = useState('');
  const [bulkSignature, setBulkSignature] = useState(null);

  const [showFleetModal, setShowFleetModal] = useState(false);
  const [fleetSelectedIds, setFleetSelectedIds] = useState([]);
  const [showFleetMenu, setShowFleetMenu] = useState(false); // <-- NUEVO ESTADO PARA EL MENÚ
  const [showActiveFleetsModal, setShowActiveFleetsModal] = useState(false); // <-- NUEVO: Para ver y editar flotas activas

  const [searchTerm, setSearchTerm] = useState('');
  const [localSearchTerm, setLocalSearchTerm] = useState(''); // <-- NUEVO: Estado para el Anti-Lag (Debounce)

  const [isRequestedOpen, setIsRequestedOpen] = useState(true);
  const [isPendingOpen, setIsPendingOpen] = useState(true);
  const [isInProgressOpen, setIsInProgressOpen] = useState(true);
  const [processingId, setProcessingId] = useState(null);

  const [pdfReadyToShare, setPdfReadyToShare] = useState(null); // <-- NUEVO: Para resolver bloqueo de Safari en iOS
  const [modalCopied, setModalCopied] = useState(false);

  // NUEVO: Estados para Buscar y Reemplazar Masivo
  const [showReplaceModal, setShowReplaceModal] = useState(false);
  const [replaceField, setReplaceField] = useState('destination');
  const [replaceSearchTerm, setReplaceSearchTerm] = useState('');
  const [replaceNewTerm, setReplaceNewTerm] = useState('');

  const [guideUploadJob, setGuideUploadJob] = useState(null);
  const [guideLink, setGuideLink] = useState('');
  const [guideFileBase64, setGuideFileBase64] = useState(null);

  const [fullScreenPhoto, setFullScreenPhoto] = useState(null); // <-- NUEVO: Estado para foto en pantalla completa
  const [selectedHistoryJob, setSelectedHistoryJob] = useState(null); // <-- NUEVO: Estado para Ficha Técnica interactiva

  // --- ESTADOS PARA REQUISITO LLEGADA (TODOS LOS CLIENTES) ---
  const [arrivalPromptJob, setArrivalPromptJob] = useState(null);
  const [arrivalMileage, setArrivalMileage] = useState('');
  const [arrivalPhoto, setArrivalPhoto] = useState(null);
  const [arrivalFuelPhoto, setArrivalFuelPhoto] = useState(null);
  const [arrivalFuelLevel, setArrivalFuelLevel] = useState(undefined);
  const [pickupPromptJob, setPickupPromptJob] = useState(null);
  const [pickupMileage, setPickupMileage] = useState('');
  const [pickupPhoto, setPickupPhoto] = useState(null);
  const [pickupFuelPhoto, setPickupFuelPhoto] = useState(null);
  const [pickupFuelLevel, setPickupFuelLevel] = useState(undefined);

  const [cameraConfig, setCameraConfig] = useState({ isOpen: false, title: '', target: null });

  const uploadPopupPhotoBackground = async (base64String, jobId, name) => {
    if (!base64String || !base64String.startsWith('data:image')) return;
    try {
      const storageRef = ref(storage, `checklists/${jobId}/${name}_${Date.now()}.jpg`);
      await uploadString(storageRef, base64String, 'data_url');
      const url = await getDownloadURL(storageRef);

      const updateData = {};
      if (name === 'pickup_odo') {
        updateData['checklist.photos.pickup_odo'] = url;
        updateData['draft.formData.photos.pickup_odo'] = url;
      } else if (name === 'pickup_fuel') {
        updateData['checklist.photos.pickup_fuel'] = url;
        updateData['draft.formData.photos.pickup_fuel'] = url;
      } else if (name === 'arrival_odo') {
        updateData['checklist.photos.arrival_odo'] = url;
        updateData['draft.formData.photos.arrival_odo'] = url;
      } else if (name === 'arrival_fuel') {
        updateData['checklist.photos.arrival_fuel'] = url;
        updateData['draft.formData.photos.arrival_fuel'] = url;
      }

      if (Object.keys(updateData).length > 0) {
        await updateDoc(doc(db, 'transport_jobs', jobId), updateData);
      }
    } catch (e) {
      console.warn("[ERR-PHOTO-UPLOAD-BG-01] Background photo upload failed:", e);
    }
  };

  const submitPickup = async () => {
    try {
      const isServiceJob = pickupPromptJob?.tripType === 'simple';
      const isTrailerJob = isTrailerVehicle(pickupPromptJob, vehicles);
      if (!isServiceJob && !isTrailerJob) {
        if (!pickupPromptJob.photoOverrideApproved) {
          if (!pickupFuelPhoto) {
            showAlert("⚠️ [ERR-PICKUP-01] Debe adjuntar la foto del medidor de combustible inicial.");
            setProcessingId(null);
            return;
          }
          if (pickupFuelLevel === undefined) {
            showAlert("⚠️ [ERR-PICKUP-02] Debe indicar el nivel de combustible inicial.");
            setProcessingId(null);
            return;
          }
          if (!pickupPhoto) {
            showAlert("⚠️ [ERR-PICKUP-03] Debe adjuntar la foto del odómetro inicial.");
            setProcessingId(null);
            return;
          }
        }
        if (!pickupMileage || pickupMileage.trim() === '') {
          showAlert("⚠️ [ERR-PICKUP-04] Debe ingresar el kilometraje inicial.");
          setProcessingId(null);
          return;
        }
      }

      setProcessingId('general-pickup');

      // Guardamos SIEMPRE en IndexedDB de inmediato para seguridad offline
      if (pickupPhoto || pickupFuelPhoto) {
        try {
          const { getLocalDraft, saveLocalDraft } = await import('../../utils/localDrafts.js');
          const oldDraft = await getLocalDraft(pickupPromptJob.id) || { step: 1, formData: { photos: {} } };
          if (!oldDraft.formData) oldDraft.formData = { photos: {} };
          if (!oldDraft.formData.photos) oldDraft.formData.photos = {};

          if (pickupPhoto) {
            oldDraft.formData.photos.pickup_odo = pickupPhoto;
          }
          if (pickupFuelPhoto) {
            oldDraft.formData.photos.pickup_fuel = pickupFuelPhoto;
          }

          await saveLocalDraft(pickupPromptJob.id, oldDraft);
        } catch (e) { console.error("[ERR-LOCAL-DRAFT-PICKUP-01]", e); }
      }

      const currentDraft = pickupPromptJob.draft?.formData || pickupPromptJob.checklist || {};
      const currentPhotos = currentDraft.photos || {};

      const updatedDraft = {
        ...currentDraft,
        mileage: isTrailerJob ? '' : (pickupMileage || ''),
        fuelLevel: isTrailerJob ? null : (pickupFuelLevel !== undefined ? pickupFuelLevel : (currentDraft.fuelLevel ?? null))
      };

      updatedDraft.photos = {
        ...currentPhotos,
        pickup_odo: currentPhotos.pickup_odo || false,
        pickup_fuel: currentPhotos.pickup_fuel || false
      };

      const payload = {
        checklist: {
          ...(pickupPromptJob.checklist || {}),
          mileage: isTrailerJob ? '' : (pickupMileage || ''),
          fuelLevel: isTrailerJob ? null : (pickupFuelLevel !== undefined ? pickupFuelLevel : (currentDraft.fuelLevel ?? null)),
          photos: {
            ...(pickupPromptJob.checklist?.photos || {}),
            pickup_odo: pickupPromptJob.checklist?.photos?.pickup_odo || false,
            pickup_fuel: pickupPromptJob.checklist?.photos?.pickup_fuel || false
          }
        },
        draft: {
          ...(pickupPromptJob.draft || {}),
          formData: updatedDraft
        }
      };

      await updateDoc(doc(db, 'transport_jobs', pickupPromptJob.id), JSON.parse(JSON.stringify(payload)));

      // Disparamos la subida en segundo plano DESPUÉS de guardar payload para no sobreescribir URLs rápidas con false
      if (pickupPhoto) uploadPopupPhotoBackground(pickupPhoto, pickupPromptJob.id, 'pickup_odo');
      if (pickupFuelPhoto) uploadPopupPhotoBackground(pickupFuelPhoto, pickupPromptJob.id, 'pickup_fuel');

      const waitMins = pickupPromptJob.arrivedPickupAt ? Math.floor((Date.now() - pickupPromptJob.arrivedPickupAt) / 60000) : 0;

      setProcessingId(null); // Unlock so updatePhase can run
      await updatePhase(pickupPromptJob, 'picked_up', { pickedUpAt: Date.now(), waitTimeMinutes: waitMins });

      setPickupPromptJob(null);
      setPickupMileage('');
      setPickupPhoto(null);
      setPickupFuelPhoto(null);
      setPickupFuelLevel(undefined);
    } catch (error) {
      console.error("[ERR-PICKUP-M]", error);
      showAlert("❌ Error al procesar el inicio [ERR-PICKUP-M].");
    } finally {
      setProcessingId(null);
    }
  };

  const submitArrival = async () => {

    try {
      const isServiceJob = arrivalPromptJob?.tripType === 'simple';
      const isTrailerJob = isTrailerVehicle(arrivalPromptJob, vehicles);
      if (!isServiceJob && !isTrailerJob) {
        if (!arrivalPromptJob.photoOverrideApproved) {
          if (!arrivalFuelPhoto) {
            showAlert("⚠️ [ERR-ARRIVAL-01] Debe adjuntar la foto del medidor de combustible de forma obligatoria.");
            setProcessingId(null);
            return;
          }
          if (arrivalFuelLevel === undefined) {
            showAlert("⚠️ [ERR-ARRIVAL-02] Debe indicar el nivel de combustible de forma obligatoria.");
            setProcessingId(null);
            return;
          }
          if (!arrivalPhoto) {
            showAlert("⚠️ [ERR-ARRIVAL-03] Debe adjuntar la foto del odómetro de forma obligatoria.");
            setProcessingId(null);
            return;
          }
        }
        if (!arrivalMileage || arrivalMileage.trim() === '') {
          showAlert("⚠️ [ERR-ARRIVAL-04] Debe ingresar el kilometraje de forma obligatoria.");
          setProcessingId(null);
          return;
        }
      }

      setProcessingId('general-arrival');

      // Guardamos SIEMPRE en IndexedDB de inmediato
      if (arrivalPhoto || arrivalFuelPhoto) {
        try {
          const { getLocalDraft, saveLocalDraft } = await import('../../utils/localDrafts.js');
          const oldDraft = await getLocalDraft(arrivalPromptJob.id) || { step: 1, formData: { photos: {} } };
          if (!oldDraft.formData) oldDraft.formData = { photos: {} };
          if (!oldDraft.formData.photos) oldDraft.formData.photos = {};

          if (arrivalPhoto) {
            oldDraft.formData.photos.arrival_odo = arrivalPhoto;
          }
          if (arrivalFuelPhoto) {
            oldDraft.formData.photos.arrival_fuel = arrivalFuelPhoto;
          }

          await saveLocalDraft(arrivalPromptJob.id, oldDraft);
        } catch (e) { console.error("[ERR-LOCAL-DRAFT-ARRIVAL-01]", e); }
      }

      const currentDraft = arrivalPromptJob.draft?.formData || {};
      const currentPhotos = currentDraft.photos || {};

      const updatedDraft = {
        ...currentDraft,
        arrivalMileage: isTrailerJob ? '' : (arrivalMileage || ''),
        arrivalFuelLevel: isTrailerJob ? null : (arrivalFuelLevel !== undefined ? arrivalFuelLevel : (currentDraft.arrivalFuelLevel ?? null)),
        photos: {
          ...(currentPhotos || {}),
          arrival_odo: currentPhotos.arrival_odo || false,
          arrival_fuel: currentPhotos.arrival_fuel || false
        }
      };

      const payload = {
        checklist: {
          ...(arrivalPromptJob.checklist || {}),
          arrivalMileage: isTrailerJob ? '' : (arrivalMileage || ''),
          arrivalFuelLevel: isTrailerJob ? null : (arrivalFuelLevel !== undefined ? arrivalFuelLevel : (currentDraft.arrivalFuelLevel ?? null)),
          photos: {
            ...(arrivalPromptJob.checklist?.photos || {}),
            arrival_odo: arrivalPromptJob.checklist?.photos?.arrival_odo || false,
            arrival_fuel: arrivalPromptJob.checklist?.photos?.arrival_fuel || false
          }
        },
        draft: {
          ...(arrivalPromptJob.draft || {}),
          formData: updatedDraft
        }
      };

      await updateDoc(doc(db, 'transport_jobs', arrivalPromptJob.id), JSON.parse(JSON.stringify(payload)));

      // Disparamos la subida en segundo plano DESPUÉS de guardar payload para no sobreescribir URLs rápidas con false
      if (arrivalPhoto) uploadPopupPhotoBackground(arrivalPhoto, arrivalPromptJob.id, 'arrival_odo');
      if (arrivalFuelPhoto) uploadPopupPhotoBackground(arrivalFuelPhoto, arrivalPromptJob.id, 'arrival_fuel');

      setProcessingId(null); // Unlock so updatePhase can run
      await updatePhase(arrivalPromptJob, 'arrived_destination');

      setArrivalPromptJob(null);
      setArrivalMileage('');
      setArrivalPhoto(null);
      setArrivalFuelPhoto(null);
      setArrivalFuelLevel(undefined);
    } catch (e) {
      console.error("[ERR-ARRIVAL-05]", e);
      showAlert("❌ Error al guardar datos de llegada [ERR-ARRIVAL-05].");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRequestPhotoOverride = async (job) => {
    try {
      setProcessingId('photo-override');
      await updateDoc(doc(db, 'transport_jobs', job.id), { photoOverrideRequested: true });
      showAlert("✅ Permiso solicitado. Avisa al administrador.");
      if (pickupPromptJob?.id === job.id) {
        setPickupPromptJob(prev => (prev ? { ...prev, photoOverrideRequested: true } : prev));
      }
      if (arrivalPromptJob?.id === job.id) {
        setArrivalPromptJob(prev => (prev ? { ...prev, photoOverrideRequested: true } : prev));
      }
    } catch (e) {
      console.error("[ERR-OVERRIDE-01]", e);
      showAlert("❌ Error al solicitar permiso [ERR-OVERRIDE-01].");
    } finally {
      setProcessingId(null);
    }
  };

  const handleApprovePhotoOverride = async (job) => {
    try {
      setProcessingId(`${job.id}-approve-photo`);
      await updateDoc(doc(db, 'transport_jobs', job.id), { photoOverrideApproved: true, photoOverrideRequested: false });
      showAlert("✅ Excepción de fotos aprobada.");
    } catch (e) {
      console.error("[ERR-OVERRIDE-02]", e);
      showAlert("❌ Error al aprobar la excepción [ERR-OVERRIDE-02].");
    } finally {
      setProcessingId(null);
    }
  };
  // ------------------------------------------------------------

  const [isAppReady, setIsAppReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsAppReady(true), 800);
    return () => clearTimeout(timer);
  }, []);

  // --- NUEVO: Cargar Directorio para sugerencias de Destino ---
  useEffect(() => {
    const loadDirectory = async () => {
      try {
        const snap = await getDocs(collection(db, 'directory'));
        setDirectoryMemory(snap.docs.map(d => d.data()));
      } catch (e) { console.error("Error cargando directorio:", e); }
    };
    if (db) loadDirectory();
  }, [db]);

  const saveNewDestinationToMemory = async (dest) => {
    if (!dest || !dest.trim()) return;
    const cleanDest = dest.trim().toUpperCase();
    const exists = directoryMemory.some(d => d.placeName && d.placeName.trim().toUpperCase() === cleanDest);
    if (!exists) {
      try {
        await addDoc(collection(db, 'directory'), { placeName: cleanDest, contactName: cleanDest, isAutoSaved: true });
        setDirectoryMemory(prev => [...prev, { placeName: cleanDest, contactName: cleanDest }]);
      } catch (e) { console.error("Error auto-guardando destino:", e); }
    }
  };
  // ------------------------------------------------------------

  // --- NUEVO: Motor Anti-Lag (Debounce) para el Buscador ---
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      setSearchTerm(localSearchTerm);
    }, 400); // La app espera 400ms después de que dejas de teclear para buscar
    return () => clearTimeout(delayDebounceFn);
  }, [localSearchTerm]);
  // ----------------------------------------------------------

  // --- NUEVO: Auto-reprogramar traslados atrasados al día actual ---
  useEffect(() => {
    if (!jobs || jobs.length === 0 || !db) return;
    // Solo permitimos que la app del 'admin' dispare la actualización para evitar 
    // múltiples sobreescrituras en Firebase si hay varios conductores conectados
    if (role !== 'admin') return;

    const todayStr = getLocalDateString();
    const todayTime = new Date();
    todayTime.setHours(0, 0, 0, 0);

    const lateJobs = jobs.filter(j => {
      if (!j.scheduledDate) return false;
      if (j.status === 'completed' || j.status === 'failed') return false;

      // Si ya está en proceso (el conductor lo inició pero pasó la hora media noche), no lo tocamos
      const isStarted = ['picked_up', 'arrived_destination', 'arrived_prt', 'prt_done'].includes(j.phase);
      if (isStarted) return false;

      const [y, m, d] = j.scheduledDate.split('-');
      const schedDate = new Date(y, m - 1, d);
      schedDate.setHours(0, 0, 0, 0);

      // Si ya intentamos reprogramarlo y falló/pasó, no volvemos a intentarlo para evitar spam
      if (attemptedReschedules.current.has(j.id)) return false;

      return schedDate.getTime() < todayTime.getTime();
    });

    lateJobs.forEach(job => {
      attemptedReschedules.current.add(job.id);
      updateDoc(doc(db, 'transport_jobs', job.id), { scheduledDate: todayStr })
        .catch(e => {
          if (e.code === 'not-found') {
            console.warn(`[ERR-JOBS-01] Documento no encontrado al auto-reprogramar: ${job.id}`);
          } else {
            console.error("[ERR-JOBS-02] Error auto-reprogramando:", e);
          }
        });
    });
  }, [jobs, db, role]);
  // ----------------------------------------------------------

  const getJobIdentifier = (j) => {
    if (j.plate && j.plate !== 'S/N') return j.plate;
    if (j.associatedPlate && j.associatedPlate !== 'S/N') return j.associatedPlate;
    if (j.vin && j.vin !== 'S/N') return j.vin;
    if (j.tripType === 'simple' && j.description) {
      const match = j.description.match(/(PATENTE|VIN)\s+([A-Z0-9]+)/i);
      if (match) return match[2];
    }
    return 'S/N';
  };

  // NUEVO: Diccionario histórico inteligente para encontrar la última foto de cada vehículo
  const latestVehiclePhotos = useMemo(() => {
    const photoMap = {};
    // Ordenamos de más nuevo a más viejo para quedarnos con la última foto
    const sortedAll = [...(jobs || [])].sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0));
    sortedAll.forEach(j => {
      const ident = getJobIdentifier(j);
      if (ident && ident !== 'S/N' && !photoMap[ident]) {
        if (j.checklist?.photos?.front) {
          photoMap[ident] = j.checklist.photos.front;
        }
      }
    });
    return photoMap;
  }, [jobs]);

  const notifyClient = async (jobData, statusType) => {
    try {
      if (!jobData.client || jobData.client === 'Sin Cliente') return;
      const q = query(collection(db, 'clients'), where('name', '==', jobData.client));
      const snap = await getDocs(q);
      if (snap.empty) return;

      const clientRecord = snap.docs[0].data();
      const notifs = clientRecord.notifications || {
        creado: false,
        asignado: !!clientRecord.enableNotifications,
        llegada_origen: false,
        en_ruta: !!clientRecord.enableNotifications,
        llegada_destino: false,
        finalizado: !!clientRecord.enableNotifications
      };

      if (!notifs[statusType] || !clientRecord.email) return;

      let driverName = jobData.assignedDriverName || jobData.acceptedByEmail || 'Asignado';
      if (jobData.acceptedByEmail && drivers) {
        const d = drivers.find(x => x.email === jobData.acceptedByEmail);
        if (d) driverName = d.name;
      }

      await authFetch('/api/notify-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: clientRecord.email,
          clientName: clientRecord.name,
          type: statusType,
          jobDetails: {
            id: jobData.id,
            driverName: driverName,
            vehicle: jobData.tripType === 'simple' ? (jobData.description || 'Servicio en Terreno') : (`${jobData.brand || ''} ${jobData.model || ''}`.trim() || 'Vehículo'),
            plate: getJobIdentifier(jobData),
            origin: jobData.origin || 'Origen no especificado',
            destination: jobData.destination || ''
          }
        })
      });
    } catch (e) { console.error("Error al notificar al cliente:", e); }
  };

  // === MOTOR INTELIGENTE DE KILOMETRAJE (Con Ida y Vuelta para RT) ===
  const calculateJobDistance = async (job) => {
    if (!window.google || !window.google.maps) return 'No calculado';
    try {
      const directionsService = new window.google.maps.DirectionsService();

      // 1. Buscador Universal y Blindado (Insensible a mayúsculas/minúsculas)
      const resolveAddress = async (nameToFind, addrFallback, comFallback) => {
        if (!nameToFind) return null;

        const searchName = nameToFind.trim().toLowerCase();

        try {
          // Buscar en Clientes (Intento rápido exacto)
          const clientSnap = await getDocs(query(collection(db, 'clients'), where('name', '==', nameToFind)));
          if (!clientSnap.empty) {
            const cData = clientSnap.docs[0].data();
            if (cData.plusCode) return cData.plusCode;
            if (cData.address) return `${cData.address}, ${cData.commune || 'Santiago'}, Chile`;
          } else {
            // Intento exhaustivo insensible a mayúsculas
            const allClientsSnap = await getDocs(collection(db, 'clients'));
            const foundClient = allClientsSnap.docs.map(d => d.data()).find(c => c.name?.trim().toLowerCase() === searchName);
            if (foundClient) {
              if (foundClient.plusCode) return foundClient.plusCode;
              if (foundClient.address) return `${foundClient.address}, ${foundClient.commune || 'Santiago'}, Chile`;
            }
          }

          // Buscar en el Directorio local ya cargado en RAM (Ultra rápido y sin costo en DB)
          const foundDir = directoryMemory.find(d =>
            (d.placeName && d.placeName.trim().toLowerCase() === searchName) ||
            (d.name && d.name.trim().toLowerCase() === searchName)
          );
          if (foundDir) {
            if (foundDir.plusCode) return foundDir.plusCode;
            if (foundDir.address) return `${foundDir.address}, ${foundDir.commune || 'Santiago'}, Chile`;
          }
        } catch (e) { console.error("Error en resolveAddress:", e); }

        // RESPALDO: Si no hay match, usa las direcciones del formulario o devuelve el texto
        if (addrFallback) return `${addrFallback}, ${comFallback || 'Santiago'}, Chile`;
        return nameToFind;
      };

      let orig = await resolveAddress(job.origin, job.originAddress, job.originCommune);

      // LIMPIEZA: Extraer correctamente la PRT y el Destino Final manejando 1, 2 o 3 tramos con flechas "->"
      let rawDest = job.destination || job.destName || '';
      let prtName = rawDest;
      let finalDestAfterPrt = null;

      if (job.tripType === 'revision' && rawDest.includes('->')) {
        const parts = rawDest.split('->').map(p => p.trim()).filter(Boolean);
        // Buscar qué fragmento es la PRT
        const prtIndex = parts.findIndex(p => p.toLowerCase().includes('prt') || p.toLowerCase().includes('planta') || p.toLowerCase().includes('revision'));

        if (prtIndex !== -1) {
          prtName = parts[prtIndex];
          if (prtIndex + 1 < parts.length) {
            finalDestAfterPrt = parts[parts.length - 1]; // Toma el último destino real
          }
        } else {
          // Si nadie dice PRT, asumimos por estructura
          if (parts.length >= 3) {
            prtName = parts[1];
            finalDestAfterPrt = parts[2];
          } else if (parts.length === 2) {
            prtName = parts[0];
            finalDestAfterPrt = parts[1];
          }
        }
      }

      let dest = await resolveAddress(prtName, job.destAddress, job.destCommune);

      // Tratamiento especial a la Base de Datos de PRTs
      if (job.tripType === 'revision') {
        try {
          const prtSnap = await getDocs(query(collection(db, 'prts'), where('name', '==', prtName)));
          if (!prtSnap.empty) {
            const pData = prtSnap.docs[0].data();
            if (pData.plusCode) dest = pData.plusCode;
            else if (pData.address) dest = `${pData.address}, ${pData.comuna || 'Santiago'}, Chile`;
          } else {
            // Búsqueda exhaustiva insensible a mayúsculas
            const allPrtsSnap = await getDocs(collection(db, 'prts'));
            const foundPrt = allPrtsSnap.docs.map(d => d.data()).find(p => p.name?.trim().toLowerCase() === prtName.toLowerCase().trim());
            if (foundPrt) {
              if (foundPrt.plusCode) dest = foundPrt.plusCode;
              else if (foundPrt.address) dest = `${foundPrt.address}, ${foundPrt.comuna || 'Santiago'}, Chile`;
            }
          }
        } catch { /* ignore */ }
      }

      // PRECAUCIÓN: No arruinar los Plus Codes agregándoles ", Chile" (Los Plus Codes usan un signo '+')
      if (orig && !orig.toLowerCase().includes('chile') && !orig.includes('+')) orig += ', Chile';
      if (dest && !dest.toLowerCase().includes('chile') && !dest.includes('+')) dest += ', Chile';

      if (!orig || !dest) return 'No calculado';

      let returnDest = null;

      // 2. Lógica Inteligente para el Retorno (Tramo 2: PRT -> Destino Final)
      if (job.tripType === 'revision') {
        const returnOpt = job.checklist?.rtReturnOption || job.draft?.formData?.rtReturnOption;
        const typedDest = job.checklist?.rtReturnDestination || job.draft?.formData?.rtReturnDestination || '';
        const cleanFinalDest = finalDestAfterPrt ? finalDestAfterPrt.toLowerCase().trim() : '';
        const cleanOrigin = job.origin ? job.origin.toLowerCase().trim() : '';

        // Verificar si el destino final es literalmente el mismo que el origen original
        const isExplicitOrigin = returnOpt === 'origin' ||
          ((returnOpt === 'other' || returnOpt === 'destination') && typedDest && cleanOrigin && typedDest.toLowerCase().trim() === cleanOrigin) ||
          (!returnOpt && cleanFinalDest && cleanOrigin && cleanFinalDest === cleanOrigin);

        if (isExplicitOrigin) {
          // 🔥 EL SECRETO: Si vuelve al origen, usamos EXACTAMENTE la variable `orig` (que ya contiene el Plus Code válido)
          returnDest = orig;
        } else if ((returnOpt === 'other' || returnOpt === 'destination') && typedDest) {
          let resolvedRet = await resolveAddress(typedDest, null, null);
          if (resolvedRet && !resolvedRet.toLowerCase().includes('chile') && !resolvedRet.includes('+')) resolvedRet += ', Chile';
          returnDest = resolvedRet;
        } else if (cleanFinalDest && cleanFinalDest !== prtName.toLowerCase().trim() && !cleanFinalDest.includes('prt')) {
          // Hay un destino en las flechas y NO es la PRT de nuevo
          let resolvedRet = await resolveAddress(finalDestAfterPrt, null, null);
          if (resolvedRet && !resolvedRet.toLowerCase().includes('chile') && !resolvedRet.includes('+')) resolvedRet += ', Chile';
          returnDest = resolvedRet;
        } else {
          // Fallback ultra-seguro: Ante cualquier texto extraño o ambiguo, fuerza el regreso al Origen
          returnDest = orig;
        }
      }

      const getMeters = (from, to) => new Promise((resolve, reject) => {
        const request = {
          origin: from,
          destination: to,
          travelMode: 'DRIVING',
          region: 'CL'
        };
        console.log("📍 GOOGLE MAPS CALCULANDO RUTA:");
        console.log("   🔴 DESDE:", from);
        console.log("   🟢 HASTA:", to);
        directionsService.route(request, (result, status) => {
          if (status === 'OK' && result.routes && result.routes.length > 0) {
            resolve(result.routes[0].legs[0].distance.value);
          } else {
            reject(new Error('Ruta no encontrada'));
          }
        });
      });

      // Tramo 1 (km1): Origen -> PRT
      let totalMeters = await Promise.race([
        getMeters(orig, dest),
        new Promise((_, r) => setTimeout(() => r(new Error('Timeout')), 4000))
      ]).catch(() => 'Error');

      // Tramo 2 (km2): PRT -> Destino Final
      if (typeof totalMeters === 'number' && job.tripType === 'revision' && returnDest) {
        await new Promise(r => setTimeout(r, 600)); // Delay para no saturar la API
        let returnMeters = await Promise.race([
          getMeters(dest, returnDest),
          new Promise((_, r) => setTimeout(() => r(new Error('Timeout')), 4500))
        ]).catch(() => 'Error');

        if (typeof returnMeters === 'number') {
          totalMeters += returnMeters;
        }
      }

      if (typeof totalMeters === 'number') {
        return (totalMeters / 1000).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';
      }
      return 'No calculado';
    } catch {
      return 'No calculado';
    }
  };

  const updatePhase = async (job, phase, extra = {}) => {
    if (processingId) return;
    setProcessingId(`${job.id}-${phase}`);
    try {
      let finalExtra = { ...extra };

      if (phase === 'arrived_destination' || phase === 'arrived_prt') {
        // eslint-disable-next-line react-hooks/purity
        if (!job.arrivedDestinationAt) finalExtra.arrivedDestinationAt = Date.now();
        finalExtra.drivenDistance = await calculateJobDistance({ ...job, ...finalExtra });

        if (phase === 'arrived_prt' && (!job.checklist || !job.checklist.prtArrivalTime)) {
          finalExtra['checklist.prtArrivalTime'] = Date.now();
        }
      }

      await updateDoc(doc(db, 'transport_jobs', job.id), { phase, ...finalExtra });

      if (phase === 'arrived_pickup') notifyClient(job, 'llegada_origen');
      if (phase === 'picked_up') notifyClient(job, 'en_ruta');

      if (phase === 'arrived_prt') notifyClient(job, 'llegada_prt');
      if (phase === 'prt_done') {
        if (extra.prt_result === 'rechazado') notifyClient(job, 'rt_rechazada');
        else notifyClient(job, 'rt_aprobada');
      }

      if (phase === 'arrived_destination') {
        if (job.tripType === 'revision' && job.phase === 'prt_done') {
          // Si viene saliendo de la PRT, es llegada a destino
          notifyClient(job, 'llegada_destino');
        } else {
          notifyClient(job, 'llegada_destino');
        }
      }
    } catch (e) {
      console.error(e); showAlert("[ERR-PHASE-UPDATE-01] Error de conexión al actualizar fase.");
    } finally {
      setTimeout(() => setProcessingId(null), 300);
    }
  };

  // === NUEVO: FUNCIÓN PARA DESHACER FASE ===
  const handleUndoPhase = async (job) => {
    if (processingId) return;

    let prevPhase = null;
    let updates = {};

    switch (job.phase) {
      case 'arrived_pickup':
        prevPhase = deleteField();
        updates.arrivedPickupAt = deleteField();
        break;
      case 'picked_up':
        prevPhase = 'arrived_pickup';
        updates.pickedUpAt = deleteField();
        updates.waitTimeMinutes = deleteField();
        break;
      case 'arrived_prt':
        prevPhase = 'picked_up';
        updates.arrivedDestinationAt = deleteField();
        updates.drivenDistance = deleteField();
        break;
      case 'prt_done':
        prevPhase = 'arrived_prt';
        updates.prt_result = deleteField();
        updates.prt_reason = deleteField();
        break;
      case 'arrived_destination':
        prevPhase = job.tripType === 'revision' ? 'prt_done' : 'picked_up';
        updates.arrivedDestinationAt = deleteField();
        updates.drivenDistance = deleteField();
        break;
      default:
        return showAlert("No hay ningún paso anterior para deshacer.");
    }

    showConfirm("¿Estás seguro de deshacer el último estado y volver un paso atrás?", async () => {
      setProcessingId(`${job.id}-undo`);
      try {
        await updateDoc(doc(db, 'transport_jobs', job.id), { phase: prevPhase, ...updates });
        showAlert("⏪ Paso atrás realizado con éxito.");
        setMenuOpenId(null);
      } catch (e) {
        console.error(e);
        showAlert("Error al deshacer el estado [ERR-UNDO-PHASE-01].");
      } finally {
        setProcessingId(null);
      }
    });
  };
  // ==========================================

  const handleAcceptJob = async (job) => {
    if (processingId) return;
    setProcessingId(`${job.id}-accept`);
    try {
      await runTransaction(db, async (tx) => {
        const jobRef = doc(db, 'transport_jobs', job.id);
        const jobSnap = await tx.get(jobRef);
        if (!jobSnap.exists() || jobSnap.data().status !== 'pending') {
          throw new Error('JOB_ALREADY_TAKEN');
        }
        tx.update(jobRef, { status: 'accepted', acceptedByEmail: currentUserEmail });
      });

      notifyClient({ ...job, acceptedByEmail: currentUserEmail }, 'asignado');

      const driverName = drivers?.find(d => d.email === currentUserEmail)?.name || currentUserEmail;

      authFetch('/api/notify-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'job_accepted',
          driverName: driverName,
          jobDetails: {
            client: job.client || 'Sin Cliente',
            vehicle: job.tripType === 'simple' ? (job.description || 'Servicio en Terreno') : (`${job.brand || ''} ${job.model || ''}`.trim() || 'Servicio'),
            plate: getJobIdentifier(job),
            origin: job.origin || 'No especificado'
          }
        })
      }).catch(err => console.warn("Aviso al admin falló:", err));

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err?.message === 'JOB_ALREADY_TAKEN') {
        showAlert("⚠️ [ERR-JOBS-ACCEPT-TAKEN] Este traslado ya fue tomado por otro conductor o cancelado.");
      } else {
        console.error("[ERR-JOBS-ACCEPT-01]", err);
        showAlert(`❌ Error al aceptar traslado [ERR-JOBS-ACCEPT-01]: ${err.message || 'Error de conexión'}`);
      }
    } finally {
      setTimeout(() => setProcessingId(null), 300);
    }
  };

  const handleEasyUploadClick = async (job) => {
    if (processingId) return;
    if (job.status === 'pending') {
      setProcessingId(`${job.id}-easy`);
      try {
        await updateDoc(doc(db, 'transport_jobs', job.id), {
          status: 'accepted',
          acceptedByEmail: currentUserEmail
        });
        onStartChecklist({ ...job, status: 'accepted', acceptedByEmail: currentUserEmail });
      } catch (e) {
        console.error('[ERR-EASY-ACCEPT-01] Error al abrir trabajo en Modo Fácil:', e);
        showAlert('❌ Error al abrir el trabajo [ERR-EASY-ACCEPT-01].');
      } finally {
        setProcessingId(null);
      }
      return;
    }
    onStartChecklist(job);
  };

  const now = new Date();
  const isAdminView = role === 'admin';
  const isEasyDriverView = Boolean(isEasyMode && !isAdminView);

  const myFleetGroups = jobs.filter(j =>
    ((j.status === 'pending' && j.assignedEmails?.includes(currentUserEmail)) ||
      ((j.status === 'accepted' || j.status === 'pending_guide') && j.acceptedByEmail === currentUserEmail)) &&
    j.fleetGroup
  ).map(j => j.fleetGroup);

  const filteredJobs = jobs.filter(job => {
    if (job.isArchived) return false; // <-- NUEVO: Oculta los purgados de la interfaz pero mantienen las estadísticas

    if (!isAdminView) {
      // NUEVO: Ocultar inmediatamente trabajos aceptados por otros (salvo que sea un convoy donde ya participes)
      if ((job.status === 'accepted' || job.status === 'pending_guide' || job.status === 'completed' || job.status === 'failed') && job.acceptedByEmail !== currentUserEmail) {
        const isMyFleet = job.fleetGroup && myFleetGroups.includes(job.fleetGroup);
        if (!isMyFleet) return false;
      }

      const isMine = (job.status === 'pending' && job.assignedEmails?.includes(currentUserEmail)) ||
        ((job.status === 'accepted' || job.status === 'pending_guide') && job.acceptedByEmail === currentUserEmail) ||
        (job.status === 'requested' && job.requestedBy === currentUserEmail) ||
        ((job.status === 'completed' || job.status === 'failed') && job.acceptedByEmail === currentUserEmail);
      const isMyFleet = job.fleetGroup && myFleetGroups.includes(job.fleetGroup);
      if (!isMine && !isMyFleet) return false;
    }

    if (!job.createdAt) return true;
    if (!isAdminView) {
      const sevenDays = 7 * 24 * 60 * 60 * 1000;
      if ((now.getTime() - job.createdAt) > sevenDays) return false;
    } else {
      const sixtyDays = 60 * 24 * 60 * 60 * 1000;
      if ((now.getTime() - job.createdAt) > sixtyDays) return false;
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchPlate = (job.plate || job.associatedPlate || '').toLowerCase().includes(term);
      const matchBrand = (job.brand || '').toLowerCase().includes(term);
      const matchModel = (job.model || '').toLowerCase().includes(term);
      const matchClient = (job.client || '').toLowerCase().includes(term);
      const matchOrigin = (job.origin || '').toLowerCase().includes(term);
      const matchDest = (job.destination || job.destName || '').toLowerCase().includes(term);

      if (!matchPlate && !matchBrand && !matchModel && !matchClient && !matchOrigin && !matchDest) return false;
    }
    return true;
  });

  const sortedJobs = [...filteredJobs].sort((a, b) => {
    const adminOrder = { requested: 1, pending: 2, accepted: 3, pending_guide: 3, completed: 4, failed: 4 };
    const driverOrder = { accepted: 1, pending_guide: 1, requested: 2, pending: 3, completed: 4, failed: 4 };
    const order = isAdminView ? adminOrder : driverOrder;
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    if (a.status === 'completed' || a.status === 'failed') return (b.completedAt || b.createdAt) - (a.completedAt || a.createdAt);

    // NUEVO: Prioridad Urgente bypass a la fecha (los sube al inicio de su lista)
    if (a.isUrgent && !b.isUrgent) return -1;
    if (!a.isUrgent && b.isUrgent) return 1;

    const getValidTime = (dateStr, fallback) => {
      if (!dateStr) return fallback || 0;
      const time = new Date(dateStr).getTime();
      return isNaN(time) ? fallback || 0 : time;
    };
    return getValidTime(a.scheduledDate, a.createdAt) - getValidTime(b.scheduledDate, b.createdAt);
  });

  const activeJobs = sortedJobs.filter(j => j.status === 'requested' || j.status === 'pending' || j.status === 'accepted' || j.status === 'pending_guide');
  const historyJobs = sortedJobs.filter(j => j.status === 'completed' || j.status === 'failed');

  const isToday = (timestamp) => {
    if (!timestamp) return false;
    const d = new Date(timestamp);
    const today = new Date();
    return d.getDate() === today.getDate() && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
  };

  const todayHistoryJobs = historyJobs.filter(j => isToday(j.completedAt || j.createdAt));
  const olderHistoryJobs = historyJobs.filter(j => !isToday(j.completedAt || j.createdAt));

  const requestedJobsList = activeJobs.filter(j => j.status === 'requested');
  const pendingJobsList = activeJobs.filter(j => j.status === 'pending');
  const inProgressJobsList = activeJobs.filter(j => j.status === 'accepted' || j.status === 'pending_guide');

  const handleApproveRequest = async (job) => {
    if (processingId) return;
    setProcessingId(`${job.id}-approve`);
    try {
      await updateDoc(doc(db, 'transport_jobs', job.id), { status: 'pending' });
      showAlert("✅ Solicitud aprobada. El trabajo ha sido publicado a la flota.");
    } catch (e) {
      console.error(e); showAlert("Error al aprobar.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectRequest = async (job) => {
    showConfirm("¿Rechazar y eliminar esta solicitud de trabajo permanentemente?", async () => {
      try { await deleteDoc(doc(db, 'transport_jobs', job.id)); showAlert("❌ Solicitud rechazada y eliminada."); }
      catch (e) { console.error(e); }
    });
  };

  const handleDeleteJob = async (jobId) => {
    showConfirm("¿Estás seguro de eliminar este trabajo definitivamente?", async () => {
      try {
        const targetJob = (jobs || []).find(j => j.id === jobId);
        if (targetJob && (targetJob.status === 'completed' || targetJob.status === 'failed')) {
          await saveJobToMonthlyStatsBeforeDelete(db, targetJob, drivers);
        }
        await deleteDoc(doc(db, 'transport_jobs', jobId));
        showAlert("✅ Traslado eliminado. Sus datos numéricos quedaron resguardados en Estadísticas.");
      } catch (e) {
        console.error("[ERR-DELETE-JOB-01] Error eliminando traslado:", e);
        showAlert("[ERR-DELETE-JOB-01] Error al eliminar el traslado. Revisa tu conexión.");
      }
    });
  };

  const handleFailJob = async (job, reason) => {
    if (processingId) return;
    setProcessingId(`${job.id}-fail`);
    try {
      await updateDoc(doc(db, 'transport_jobs', job.id), {
        status: 'failed',
        failedReason: reason,
        completedAt: Date.now()
      });
      showAlert("❌ Trabajo marcado como fallido/cancelado.");
      setJobToFail(null);
    } catch (error) {
      console.error(error);
      showAlert("Error al cancelar el trabajo.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleDuplicateJob = (job) => {
    setDupPromptJob(job);
    setDupMode('clone');
    setDupDestination('');
    setDupDriverEmails([]); // LIMPIA EL ARREGLO MÚLTIPLE
  };

  const executeDuplicate = async () => {
    if (dupMode === 'continue' && !dupDestination.trim() && dupPromptJob.tripType !== 'simple') {
      return showAlert("Debes ingresar el nuevo destino para continuar la ruta.");
    }
    setProcessingId(`dup-${dupPromptJob.id}`);

    try {
      if (dupMode === 'scratch') {
        safeStorageSetJson('app_newJobDraft', {
          brand: dupPromptJob.brand,
          model: dupPromptJob.model,
          plate: dupPromptJob.plate,
          vin: dupPromptJob.vin,
          vehicleType: dupPromptJob.vehicleType
        });
        if (onNewJob) onNewJob('traslado');
        setDupPromptJob(null);
        return;
      }

      let origin = dupPromptJob.origin || '';
      let destination = dupPromptJob.destination || '';

      if (dupMode === 'return') {
        origin = dupPromptJob.tripType === 'revision' ? 'Planta PRT' : (dupPromptJob.destination || dupPromptJob.origin);
        destination = dupPromptJob.origin || '';
      } else if (dupMode === 'continue') {
        origin = dupPromptJob.tripType === 'revision' ? 'Planta PRT' : (dupPromptJob.destination || dupPromptJob.origin);
        destination = dupDestination.trim();
        saveNewDestinationToMemory(destination);
      }

      let assignedDrivers = [];
      let assignedEmails = [];

      if (dupDriverEmails.length > 0) {
        // BUSCA Y ASIGNA A TODOS LOS CONDUCTORES SELECCIONADOS
        assignedDrivers = drivers
          .filter(d => dupDriverEmails.includes(d.email))
          .map(d => ({ id: d.id, name: d.name, email: d.email }));
        assignedEmails = dupDriverEmails;
      }

      const isRequestMode = role !== 'admin';
      const finalStatus = isRequestMode ? 'requested' : 'pending';

      const cloneJob = {
        client: dupPromptJob.client || '',
        brand: dupPromptJob.brand || '',
        model: dupPromptJob.model || '',
        vin: dupPromptJob.vin || '',
        plate: dupPromptJob.plate || '',
        associatedPlate: dupPromptJob.associatedPlate || '',
        isPintura: dupPromptJob.isPintura || false,
        qtyPintura: dupPromptJob.qtyPintura || 0,
        isGrabado: dupPromptJob.isGrabado || false,
        qtyGrabado: dupPromptJob.qtyGrabado || 0,
        tripType: dupPromptJob.tripType || 'viaje',
        description: dupPromptJob.description || '',
        origin: origin,
        destination: destination,
        assignedDrivers: assignedDrivers,
        assignedEmails: assignedEmails,
        status: finalStatus,
        requestedBy: isRequestMode ? currentUserEmail : null,
        createdAt: Date.now()
      };

      await addDoc(collection(db, 'transport_jobs'), cloneJob);
      showAlert(isRequestMode ? "✅ Solicitud enviada. Esperando aprobación del administrador." : "✅ Nuevo traslado creado con éxito. Revisa la lista de pendientes.");
      setDupPromptJob(null);
    } catch (e) {
      console.error(e);
      showAlert("Error al crear el nuevo traslado.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleCreateFleet = async () => {
    if (fleetSelectedIds.length < 2) return showAlert("Selecciona al menos 2 vehículos para formar un convoy.");
    setProcessingId('create-fleet');
    try {
      const newFleetId = `FLT-${Date.now()}`;
      for (const jId of fleetSelectedIds) {
        await updateDoc(doc(db, 'transport_jobs', jId), { fleetGroup: newFleetId });
      }
      showAlert("✅ Convoy de Flota creado exitosamente. La Firma Masiva está habilitada para este grupo.");
      setShowFleetModal(false);
      setFleetSelectedIds([]);
    } catch (e) {
      console.error(e);
      showAlert("Error al agrupar los vehículos.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleBulkSignSubmit = async () => {
    if (bulkSelectedIds.length === 0) return showAlert("Selecciona al menos un vehículo para entregar.");
    if (!bulkReceiverName || !bulkSignature) return showAlert("Falta el nombre del receptor o la firma.");

    setProcessingId('bulk-sign');
    try {
      for (const jId of bulkSelectedIds) {
        const jobToClose = inProgressJobsList.find(j => j.id === jId);
        if (!jobToClose) continue;

        const draftData = jobToClose.draft?.formData || {};
        const existingPhotos = draftData.photos || jobToClose.checklist?.photos || {};

        const mergedChecklist = {
          ...(jobToClose.checklist || {}),
          ...(jobToClose.draft?.formData || {}),
          client: jobToClose.client || draftData.client || jobToClose.checklist?.client || '',
          brand: jobToClose.brand || draftData.brand || jobToClose.checklist?.brand || '',
          model: jobToClose.model || draftData.model || jobToClose.checklist?.model || '',
          plateOrVin: jobToClose.plate || jobToClose.vin || jobToClose.associatedPlate || draftData.plateOrVin || jobToClose.checklist?.plateOrVin || '',
          origin: jobToClose.origin || draftData.origin || jobToClose.checklist?.origin || '',
          destination: jobToClose.destination || draftData.destination || jobToClose.checklist?.destination || '',
          fuelLevel: draftData.fuelLevel || jobToClose.checklist?.fuelLevel || 50,
          photos: existingPhotos,
          docs: draftData.docs || jobToClose.checklist?.docs || {},
          observations: draftData.observations || jobToClose.checklist?.observations || 'Entrega masiva de flota.',
          receiverName: bulkReceiverName,
          receiverRut: bulkReceiverRut,
          noReception: false,
          signatureData: bulkSignature,
          assignedDriverName: drivers?.find(d => d.email === jobToClose.acceptedByEmail)?.name || jobToClose.acceptedByEmail
        };

        await updateDoc(doc(db, 'transport_jobs', jId), {
          status: 'completed',
          // eslint-disable-next-line react-hooks/purity
          completedAt: Date.now(),
          checklist: mergedChecklist,
          phase: jobToClose.tripType === 'revision' ? 'prt_done' : 'arrived_destination',
          draft: deleteField()
        });

        notifyClient({ ...jobToClose, acceptedByEmail: jobToClose.acceptedByEmail, assignedDriverName: mergedChecklist.assignedDriverName }, 'finalizado');
      }

      showAlert(`✅ ${bulkSelectedIds.length} traslados finalizados exitosamente con una sola firma.`);
      setShowBulkSign(false);
      setBulkSelectedIds([]);
      setBulkReceiverName('');
      setBulkReceiverRut('');
      setBulkSignature(null);
    } catch (e) {
      console.error(e);
      showAlert("Error crítico al procesar la firma masiva. Verifica tu conexión.");
    } finally {
      setProcessingId(null);
    }
  };

  // Función Individual de Recálculo (Usa el mismo motor inteligente)
  const handleSingleRecalculate = async (job) => {
    if (!window.google || !window.google.maps) return showAlert("La API de Google Maps no está disponible.");
    setProcessingId(`${job.id}-recalc-km`);

    try {
      const dist = await calculateJobDistance(job);
      if (dist !== 'No calculado') {
        await updateDoc(doc(db, 'transport_jobs', job.id), { drivenDistance: dist });
        showAlert("✅ Kilómetros recalculados con éxito para este traslado.");
      } else {
        showAlert("❌ Maps no pudo trazar la ruta con esas direcciones.");
      }
    } catch {
      showAlert("❌ Error al procesar la ruta.");
    } finally {
      setProcessingId(null);
    }
  };
  const buildPDFDoc = async (job) => {
    try {
      const { buildPDFDoc: masterPDFBuilder } = await import('../../utils/pdfGenerator');
      return await masterPDFBuilder(job, false, drivers);
    } catch (error) {
      if (
        error.message && (
          error.message.toLowerCase().includes('failed to fetch dynamically imported module') ||
          error.message.toLowerCase().includes('text/html') ||
          error.message.toLowerCase().includes('mime type')
        )
      ) {
        window.location.reload();
        return new Promise(() => { });
      }
      throw error;
    }
  };

  const getDStr = j => j.scheduledDate ? formatDateDisplay(j.scheduledDate) : formatDateDisplay(getLocalDateString());

  const handleCopyWhatsApp = async (job) => {
    const dateStr = getDStr(job);
    const dateShort = dateStr.substring(0, 5);
    const jobPlate = getJobIdentifier(job);
    const text = generateWhatsAppText(job, dateShort, jobPlate);

    const success = await copyTextToClipboard(text);
    updateDoc(doc(db, 'transport_jobs', job.id), { sharedCount: (job.sharedCount || 0) + 1 }).catch(e => console.log(e));
    if (success) {
      showAlert("✅ Formato copiado al portapapeles. Listo para pegar en WhatsApp.");
    } else {
      showAlert("❌ [ERR-CLIP-01] Tu navegador bloqueó el copiado automático.");
    }
    setMenuOpenId(null);
  };
  const cpyWapp = handleCopyWhatsApp;

  const generatePDF = async (job) => {
    if (processingId) return;
    setProcessingId(`${job.id}-pdf`);
    try {
      const docPDF = await buildPDFDoc(job);
      const cleanPlate = getJobIdentifier(job);
      const fileName = generateStandardFileName(job, getDStr(job), cleanPlate);
      docPDF.save(fileName);
    } catch (e) {
      console.error(e);
      showAlert("Error PDF: " + (e.message || e.toString() || 'Falla desconocida'));
    }
    finally { setProcessingId(null); }
  };

  const handleShareWhatsAppPDF = async (job) => {
    if (processingId) return;
    setProcessingId(`${job.id}-wapp`);

    updateDoc(doc(db, 'transport_jobs', job.id), {
      sharedCount: (job.sharedCount || 0) + 1
    }).catch(e => console.log("Error contador:", e));

    try {
      const dateStrForFile = getDStr(job);
      const dateShort = dateStrForFile.substring(0, 5);
      const cleanPlate = getJobIdentifier(job);

      const fileName = generateStandardFileName(job, dateStrForFile, cleanPlate);
      const textToShare = generateWhatsAppText(job, dateShort, cleanPlate);

      // Copiamos el texto al portapapeles con saltos de línea Unix (\n) limpios compatibles con iPhone y Android
      const copiedOk = await copyTextToClipboard(textToShare);

      const docPDF = await buildPDFDoc(job);
      const pdfBlob = docPDF.output('blob');
      const file = new File([pdfBlob], fileName, { type: 'application/pdf' });

      if (getPlatformConfig().share.alwaysUseTwoStepPdfModal) {
        // En iOS/Safari, mostrar el panel de envío garantiza interacción síncrona para navigator.share
        // y ofrece envío directo de texto por WhatsApp (evitando que el comentario de Share Sheet quite saltos de línea).
        showAlert(null);
        setModalCopied(copiedOk);
        setPdfReadyToShare({ file, fileName, textToShare, docPDF, copiedOk });
      } else if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          showAlert(copiedOk
            ? "Abriendo WhatsApp... Recuerda que el texto ya está copiado, solo debes pegarlo."
            : "Abriendo WhatsApp... (Si no se copió el texto, podrás copiarlo desde el resumen).");
          await navigator.share({
            files: [file]
          });
        } catch (shareError) {
          if (shareError.name !== 'AbortError') {
            // Es muy probable que Safari lo haya bloqueado por falta de interacción síncrona.
            showAlert(null);
            setModalCopied(copiedOk);
            setPdfReadyToShare({ file, fileName, textToShare, docPDF, copiedOk });
          }
        }
      } else {
        showAlert("Tu dispositivo no soporta compartir el archivo directamente. Descargando PDF...");
        docPDF.save(fileName);
      }

    } catch (e) {
      console.error("Error general al intentar compartir:", e);
      // Si ocurre un error real, ahora veremos el motivo técnico exacto en pantalla
      showAlert(`Error técnico: ${e.message || 'No se pudo generar PDF'}`);
    } finally {
      setProcessingId(null);
    }
  };

  const getAssignedJobDestination = (job) => {
    if (!job || !job.destination) return '';
    if (job.destination.includes('->')) {
      const parts = job.destination.split('->').map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return parts.slice(1).join(' -> ');
      }
    }
    const destLower = job.destination.toLowerCase();
    if (!destLower.includes('prt') && !destLower.includes('planta') && !destLower.includes('revision') && !destLower.includes('revisión')) {
      return job.destination.trim();
    }
    return '';
  };


  const jobCardProps = {
    jobs, drivers,
    analyzeJobStatus, getJobIdentifier, vehicles, menuOpenId, setMenuOpenId, isAdminView, isEasyMode: isEasyDriverView, onEasyUpload: handleEasyUploadClick, onEditJob, currentUserEmail, setRelayPromptJob, setForceCloseJob, db, updateDoc, deleteField, doc, showAlert, showConfirm, setJobToFail, latestVehiclePhotos, setFullScreenPhoto, role, processingId, setProcessingId, handleApproveRequest, handleRejectRequest, handleApprovePhotoOverride, handleAcceptJob, setGuideUploadJob, setGuideLink, setGuideFileBase64, updatePhase, setPickupPromptJob, setArrivalPromptJob, setArrivalMileage, setArrivalPhoto, setPrtApproveType, setPrtReturnOpt, setPrtReturnDest, setPrtApprovePromptJob, setPrtPromptJob, onStartChecklist, handleUndoPhase, getRtFinalDestination, LicensePlateBadge, VinPlateBadge, WaitTimerBadge, SwipeButton, AlertCircle, Edit2, MoreVertical, Navigation, Share2, Users, CheckCircle, Truck, X, XCircle, Clock, Car, MapPin, FileText, RefreshCw, Search,
    // FALTANTES QUE CAUSABAN LA PANTALLA BLANCA AL ABRIR EL MENÚ:
    Copy, Trash2, Repeat, FileDown, cpyWapp, handleDuplicateJob, handleDeleteJob, generatePDF, handleShareWhatsAppPDF,
    syncQueue, setExpenseModalJob
  };
  const renderActiveJobCard = (j) => <JobCard key={j.id} j={j} {...jobCardProps} />;

  const historyJobCardProps = {
    jobs, drivers, getJobIdentifier, setSelectedHistoryJob, latestVehiclePhotos, setFullScreenPhoto, auditMode, isAdminView, setEditDateJob, setEditKmJob, setEditDriverJob, handleSingleRecalculate, processingId, onEditJob, handleDuplicateJob, generatePDF, handleShareWhatsAppPDF, handleDeleteJob, updateDoc, doc, deleteField, db, showConfirm, showAlert, getRtFinalDestination, LicensePlateBadge, VinPlateBadge, AlertCircle, Navigation, Edit2, MapPin, FileText, Clock, MapIcon, CheckCircle, Repeat, FileDown, Trash2, Share2,
    // FALTANTES DE SEGURIDAD EN EL HISTORIAL:
    Copy, MoreVertical, cpyWapp, setExpenseModalJob
  };
  const renderHistoryJobCard = (j) => <HistoryJobCard key={j.id} j={j} {...historyJobCardProps} />;

  const downloadJobsAsZip = async (jobsList, zipNamePrefix) => {
    const JSZip = await new Promise((resolve, reject) => {
      if (window.JSZip) return resolve(window.JSZip);
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      script.onload = () => resolve(window.JSZip);
      script.onerror = () => reject(new Error('[ERR-ZIP-LOAD-01] No se pudo cargar la librería JSZip.'));
      document.body.appendChild(script);
    });

    const zip = new JSZip();
    for (const job of jobsList) {
      const docPDF = await buildPDFDoc(job);
      const cleanPlate = getJobIdentifier(job);
      const fileName = generateStandardFileName(job, getDStr(job), cleanPlate);
      zip.file(fileName, docPDF.output('blob'));
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${zipNamePrefix}_${getLocalDateString()}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const executeDriveBackupFlow = async (driveConfig, jobsList, modalTitle = 'Respaldando PDFs en Google Drive') => {
    driveBackupCancelRef.current = false;
    setDriveBackupModal({
      open: true,
      title: modalTitle,
      subtitle: `Destino: ${driveConfig.rootFolderName || 'CHECKLIST LOGISTICA TS'} / MES / DÍA`,
      current: 0,
      total: jobsList.length,
      fileName: '',
      targetPath: driveConfig.rootFolderName || 'CHECKLIST LOGISTICA TS',
      phase: 'generating',
      uploaded: 0,
      skipped: 0,
      failed: 0,
      finished: false,
      cancelled: false,
      errors: []
    });

    const summary = await backupJobsToDrive(driveConfig, jobsList, {
      buildPDFDoc,
      getJobIdentifier,
      getDStr,
      generateStandardFileName,
      shouldCancel: () => driveBackupCancelRef.current,
      onProgress: (progress) => {
        setDriveBackupModal((prev) => (prev ? { ...prev, ...progress } : prev));
      }
    });

    await saveDriveBackupStatus(
      db,
      {
        total: summary.total,
        uploaded: summary.uploaded,
        skipped: summary.skipped,
        failed: summary.failed,
        cancelled: summary.cancelled
      },
      currentUserEmail
    );

    setDriveBackupModal((prev) =>
      prev
        ? {
            ...prev,
            finished: true,
            cancelled: summary.cancelled,
            uploaded: summary.uploaded,
            skipped: summary.skipped,
            failed: summary.failed,
            errors: summary.errors
          }
        : prev
    );

    return summary;
  };

  const consolidateAndDeleteJobs = async (jobsList) => {
    // 1. Agrupar traslados a eliminar por mes para resguardo independiente permanente en estadísticas
    const { getDoc, setDoc } = await import('firebase/firestore');
    const jobsByMonth = {};

    jobsList.forEach(j => {
      if (j.status === 'completed' || j.status === 'failed') {
        const key = getMonthKey(j.completedAt || j.createdAt);
        if (key) {
          if (!jobsByMonth[key]) jobsByMonth[key] = [];
          jobsByMonth[key].push(j);
        }
      }
    });

    // Guardar estadísticas estáticas y resúmenes ligeros en monthly_stats (sin fotos ni checklists pesados)
    for (const [monthKey, monthJobs] of Object.entries(jobsByMonth)) {
      try {
        const statRef = doc(db, 'monthly_stats', monthKey);
        const statSnap = await getDoc(statRef);
        let jobsSummary = statSnap.exists() ? (statSnap.data().jobsSummary || {}) : {};

        monthJobs.forEach(j => {
          const lw = extractLightweightJob(j, drivers);
          if (lw && lw.id) {
            jobsSummary[lw.id] = lw;
          }
        });

        const calculatedStats = calculateStatsFromLightweightJobs(Object.values(jobsSummary));
        await setDoc(statRef, {
          monthKey,
          updatedAt: Date.now(),
          stats: calculatedStats,
          jobsSummary
        }, { merge: true });
      } catch (errMonth) {
        console.error(`[ERR-PURGE-STATS-${monthKey}] Error resguardando estadísticas del mes:`, errMonth);
      }
    }

    // --- PROTECCIÓN MÁXIMA DE FOTOS DE DOCUMENTOS DE VEHÍCULOS ---
    const protectedDocUrls = new Set();
    if (Array.isArray(vehicles)) {
      vehicles.forEach(v => {
        if (v?.docsPhotos && typeof v.docsPhotos === 'object') {
          Object.values(v.docsPhotos).forEach(u => {
            if (typeof u === 'string' && u.trim()) protectedDocUrls.add(u.trim());
          });
        }
        ['soapPhoto', 'rtPhoto', 'gasesPhoto', 'padronPhoto', 'permisoPhoto'].forEach(f => {
          if (typeof v?.[f] === 'string' && v[f].trim()) protectedDocUrls.add(v[f].trim());
        });
      });
    }

    try {
      const vehiclesSnap = await getDocs(collection(db, 'vehicles'));
      vehiclesSnap.docs.forEach(docSnap => {
        const v = docSnap.data();
        if (v?.docsPhotos && typeof v.docsPhotos === 'object') {
          Object.values(v.docsPhotos).forEach(u => {
            if (typeof u === 'string' && u.trim()) protectedDocUrls.add(u.trim());
          });
        }
        ['soapPhoto', 'rtPhoto', 'gasesPhoto', 'padronPhoto', 'permisoPhoto'].forEach(f => {
          if (typeof v?.[f] === 'string' && v[f].trim()) protectedDocUrls.add(v[f].trim());
        });
      });
    } catch (vehErr) {
      console.warn("[ERR-PURGE-DOCS-01] Advertencia leyendo vehículos para proteger fotos:", vehErr);
    }

    // Proteger fotos de documentos presentes en los traslados a purgar
    jobsList.forEach(j => {
      if (j?.checklist?.docsPhotos && typeof j.checklist.docsPhotos === 'object') {
        Object.values(j.checklist.docsPhotos).forEach(u => {
          if (typeof u === 'string' && u.trim()) protectedDocUrls.add(u.trim());
        });
      }
    });

    // Identificar URLs candidatas a ser eliminadas de Storage
    const candidateStorageUrls = new Set();
    jobsList.forEach(j => {
      if (j?.checklist?.photos && typeof j.checklist.photos === 'object') {
        Object.values(j.checklist.photos).forEach(u => {
          if (typeof u === 'string' && u.startsWith('http')) candidateStorageUrls.add(u.trim());
        });
      }
      if (typeof j?.checklist?.signatureData === 'string' && j.checklist.signatureData.startsWith('http')) {
        candidateStorageUrls.add(j.checklist.signatureData.trim());
      }
      if (typeof j?.checklist?.fuelReceipt === 'string' && j.checklist.fuelReceipt.startsWith('http')) {
        candidateStorageUrls.add(j.checklist.fuelReceipt.trim());
      }
      if (typeof j?.checklist?.guiaDespachoPdf === 'string' && j.checklist.guiaDespachoPdf.startsWith('http')) {
        candidateStorageUrls.add(j.checklist.guiaDespachoPdf.trim());
      }
      if (typeof j?.guideUrl === 'string' && j.guideUrl.startsWith('http')) {
        candidateStorageUrls.add(j.guideUrl.trim());
      }
    });

    const isProtectedDocUrl = (url) => {
      if (!url || typeof url !== 'string') return true;
      const trimmed = url.trim();
      if (protectedDocUrls.has(trimmed)) return true;
      const lower = trimmed.toLowerCase();
      return (
        lower.includes('doc_soap') ||
        lower.includes('doc_permiso') ||
        lower.includes('doc_rt') ||
        lower.includes('doc_gases') ||
        lower.includes('doc_padron') ||
        lower.includes('doc_revision')
      );
    };

    const urlsToDelete = Array.from(candidateStorageUrls).filter(url => {
      const isStorage = url.includes('firebasestorage.googleapis.com') || url.includes('firebasestorage.app');
      if (!isStorage) return false;
      return !isProtectedDocUrl(url);
    });

    // Eliminar fotos de Storage en lotes seguros
    let deletedPhotosCount = 0;
    if (urlsToDelete.length > 0) {
      showAlert(`⏳ Eliminando ${urlsToDelete.length} fotos de inspección de Storage...`);
      const BATCH_SIZE = 10;
      for (let i = 0; i < urlsToDelete.length; i += BATCH_SIZE) {
        const batch = urlsToDelete.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(batch.map(async (url) => {
          try {
            const fileRef = ref(storage, url);
            await deleteObject(fileRef);
            deletedPhotosCount++;
          } catch (err) {
            if (err?.code !== 'storage/object-not-found') {
              console.warn('[ERR-PURGE-STORAGE-01] Error al eliminar archivo de storage:', url, err);
            }
          }
        }));
      }
    }

    // Eliminar documentos de Firestore
    showAlert(`⏳ Eliminando ${jobsList.length} traslados de la base de datos...`);
    let deletedJobsCount = 0;
    for (const job of jobsList) {
      await deleteDoc(doc(db, 'transport_jobs', job.id));
      deletedJobsCount++;
    }

    return { deletedJobsCount, deletedPhotosCount };
  };

  const handleBackupAllToDrive = async () => {
    const driveConfig = await loadDriveBackupConfig(db);
    if (!driveConfig.webAppUrl || !isValidAppsScriptUrl(driveConfig.webAppUrl)) {
      return showAlert(
        '⚠️ [ERR-DRIVE-NOT-CFG-01] Google Drive aún no está configurado.\nVe a Configuración → Almacenamiento Nube → Respaldo Automático Google Drive para pegar la URL de tu Google Apps Script.'
      );
    }

    let jobsToDelete = [];
    try {
      showAlert('⏳ Buscando traslados de más de 30 días en la base de datos...');
      const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
      const q = query(collection(db, 'transport_jobs'), where('createdAt', '<', thirtyDaysAgo));
      const snap = await getDocs(q);
      if (snap.empty) {
        return showAlert('No hay traslados de más de 30 días para respaldar y limpiar.');
      }
      jobsToDelete = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (queryErr) {
      console.error('[ERR-DRIVE-QUERY-30D-01]', queryErr);
      return showAlert('❌ [ERR-DRIVE-QUERY-30D-01] Error buscando traslados de más de 30 días en Firestore.');
    }

    const jobsToBackup = jobsToDelete.filter((j) => j.checklist);
    const folderLabel = driveConfig.rootFolderName || 'CHECKLIST LOGISTICA TS';
    showConfirm(
      `⚠️ Respaldar en Drive y Limpiar DB (>30 días)\n\n1. Primero se respaldarán ${jobsToBackup.length} acta(s) PDF de más de 30 días en "${folderLabel} / MES / DÍA" (los PDFs que ya existan se omitirán automáticamente).\n2. Solo si el respaldo completa al 100% sin errores, se consolidarán las estadísticas y se eliminarán ${jobsToDelete.length} traslado(s) (>30 días) y sus fotos de inspección de Storage y Firestore.\n3. Si algún archivo falla o se detiene el proceso, NO se borrará nada.\n4. Los traslados de los últimos 30 días y las fotos de documentos vehiculares (SOAP, RT, etc.) se conservan intactos.`,
      async () => {
        try {
          let backupSummaryNote = '';
          if (jobsToBackup.length > 0) {
            const summary = await executeDriveBackupFlow(
              driveConfig,
              jobsToBackup,
              'Respaldando PDFs (>30 días) en Drive'
            );

            if (summary.cancelled || summary.failed > 0) {
              const reason = summary.cancelled
                ? 'Se detuvo el respaldo antes de terminar.'
                : `${summary.failed} PDF(s) fallaron al subir a Google Drive.`;
              const fallbackJobs = summary.cancelled ? jobsToBackup : summary.failedJobs;

              showConfirm(
                `🛑 [ERR-DRIVE-PURGE-GUARD-01] Limpieza detenida por seguridad: ${reason}\n\n• Subidos: ${summary.uploaded}\n• Ya existían: ${summary.skipped}\n• Errores: ${summary.failed}\n\nNo se eliminó ningún traslado ni foto.\n¿Deseas descargar un ZIP de respaldo con los archivos pendientes (${fallbackJobs.length})?`,
                async () => {
                  try {
                    showAlert(`⏳ Generando ZIP de respaldo (${fallbackJobs.length} archivos)...`);
                    await downloadJobsAsZip(fallbackJobs, 'Respaldo_Pendientes_LogisticAPP');
                    showAlert('✅ ZIP de respaldo descargado. La base de datos se mantuvo intacta.');
                  } catch (zipErr) {
                    console.error('[ERR-DRIVE-ZIP-FALLBACK-01]', zipErr);
                    showAlert('❌ [ERR-DRIVE-ZIP-FALLBACK-01] Error al generar ZIP de respaldo.');
                  }
                }
              );
              return;
            }

            setDriveBackupModal(null);
            backupSummaryNote = ` Respaldo Drive: ${summary.uploaded} subidos, ${summary.skipped} ya existían.`;
            showAlert(`✅ Respaldo 100% completado (${summary.uploaded} subidos, ${summary.skipped} ya existían). Consolidando estadísticas y limpiando DB...`);
          }

          const { deletedJobsCount, deletedPhotosCount } = await consolidateAndDeleteJobs(jobsToDelete);
          showAlert(`✅ Respaldo y Limpieza completados: ${deletedJobsCount} traslado(s) (>30 días) y ${deletedPhotosCount} foto(s) de inspección eliminadas.${backupSummaryNote} Los traslados de los últimos 30 días, estadísticas mensuales y documentos vehiculares (SOAP, RT, etc.) se conservaron intactos.`);
        } catch (err) {
          console.error('[ERR-DRIVE-BACKUP-PURGE-01]', err);
          setDriveBackupModal(null);
          showAlert(`❌ ${err?.message || '[ERR-DRIVE-BACKUP-PURGE-01] Error durante el respaldo y limpieza de DB.'}`);
        }
      }
    );
  };

  const handlePurgeOldJobs = async () => {
    const driveConfig = await loadDriveBackupConfig(db);
    const useDriveBackup = Boolean(
      driveConfig.enabled &&
      driveConfig.backupOnCleanDb !== false &&
      isValidAppsScriptUrl(driveConfig.webAppUrl)
    );
    const folderLabel = driveConfig.rootFolderName || 'CHECKLIST LOGISTICA TS';

    const confirmMessage = useDriveBackup
      ? `⚠️ ¿Estás seguro de limpiar la base de datos?\n\n1. Se respaldarán automáticamente los PDFs (>30 días) en tu Google Drive (${folderLabel} / MES / DÍA).\n2. Si algún archivo falla al subir, la limpieza se detendrá sin borrar nada.\n3. Se consolidarán las estadísticas y se eliminarán los traslados y fotos de inspección de Storage y Firestore (los documentos vehiculares como SOAP, RT, etc. se conservan intactos).`
      : "⚠️ ¿Estás seguro de limpiar la base de datos? Se empaquetará un respaldo ZIP de las actas de más de 30 días, se consolidarán las estadísticas y se eliminarán los traslados y fotos de inspección de Storage y Firestore. Los traslados eliminados seguirán contando como número en el ranking del mes (se reinicia el día 1 de cada mes). Las fotos de documentos de vehículos (SOAP, RT, etc.) se conservarán intactas.\n\nTip: Puedes activar el respaldo automático a Google Drive en Configuración → Almacenamiento Nube.";

    showConfirm(confirmMessage, async () => {
      try {
        showAlert("⏳ Buscando traslados de más de 30 días en la base de datos...");
        const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);

        const q = query(collection(db, 'transport_jobs'), where('createdAt', '<', thirtyDaysAgo));
        const snap = await getDocs(q);

        if (snap.empty) return showAlert("No hay traslados de más de 30 días para eliminar.");

        const allMatchedJobs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const jobsToExport = allMatchedJobs.filter(j => j.checklist);
        let backupSummaryNote = '';

        if (jobsToExport.length > 0) {
          if (useDriveBackup) {
            const summary = await executeDriveBackupFlow(
              driveConfig,
              jobsToExport,
              'Respaldo automático en Google Drive'
            );

            if (summary.cancelled || summary.failed > 0) {
              const reason = summary.cancelled
                ? 'Se detuvo el respaldo antes de terminar.'
                : `${summary.failed} PDF(s) fallaron al subir a Google Drive.`;
              const fallbackJobs = summary.cancelled ? jobsToExport : summary.failedJobs;

              showConfirm(
                `🛑 [ERR-PURGE-DRIVE-GUARD-01] Limpieza detenida por seguridad: ${reason}\n\n• Subidos: ${summary.uploaded}\n• Ya existían: ${summary.skipped}\n• Errores: ${summary.failed}\n\nNo se eliminó ningún traslado ni foto.\n¿Deseas descargar un ZIP de respaldo con los archivos pendientes (${fallbackJobs.length})?`,
                async () => {
                  try {
                    showAlert(`⏳ Generando ZIP de respaldo (${fallbackJobs.length} archivos)...`);
                    await downloadJobsAsZip(fallbackJobs, 'Respaldo_Pendientes_LogisticAPP');
                    showAlert('✅ ZIP de respaldo descargado. La base de datos se mantuvo intacta.');
                  } catch (zipErr) {
                    console.error('[ERR-PURGE-ZIP-FALLBACK-01]', zipErr);
                    showAlert('❌ [ERR-PURGE-ZIP-FALLBACK-01] Error al generar ZIP de respaldo.');
                  }
                }
              );
              return;
            }

            setDriveBackupModal(null);
            backupSummaryNote = ` Respaldo Drive: ${summary.uploaded} subidos, ${summary.skipped} ya existían.`;
            showAlert(`✅ Respaldo en Google Drive completado (${summary.uploaded} subidos, ${summary.skipped} ya existían). Consolidando estadísticas y fotos...`);
          } else {
            showAlert(`⏳ Procesando ${jobsToExport.length} actas antiguas en un archivo ZIP. Por favor no cierres la aplicación...`);
            await downloadJobsAsZip(jobsToExport, 'Respaldo_Limpieza_LogisticAPP');
            backupSummaryNote = ' Respaldo ZIP descargado.';
            showAlert("✅ Respaldo ZIP descargado. Consolidando estadísticas y fotos...");
          }
        }

        const { deletedJobsCount, deletedPhotosCount } = await consolidateAndDeleteJobs(allMatchedJobs);
        showAlert(`✅ Limpieza Maestra: ${deletedJobsCount} traslados (>30 días) y ${deletedPhotosCount} fotos de inspección eliminadas.${backupSummaryNote} Los traslados seguirán sumando como número en el ranking mensual hasta el día 1 del próximo mes.`);
      } catch (err) {
        console.error("[ERR-PURGE-DB-02] Error al limpiar la base de datos:", err);
        showAlert("[ERR-PURGE-DB-02] Error al limpiar la base de datos.");
      }
    });
  };

  const handlePurgeOrphanPhotos = async () => {
    showConfirm("⚠️ ¿Deseas escanear y eliminar las fotos huérfanas de Firebase Storage?\n\nEsta función buscará fotos de traslados eliminados en el pasado que quedaron ocupando espacio en la nube. Las fotos de documentos de vehículos (SOAP, Revisión Técnica, etc.) se protegerán y NO se borrarán.", async () => {
      try {
        showAlert("⏳ Escaneando base de datos y Storage en busca de fotos huérfanas...");
        const result = await purgeOrphanStoragePhotos(db, storage, (msg) => showAlert(`⏳ ${msg}`));
        if (result.deletedCount === 0) {
          showAlert("✅ ¡Excelente! No se encontraron fotos huérfanas en Storage. Tu almacenamiento está completamente al día.");
        } else {
          showAlert(`✅ Barrido exitoso: Se eliminaron ${result.deletedCount} fotos huérfanas (${formatBytes(result.bytesFreed)} liberados de Storage) de ${result.orphanFoldersCount} traslados antiguos. Se protegieron y conservaron ${result.protectedCount} documentos de vehículos intactos.`);
        }
      } catch (err) {
        console.error("[ERR-PURGE-ORPHAN-02] Error al barrer fotos huérfanas:", err);
        showAlert("[ERR-PURGE-ORPHAN-02] Ocurrió un error al limpiar las fotos huérfanas.");
      }
    });
  };

  const handleDownloadAllZIP = async () => {
    showAlert("⏳ Comprimiendo... Por favor espera.");
    try {
      await downloadJobsAsZip(historyJobs.filter(j => j.checklist), 'Actas_LogisticAPP');
      showAlert("✅ ¡Archivo ZIP generado y descargado con éxito!");
    } catch (err) {
      console.error('[ERR-ZIP-EXPORT-01]', err);
      showAlert(`❌ ${err?.message || '[ERR-ZIP-EXPORT-01] Error al generar ZIP.'}`);
    }
  };

  // NUEVO: Función para Buscar y Reemplazar Masivamente
  const executeBulkReplace = async () => {
    if (!replaceSearchTerm.trim() || !replaceNewTerm.trim()) {
      return showAlert("Debes ingresar el texto a buscar y el nuevo texto de reemplazo.");
    }

    const searchLower = replaceSearchTerm.trim().toLowerCase();
    const jobsToModify = jobs.filter(j => {
      if (replaceField === 'destination') {
        const val = j.destination || j.destName || '';
        return val.toLowerCase() === searchLower; // Coincidencia exacta (ignorando mayúsculas)
      } else {
        const val = j.origin || '';
        return val.toLowerCase() === searchLower;
      }
    });

    if (jobsToModify.length === 0) {
      return showAlert(`No se encontraron traslados con ese ${replaceField === 'destination' ? 'Destino' : 'Origen'} exacto.`);
    }

    showConfirm(`Se encontraron ${jobsToModify.length} traslados. ¿Estás seguro de reemplazar masivamente "${replaceSearchTerm}" por "${replaceNewTerm}"? Esto no se puede deshacer.`, async () => {
      setProcessingId('bulk-replace');
      let count = 0;
      try {
        for (const job of jobsToModify) {
          const updateData = replaceField === 'destination'
            ? { destination: replaceNewTerm.trim(), destName: replaceNewTerm.trim() }
            : { origin: replaceNewTerm.trim() };

          await updateDoc(doc(db, 'transport_jobs', job.id), updateData);
          count++;
        }
        showAlert(`✅ Éxito: Se actualizaron ${count} registros masivamente.`);
        setShowReplaceModal(false);
        setReplaceSearchTerm('');
        setReplaceNewTerm('');
      } catch (err) {
        console.error("Error en reemplazo masivo:", err);
        showAlert("❌ Ocurrió un error al intentar actualizar los registros.");
      } finally {
        setProcessingId(null);
      }
    });
  };

  if (!isAppReady) return null;
  const canBulkSign = !isEasyDriverView && inProgressJobsList.some(j => j.fleetGroup);
  const easyActiveJobs = [...inProgressJobsList, ...pendingJobsList];

  // --- LÓGICA DE KILOMETRAJE MENSUAL DEL CONDUCTOR ---
  const parseDist = (str) => {
    if (!str) return 0;
    let s = str.toLowerCase().replace(/[^\d.,]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes('.') && s.split('.').pop().length === 3) s = s.replace(/\./g, '');
    return parseFloat(s) || 0;
  };

  const currMonth = new Date().getMonth();
  const currYear = new Date().getFullYear();
  const myMonthlyKm = jobs.filter(j => {
    if (!(j.status === 'completed' || j.status === 'failed') || j.acceptedByEmail !== currentUserEmail) return false;
    const d = new Date(j.completedAt || j.createdAt);
    return d.getMonth() === currMonth && d.getFullYear() === currYear;
  }).reduce((acc, job) => acc + parseDist(job.drivenDistance), 0);

  return (
    <div className="pb-16">
      {!isAdminView && !isEasyDriverView && (
        <div className="mb-6 bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 text-white shadow-md flex items-center justify-between relative overflow-hidden">
          <div className="absolute right-[-10%] top-[-20%] bottom-0 opacity-10 pointer-events-none">
            <MapIcon className="w-48 h-48" />
          </div>
          <div className="relative z-10">
            <p className="text-[10px] font-black uppercase tracking-widest text-sky-200 mb-1 flex items-center gap-1.5"><MapPin className="w-3 h-3" /> Rendimiento Mensual</p>
            <p className="text-2xl sm:text-3xl font-black leading-tight">Este mes has conducido <span className="text-amber-400">{myMonthlyKm.toLocaleString('es-CL')} km</span></p>
          </div>
        </div>
      )}
      {(!isEasyDriverView || easyActiveJobs.length > 3 || localSearchTerm) && (
        <div className="flex flex-col sm:flex-row gap-2.5 mb-5 relative z-10">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none"><Search className="w-4 h-4 text-slate-400" /></div>
            <input type="text" placeholder="Buscar patente, marca, cliente, origen o destino..." autoComplete="off" autoCorrect="off" spellCheck="false" autoCapitalize="none" className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500 transition-colors shadow-xs" value={localSearchTerm} onChange={(e) => setLocalSearchTerm(e.target.value)} />
            {localSearchTerm && (
              <button
                type="button"
                onClick={() => setLocalSearchTerm('')}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex gap-2 shrink-0 overflow-x-auto pb-1 sm:pb-0 scrollbar-none items-center">
          {!isEasyDriverView && (
            <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 shadow-xs shrink-0">
              <button
                type="button"
                onClick={() => handleChangeViewMode('cards')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${viewMode === 'cards' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                title="Vista Tarjetas"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tarjetas</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('compact')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${viewMode === 'compact' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                title="Vista Lista Compacta"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Compacta</span>
              </button>
            </div>
          )}
          {isAdminView && (
            <label className="flex items-center gap-2 cursor-pointer bg-white dark:bg-slate-900 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0">
              <span className={`text-xs font-semibold uppercase tracking-wider ${auditMode ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>Auditoría</span>
              <div className="relative flex items-center">
                <input type="checkbox" className="sr-only" checked={auditMode} onChange={() => setAuditMode(!auditMode)} />
                <div className={`block w-8 h-4 rounded-full transition-colors ${auditMode ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'}`}></div>
                <div className={`absolute left-0.5 top-0.5 bg-white dark:bg-slate-900 w-3 h-3 rounded-full transition-transform ${auditMode ? 'transform translate-x-4' : ''}`}></div>
              </div>
            </label>
          )}

          {canBulkSign && (
            <button onClick={() => { setBulkSelectedIds([]); setBulkReceiverName(''); setBulkReceiverRut(''); setBulkSignature(null); setShowBulkSign(true); }} className="group bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs shrink-0 transition-colors">
              <PenTool className="w-4 h-4" /> Firma Masiva
            </button>
          )}
          {isAdminView && (
            <>
              <button type="button" onClick={() => setShowFleetMenu(true)} className="group bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs shrink-0 transition-colors">
                <Truck className="w-4 h-4" /> Flotas
              </button>
              {auditMode && (
                <>
                  <button type="button" onClick={handlePurgeOldJobs} className="group bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors">
                    <Trash2 className="w-4 h-4" /> Limpiar DB
                  </button>

                  <button type="button" onClick={handlePurgeOrphanPhotos} className="group bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors" title="Escanear y eliminar fotos en Storage de traslados eliminados">
                    <HardDrive className="w-4 h-4" /> Fotos Huérfanas
                  </button>

                  <button type="button" onClick={handleBackupAllToDrive} className="group bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors" title="Respaldar PDFs (>30 días) en Google Drive y luego limpiar la DB">
                    <FolderUp className="w-4 h-4" /> Respaldar Drive
                  </button>

                  <button type="button" onClick={handleDownloadAllZIP} className="group bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors">
                    <FileDown className="w-4 h-4" /> ZIP
                  </button>
                </>
              )}
            </>
          )}
          </div>
        </div>
      )}

      {isEasyDriverView ? (
        <div className="space-y-4">
          {easyActiveJobs.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center shadow-xs">
              <Car className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No tienes trabajos pendientes</p>
              <p className="text-xs text-slate-400 mt-1">Cuando te asignen un vehículo aparecerá aquí con el botón "Subir Fotos".</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {easyActiveJobs.map(j => renderActiveJobCard(j))}
            </div>
          )}
        </div>
      ) : viewMode === 'compact' ? (
        (() => {
          const getCompactInitials = (nameOrEmail) => {
            const raw = String(nameOrEmail || '').trim();
            if (!raw) return '??';
            const clean = raw.includes('@') ? raw.split('@')[0].replace(/[._-]+/g, ' ') : raw;
            const parts = clean.split(/\s+/).filter(Boolean);
            return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : clean.slice(0, 2).toUpperCase();
          };

          const renderCompactSection = (title, icon, list, accentClass, badgeClass) => {
            if (list.length === 0) return null;
            return (
              <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs overflow-visible">
                <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/80 rounded-t-lg">
                  <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-2 ${accentClass}`}>
                    {icon} {title}
                  </h3>
                  <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${badgeClass}`}>{list.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {list.map(j => {
                    const ident = getJobIdentifier(j);
                    const { isRequested, isPending, isAccepted, step2Done, step3Done, step4Done } = analyzeJobStatus(j);
                    const isExpanded = expandedCompactId === j.id;
                    const drvObj = drivers?.find(d => d.email === j.acceptedByEmail) || j.assignedDrivers?.find(d => d.email === j.acceptedByEmail);
                    const drvName = drvObj?.name || (j.acceptedByEmail ? j.acceptedByEmail.split('@')[0] : null);
                    const isInTransit = j.phase === 'picked_up' || j.phase === 'departed_waypoint' || (j.tripType === 'revision' && step4Done);
                    const phaseLabel = isRequested ? 'Por aprobar'
                      : isPending ? 'Pendiente'
                      : (j.tripType === 'revision' && step4Done) ? (j.prt_result === 'rechazado' ? 'PRT Rechazado' : 'PRT Aprobado')
                      : (step3Done || j.phase === 'arrived_destination') ? (j.tripType === 'revision' ? 'En PRT' : 'En destino')
                      : j.phase === 'arrived_waypoint' ? 'En parada'
                      : (j.phase === 'departed_waypoint' || j.phase === 'picked_up' || step2Done) ? 'En ruta'
                      : j.phase === 'arrived_pickup' ? 'En retiro'
                      : 'Asignado';

                    if (isExpanded) {
                      return (
                        <div key={j.id} className="p-3 bg-slate-50/70 dark:bg-slate-950/40">
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Vista detallada</span>
                            <button
                              type="button"
                              onClick={() => setExpandedCompactId(null)}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                            >
                              <ChevronUp className="w-3.5 h-3.5" /> Contraer
                            </button>
                          </div>
                          {renderActiveJobCard(j)}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={j.id}
                        onClick={() => setExpandedCompactId(j.id)}
                        className={`relative px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${j.isUrgent ? 'bg-red-50/30 dark:bg-red-950/15' : ''}`}
                      >
                        <div className={`absolute top-0 left-0 bottom-0 w-1 ${j.isUrgent ? 'bg-red-500' : (isRequested ? 'bg-slate-400' : (isPending ? 'bg-amber-500' : 'bg-blue-600'))}`}></div>

                        <div className="flex items-center gap-2.5 min-w-0 sm:w-[34%] pl-1">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {j.isUrgent && (
                                <span className="bg-red-600 text-white px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider">URG</span>
                              )}
                              {j.tripType === 'simple' ? (
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{j.description || 'Servicio'}</span>
                              ) : (
                                <>
                                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded shrink-0">{ident}</span>
                                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{j.brand} {j.model}</span>
                                </>
                              )}
                            </div>
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 uppercase">{j.client || 'Sin cliente'}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 min-w-0 flex-1 pl-1 sm:pl-0 text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 uppercase truncate">{j.origin || '-'}</span>
                          {(j.destination || j.tripType !== 'simple') && (
                            <>
                              <span className="text-slate-400 shrink-0">→</span>
                              <span className="font-semibold text-blue-600 dark:text-blue-400 uppercase truncate">{j.tripType === 'revision' ? getRtFinalDestination(j) : (j.destination || '-')}</span>
                            </>
                          )}
                          {j.tripType === 'revision' && (
                            <span className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0">PRT</span>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-1 sm:pl-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isAccepted && drvName && (
                              <span className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[9px] font-bold flex items-center justify-center shrink-0" title={drvName}>
                                {getCompactInitials(drvName)}
                              </span>
                            )}
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${isInTransit ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60' : (isPending ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700')}`}>
                              {isInTransit && (
                                <span className="relative flex h-1.5 w-1.5">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-600"></span>
                                </span>
                              )}
                              {phaseLabel}
                            </span>
                          </div>

                          {j.scheduledTime && (
                            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 shrink-0">{j.scheduledTime}</span>
                          )}

                          <div className="flex items-center gap-1">
                            {isAdminView && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onEditJob(j); }}
                                className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                                title="Editar"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          };

          const hasAnyCompact = requestedJobsList.length > 0 || inProgressJobsList.length > 0 || pendingJobsList.length > 0;
          return (
            <div className="space-y-4">
              {!hasAnyCompact ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center shadow-xs">
                  <Car className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No hay traslados activos</p>
                  <p className="text-xs text-slate-400 mt-1">Los nuevos trabajos aparecerán aquí automáticamente.</p>
                </div>
              ) : (
                <>
                  {renderCompactSection('Por Aprobar', <CheckCircle className="w-4 h-4" />, requestedJobsList, 'text-amber-600 dark:text-amber-400', 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300')}
                  {renderCompactSection('En Curso', <Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400" />, inProgressJobsList, 'text-slate-800 dark:text-slate-200', 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300')}
                  {renderCompactSection('Pendientes', <Clock className="w-4 h-4 text-amber-500" />, pendingJobsList, 'text-slate-800 dark:text-slate-200', 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300')}
                </>
              )}
            </div>
          );
        })()
      ) : (
        <div className="flex flex-col lg:flex-row gap-5 items-start w-full">

        {/* COLUMNA SOLICITUDES */}
        {requestedJobsList.length > 0 && (
          <div className="w-full lg:flex-1 flex flex-col overflow-hidden border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 rounded-lg shadow-xs">
            <button onClick={() => setIsRequestedOpen(!isRequestedOpen)} className="w-full flex justify-between items-center p-3.5">
              <div className="flex flex-col items-start">
                <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2"><CheckCircle className="w-4 h-4" /> Por Aprobar <span className="text-xs font-mono bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded-full">{requestedJobsList.length}</span></h3>
                {isRequestedOpen && requestedJobsList.length > 1 && <span className="text-[11px] font-medium text-amber-600/80 dark:text-amber-400/80 flex items-center gap-1 mt-1 lg:hidden">Desliza para ver más</span>}
              </div>
              {isRequestedOpen ? <ChevronUp className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
            </button>
            {isRequestedOpen && (
              <div className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 px-3.5 pb-6 pt-1 -mx-3.5 lg:mx-0 lg:px-3.5 lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                {requestedJobsList.map(j => (
                  <div key={j.id} className="w-[calc(100vw-2rem)] sm:w-[350px] lg:w-full shrink-0 snap-center [&>div]:h-full">
                    {renderActiveJobCard(j)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* COLUMNA EN CURSO */}
        <div className="w-full lg:flex-1 flex flex-col overflow-hidden">
          <button onClick={() => setIsInProgressOpen(!isInProgressOpen)} className="w-full flex justify-between items-center px-1 py-3">
            <div className="flex flex-col items-start">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2"><Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400" /> En Curso <span className="text-xs font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 px-2 py-0.5 rounded-full">{inProgressJobsList.length}</span></h3>
              {isInProgressOpen && inProgressJobsList.length > 1 && <span className="text-[11px] font-medium text-blue-500/80 dark:text-blue-400/80 flex items-center gap-1 mt-1 lg:hidden">Desliza para ver más</span>}
            </div>
            {isInProgressOpen ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
          </button>
          {isInProgressOpen && (
            <div className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 px-4 pb-6 pt-1 -mx-4 lg:mx-0 lg:px-0 lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {inProgressJobsList.map(j => (
                <div key={j.id} className="w-[calc(100vw-2rem)] sm:w-[350px] lg:w-full shrink-0 snap-center [&>div]:h-full">
                  {renderActiveJobCard(j)}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* COLUMNA PENDIENTES */}
        <div className="w-full lg:flex-1 flex flex-col overflow-hidden">
          <button onClick={() => setIsPendingOpen(!isPendingOpen)} className="w-full flex justify-between items-center px-1 py-3">
            <div className="flex flex-col items-start">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2"><Clock className="w-4 h-4 text-amber-500" /> Pendientes <span className="text-xs font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 rounded-full">{pendingJobsList.length}</span></h3>
              {isPendingOpen && pendingJobsList.length > 1 && <span className="text-[11px] font-medium text-amber-500/80 dark:text-amber-400/80 flex items-center gap-1 mt-1 lg:hidden">Desliza para ver más</span>}
            </div>
            {isPendingOpen ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
          </button>
          {isPendingOpen && (
            <div className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 px-4 pb-6 pt-1 -mx-4 lg:mx-0 lg:px-0 lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {pendingJobsList.map(j => (
                <div key={j.id} className="w-[calc(100vw-2rem)] sm:w-[350px] lg:w-full shrink-0 snap-center [&>div]:h-full">
                  {renderActiveJobCard(j)}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
      )}

      {!isEasyDriverView && (
        <div className="mt-8">
          <div className="flex items-center justify-between mb-3.5 border-b border-slate-200 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              Finalizados de Hoy
              <span className="text-xs font-mono bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 rounded-full">{todayHistoryJobs.length}</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 mb-8">{todayHistoryJobs.map(j => renderHistoryJobCard(j))}</div>
        </div>
      )}

      {!isEasyDriverView && olderHistoryJobs.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-lg shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden mb-8">
          <div className="bg-slate-50 dark:bg-slate-900/80 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Historial Anterior</h4>
              <span className="bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full">{olderHistoryJobs.length} registros</span>
            </div>
          </div>
          <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
            {olderHistoryJobs.map(j => {
              const isFailed = j.status === 'failed';
              const ident = getJobIdentifier(j);
              return (
                <div key={j.id} onClick={() => setSelectedHistoryJob(j)} className="p-2 sm:p-3 hover:bg-slate-50 dark:bg-slate-900 flex flex-col transition-colors gap-2 border-b border-slate-100 dark:border-slate-800 last:border-0 cursor-pointer">
                  {/* FILA ORIGINAL COMPACTA */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0">
                    <div className="flex items-center gap-2 overflow-hidden">
                      <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isFailed ? 'bg-red-500' : 'bg-green-500'}`}></div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          {j.tripType === 'simple' ? (
                            <p className="text-xs font-black text-sky-800 dark:text-sky-300 truncate">{j.description || 'Servicio en Terreno'}</p>
                          ) : (
                            <p className="text-xs font-black text-slate-800 dark:text-slate-200 truncate">{j.brand} {j.model}</p>
                          )}
                          {j.tripType === 'simple' ? (
                            <span className="text-[9px] bg-sky-100 dark:bg-sky-900/40 border border-sky-200 dark:border-sky-800/50 text-sky-800 dark:text-sky-300 px-1.5 py-0.5 rounded font-black uppercase shadow-sm">SERVICIO</span>
                          ) : (
                            <LicensePlateBadge text={ident} />
                          )}
                        </div>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                          {j.origin}
                          {j.waypoints && j.waypoints.length > 0 ? ` -> +${j.waypoints.length} int.` : ''}
                          {j.destination && j.tripType !== 'simple' ? ` -> ${j.destination}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                      <span className="text-[9px] font-bold text-slate-400 flex items-center gap-1 mr-1">
                        {new Date(j.completedAt || j.createdAt).toLocaleDateString('es-CL')}
                        {isAdminView && auditMode && (
                          <button onClick={(e) => { e.stopPropagation(); setEditDateJob(j); }} className="text-blue-500 hover:bg-blue-50 dark:bg-blue-900/30 p-1 rounded transition-colors" title="Corregir Fecha">
                            <Edit2 className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                      {isAdminView && <button onClick={(e) => { e.stopPropagation(); onEditJob(j); }} className="p-1.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:bg-amber-900/40 rounded-md transition-colors" title="Editar Traslado"><Edit2 className="w-3.5 h-3.5" /></button>}
                      {isAdminView && <button onClick={(e) => { e.stopPropagation(); handleDuplicateJob(j); }} className="p-1.5 bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 hover:bg-sky-100 dark:bg-sky-900/40 rounded-md transition-colors" title="Repetir Vehículo"><Repeat className="w-3.5 h-3.5" /></button>}
                      <button onClick={(e) => { e.stopPropagation(); cpyWapp(j); }} className="p-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:bg-blue-900/40 rounded-md transition-colors" title="Copiar Resumen"><Copy className="w-3.5 h-3.5" /></button>

                      {(() => {
                        const oldHistDocHref = j.guideLink || j.guideUrl || j.docLink || j.docUrl || j.rtLink || j.rtDoc || (j.rtData && j.rtData.link) || j.pdfUrl || j.fileUrl || j.checklist?.guiaDespachoPdf || j.checklist?.guiaDespachoLink;
                        if (oldHistDocHref) {
                          return (
                            <a href={oldHistDocHref} onClick={(e) => e.stopPropagation()} target="_blank" rel="noreferrer" className="relative p-1.5 bg-cyan-50 dark:bg-cyan-900/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-100 dark:bg-cyan-900/40 rounded-md transition-colors" title="Ver Guía/Doc Adjunto">
                              <span className="absolute -top-1.5 -right-1.5 bg-cyan-600 text-white text-[7px] font-black px-1 py-0.5 rounded shadow-sm">GUÍA</span>
                              <FileText className="w-3.5 h-3.5" />
                            </a>
                          );
                        }
                        return null;
                      })()}

                      <button onClick={(e) => { e.stopPropagation(); generatePDF(j); }} className="p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:bg-slate-700 rounded-md transition-colors" title="Descargar PDF"><FileDown className="w-3.5 h-3.5" /></button>
                      <button onClick={(e) => { e.stopPropagation(); handleShareWhatsAppPDF(j); }} disabled={processingId === `${j.id}-wapp`} className="p-1.5 bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 hover:bg-green-100 dark:bg-green-900/40 rounded-md transition-colors disabled:opacity-50" title="Compartir PDF">
                        {processingId === `${j.id}-wapp` ? <Clock className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
                      </button>
                      {isAdminView && <button onClick={(e) => { e.stopPropagation(); handleDeleteJob(j.id); }} className="p-1.5 bg-red-50 dark:bg-red-900/30 text-red-500 hover:bg-red-100 dark:bg-red-900/40 rounded-md transition-colors" title="Eliminar Traslado"><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>
                  </div>

                  {/* NUEVO PANEL PRT AUDITORIA */}
                  {isAdminView && auditMode && j.tripType === 'revision' && (j.status === 'completed' || j.status === 'failed') && (
                    <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2 mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-inner ml-4">
                      <span className="text-[9px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Auditar Resultado PRT:</span>
                      <div className="flex gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            showConfirm("¿Cambiar a Aprobado Legal?", async () => {
                              try { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'aprobado', checklist: { ...(j.checklist || {}), rtStatus: 'aprobado' }, status: 'completed', failedReason: deleteField() }); showAlert("✅ Corregido a Legal"); } catch { showAlert("Error al actualizar"); }
                            });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${j.prt_result === 'aprobado' || j.checklist?.rtStatus === 'aprobado' ? 'bg-green-500 text-white shadow-sm ring-2 ring-green-200' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-green-50 dark:bg-green-900/30 hover:text-green-600 dark:text-green-400 hover:border-green-200 dark:border-green-800/50'}`}>
                          Legal
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            showConfirm("¿Cambiar a Aprobado con Ayuda?", async () => {
                              try { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'aprobado_ayuda', checklist: { ...(j.checklist || {}), rtStatus: 'aprobado_ayuda' }, status: 'completed', failedReason: deleteField() }); showAlert("✅ Corregido a Con Ayuda"); } catch { showAlert("Error al actualizar"); }
                            });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${j.prt_result === 'aprobado_ayuda' || j.checklist?.rtStatus === 'aprobado_ayuda' ? 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-200' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-amber-50 dark:bg-amber-900/30 hover:text-amber-600 dark:text-amber-400 hover:border-amber-200 dark:border-amber-800/50'}`}>
                          Ayuda
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            showConfirm("¿Cambiar a Rechazado?", async () => {
                              try { await updateDoc(doc(db, 'transport_jobs', j.id), { prt_result: 'rechazado', prtRejectedAt: j.prtRejectedAt || Date.now(), checklist: { ...(j.checklist || {}), rtStatus: 'rechazado' }, status: 'failed', failedReason: 'Rechazo en Planta PRT (Editado por Admin)' }); showAlert("✅ Corregido a Rechazado"); } catch { showAlert("Error al actualizar"); }
                            });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${j.prt_result === 'rechazado' || j.checklist?.rtStatus === 'rechazado' ? 'bg-red-500 text-white shadow-sm ring-2 ring-red-200' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-red-50 dark:bg-red-900/30 hover:text-red-600 dark:text-red-400 hover:border-red-200 dark:border-red-800/50'}`}>
                          Rechazo
                        </button>
                      </div>
                    </div>
                  )}

                  {/* NUEVO PANEL AUDITORIA CATEGORIA VEHICULO */}
                  {isAdminView && auditMode && (j.status === 'completed' || j.status === 'failed') && j.tripType !== 'simple' && (
                    <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2 mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-inner ml-4">
                      <span className="text-[9px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Corregir Categoría (Estadísticas):</span>
                      <select
                        value={j.checklist?.vehicleType || 'auto'}
                        onChange={(e) => {
                          e.stopPropagation();
                          const newType = e.target.value;
                          const targetPlate = j.plate || j.vin;

                          showConfirm(`¿Actualizar la categoría en TODOS los traslados de la patente ${targetPlate}?`, async () => {
                            setProcessingId(`${j.id}-updating-cat`);
                            try {
                              // 1. Buscamos TODOS los trabajos que tengan esta misma patente o VIN
                              const q1 = query(collection(db, 'transport_jobs'), where('plate', '==', targetPlate));
                              const q2 = query(collection(db, 'transport_jobs'), where('vin', '==', targetPlate));

                              const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);

                              // Unimos los resultados y evitamos duplicados (Protegido usando window.Map)
                              const allDocsToUpdate = new window.Map();
                              snap1.docs.forEach(d => allDocsToUpdate.set(d.id, d));
                              snap2.docs.forEach(d => allDocsToUpdate.set(d.id, d));

                              // 2. Actualizamos cada uno
                              let count = 0;
                              for (let [docId, documentSnap] of allDocsToUpdate) {
                                const docData = documentSnap.data();
                                // Solo si tiene checklist, actualizamos la categoría adentro
                                if (docData.checklist) {
                                  await updateDoc(doc(db, 'transport_jobs', docId), {
                                    'checklist.vehicleType': newType
                                  });
                                  count++;
                                }
                              }

                              showAlert(`✅ Categoría corregida con éxito en ${count} traslados.`);
                            } catch (err) {
                              console.error(err);
                              showAlert("Error al actualizar la categoría masivamente");
                            } finally {
                              setProcessingId(null);
                            }
                          });
                        }}
                        disabled={processingId === `${j.id}-updating-cat`}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold py-1 px-2 rounded-lg outline-none cursor-pointer focus:border-blue-500 shadow-sm transition-colors disabled:opacity-50"
                      >
                        <option value="auto">Autos / SUV</option>
                        <option value="camioneta">Camioneta</option>
                        <option value="furgon_pequeno">Furgón Pequeño</option>
                        <option value="furgon_grande">Furgón Grande</option>
                        <option value="camion_simple">Camión Simple</option>
                        <option value="camion_doble">Camión Doble Cabina</option>
                        <option value="camion_2ejes">Camión (2 Ejes Traseros)</option>
                        <option value="camion_3ejes">Camión (3 Ejes Traseros)</option>
                        <option value="camion_8x4">Camión 8x4</option>
                        <option value="carro_arrastre">Carro de Arrastre</option>
                        <option value="maquinaria">Maquinaria</option>
                      </select>
                    </div>
                  )}

                  {/* NUEVO PANEL AUDITORIA PRECIO / COBRO */}
                  {isAdminView && auditMode && (j.status === 'completed' || j.status === 'failed') && (
                    <div className="bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800/50 rounded-lg p-2 mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-inner ml-4">
                      <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">Corregir Ingreso ($):</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">${Number(j.companyPrice || 0).toLocaleString('es-CL')}</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditPriceJob(j); }}
                          className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold py-1 px-2 rounded-lg outline-none cursor-pointer hover:bg-emerald-100 dark:bg-emerald-900/40 shadow-sm transition-colors"
                        >
                          Modificar
                        </button>
                      </div>
                    </div>
                  )}

                  {/* NUEVO PANEL AUDITORIA DISTANCIA (KM) */}
                  {isAdminView && auditMode && (j.status === 'completed' || j.status === 'failed') && (
                    <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/50 rounded-lg p-2 mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-inner ml-4">
                      <span className="text-[9px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">Auditar Distancia (KM):</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">{j.drivenDistance || 'No calculado'}</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditKmJob(j); }}
                          className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold py-1 px-2 rounded-lg outline-none cursor-pointer hover:bg-emerald-100 dark:bg-emerald-900/40 shadow-sm transition-colors flex items-center gap-1"
                          title="Editar KM Manualmente"
                        >
                          <Edit2 className="w-3 h-3" /> Modificar
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleSingleRecalculate(j); }}
                          disabled={processingId === `${j.id}-recalc-km`}
                          className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/50 text-blue-700 dark:text-blue-400 text-[10px] font-bold py-1 px-2 rounded-lg outline-none cursor-pointer hover:bg-blue-100 dark:bg-blue-900/40 shadow-sm transition-colors flex items-center gap-1 disabled:opacity-50"
                          title="Forzar Recálculo de Ruta"
                        >
                          {processingId === `${j.id}-recalc-km` ? <Clock className="w-3 h-3 animate-spin" /> : <MapIcon className="w-3 h-3" />}
                          Recalcular
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {onLoadMore && (
            <button onClick={onLoadMore} className="w-full bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 font-bold text-sm py-4 transition-colors border-t border-slate-200 dark:border-slate-700 shadow-inner">
              Cargar más traslados antiguos...
            </button>
          )}
        </div>
      )}

      {/* MODALES */}
      {jobToFail && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[100] p-4">
          <form onSubmit={(e) => { e.preventDefault(); handleFailJob(jobToFail, e.target.reason.value); }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm space-y-4">
            <h3 className="text-lg font-extrabold">¿Motivo del fallo?</h3>
            <textarea name="reason" required autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 p-3 rounded-xl font-bold text-sm" rows="3"></textarea>
            <div className="flex gap-3"><button type="button" onClick={() => setJobToFail(null)} className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl">Volver</button><button type="submit" className="flex-[2] py-2 bg-red-600 text-white rounded-xl">Confirmar</button></div>
          </form>
        </div>
      )}

      {prtPromptJob && (() => {
        const assignedDest = getAssignedJobDestination(prtPromptJob);
        return (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[100] p-4">
            <form onSubmit={(e) => {
              e.preventDefault();
              if (prtReturnOpt === 'other' && !prtReturnDest.trim()) return showAlert("[ERR-RT-DEST-01] Debes ingresar el nuevo destino para continuar.");

              let finalReturnOpt = prtReturnOpt;
              let finalReturnDest = prtReturnDest;

              if (prtReturnOpt === 'destination') {
                finalReturnDest = assignedDest;
              } else if (prtReturnOpt === 'prt_help') {
                finalReturnOpt = 'other';
                finalReturnDest = 'PRT (Reintento con Ayuda)';
              }
              if (finalReturnOpt === 'other' && finalReturnDest && finalReturnDest !== 'PRT (Reintento con Ayuda)') {
                saveNewDestinationToMemory(finalReturnDest);
              }

              const reasonText = e.target.reason.value;
              const mergedChecklist = {
                ...(prtPromptJob.checklist || {}),
                rtStatus: 'rechazado',
                rtRejectReason: reasonText,
                rtReturnOption: finalReturnOpt,
                rtReturnDestination: (finalReturnOpt === 'other' || finalReturnOpt === 'destination') ? finalReturnDest : ''
              };

              const effectiveFinalDest = (finalReturnOpt === 'other' || finalReturnOpt === 'destination')
                ? finalReturnDest
                : prtPromptJob.origin;
              const prtPart = (prtPromptJob.destination || '').includes('->')
                ? prtPromptJob.destination.split('->')[0].trim()
                : (prtPromptJob.destination?.trim() || 'PRT');
              const newDestination = prtPart ? `${prtPart} -> ${effectiveFinalDest}` : effectiveFinalDest;

              const extraUpdates = {
                prt_result: 'rechazado',
                prt_reason: reasonText,
                prtRejectedAt: prtPromptJob.prtRejectedAt || Date.now(),
                checklist: mergedChecklist,
                destination: newDestination
              };

              if (finalReturnOpt === 'origin') {
                extraUpdates.destContactName = prtPromptJob.originContactName || '';
                extraUpdates.destContactPhone = prtPromptJob.originContactPhone || '';
                extraUpdates.destAddress = prtPromptJob.originAddress || '';
                extraUpdates.destCommune = prtPromptJob.originCommune || '';
              } else if (finalReturnOpt === 'destination') {
                extraUpdates.destContactName = prtPromptJob.destContactName || finalReturnDest;
                extraUpdates.destContactPhone = prtPromptJob.destContactPhone || '';
                extraUpdates.destAddress = prtPromptJob.destAddress || finalReturnDest;
                extraUpdates.destCommune = prtPromptJob.destCommune || '';
              } else if (finalReturnOpt === 'other' && finalReturnDest) {
                const matched = (directoryMemory || []).find(d => (d.placeName || d.name)?.trim().toLowerCase() === finalReturnDest.trim().toLowerCase());
                if (matched) {
                  extraUpdates.destContactName = matched.contactName || '';
                  extraUpdates.destContactPhone = matched.contactPhone || '';
                  extraUpdates.destAddress = matched.address || '';
                  extraUpdates.destCommune = matched.commune || '';
                } else {
                  extraUpdates.destContactName = finalReturnDest;
                  extraUpdates.destContactPhone = '';
                  extraUpdates.destAddress = finalReturnDest;
                  extraUpdates.destCommune = '';
                }
              }

              // Sincroniza hacia el interior del borrador si existe, para que el formulario no despierte mareado
              if (prtPromptJob.draft?.formData) {
                extraUpdates['draft.formData.rtStatus'] = 'rechazado';
                extraUpdates['draft.formData.rtRejectReason'] = reasonText;
                extraUpdates['draft.formData.rtReturnOption'] = finalReturnOpt;
                extraUpdates['draft.formData.rtReturnDestination'] = (finalReturnOpt === 'other' || finalReturnOpt === 'destination') ? finalReturnDest : '';
                extraUpdates['draft.formData.destination'] = newDestination;
              }

              updatePhase(prtPromptJob, 'prt_done', extraUpdates);
              setPrtPromptJob(null);
            }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm shadow-md border-t-8 border-red-500 animate-in zoom-in-95 flex flex-col max-h-[90vh]">

              <div className="flex justify-between items-center mb-4 shrink-0">
                <h3 className="text-lg font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5"><XCircle className="text-red-500 w-5 h-5" /> Rechazo PRT</h3>
                <button type="button" onClick={() => setPrtPromptJob(null)} className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors cursor-pointer"><X className="w-4 h-4 text-slate-600 dark:text-slate-400" /></button>
              </div>

              <div className={`overflow-y-auto space-y-4 pr-1 ${prtReturnOpt === 'other' ? 'pb-44' : 'pb-2'}`}>
                <div className="space-y-2.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">1. Motivo del Rechazo</label>
                  <textarea name="reason" required placeholder="Escribe por qué rechazaron el vehículo..." autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 p-3 rounded-xl font-bold text-sm outline-none focus:border-red-500" rows="2"></textarea>
                </div>

                <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">2. ¿Hacia dónde se dirige ahora?</label>

                  {/* OPCION RETORNAR AL ORIGEN */}
                  <button type="button" onClick={() => { setPrtReturnOpt('origin'); setPrtReturnDest(''); }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${prtReturnOpt === 'origin' ? 'border-red-500 bg-red-50 dark:bg-red-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-red-200 dark:border-red-800/50'}`}>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${prtReturnOpt === 'origin' ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'}`}>
                      {prtReturnOpt === 'origin' && <div className="w-2 h-2 bg-red-500 rounded-full"></div>}
                    </div>
                    <div className="min-w-0">
                      <p className={`font-extrabold text-sm ${prtReturnOpt === 'origin' ? 'text-red-800 dark:text-red-300' : 'text-slate-700 dark:text-slate-300'}`}>Retornar al Origen</p>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Volver a {prtPromptJob.origin || 'Origen'}</p>
                    </div>
                  </button>

                  {/* OPCION CONTINUAR A DESTINO ASIGNADO */}
                  {assignedDest ? (
                    <button type="button" onClick={() => { setPrtReturnOpt('destination'); setPrtReturnDest(assignedDest); }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${prtReturnOpt === 'destination' ? 'border-red-500 bg-red-50 dark:bg-red-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-red-200 dark:border-red-800/50'}`}>
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${prtReturnOpt === 'destination' ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'}`}>
                        {prtReturnOpt === 'destination' && <div className="w-2 h-2 bg-red-500 rounded-full"></div>}
                      </div>
                      <div className="min-w-0">
                        <p className={`font-extrabold text-sm ${prtReturnOpt === 'destination' ? 'text-red-800 dark:text-red-300' : 'text-slate-700 dark:text-slate-300'}`}>Continuar a Destino</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Ir a {assignedDest}</p>
                      </div>
                    </button>
                  ) : (
                    <div className="w-full text-left p-2.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 flex items-center gap-3 opacity-60">
                      <div className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0"></div>
                      <div className="min-w-0">
                        <p className="font-extrabold text-xs text-slate-500 dark:text-slate-400">Continuar a Destino</p>
                        <p className="text-[10px] font-semibold text-slate-400 truncate">Sin destino asignado al crear el traslado</p>
                      </div>
                    </div>
                  )}

                  {/* OPCION REINTENTAR CON AYUDA */}
                  <button type="button" onClick={() => { setPrtReturnOpt('prt_help'); setPrtReturnDest(''); }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${prtReturnOpt === 'prt_help' ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-amber-200 dark:border-amber-800/50'}`}>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${prtReturnOpt === 'prt_help' ? 'border-amber-500' : 'border-slate-300 dark:border-slate-600'}`}>
                      {prtReturnOpt === 'prt_help' && <div className="w-2 h-2 bg-amber-500 rounded-full"></div>}
                    </div>
                    <div className="min-w-0">
                      <p className={`font-extrabold text-sm ${prtReturnOpt === 'prt_help' ? 'text-amber-800 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'}`}>Reintentar con Ayuda</p>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Se queda gestionando ayuda</p>
                    </div>
                  </button>

                  {/* OPCION IR A OTRO DESTINO */}
                  <div onClick={() => { if (prtReturnOpt !== 'other') { setPrtReturnOpt('other'); setPrtReturnDest(''); } }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer ${prtReturnOpt === 'other' ? 'border-red-500 bg-red-50 dark:bg-red-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-red-200 dark:border-red-800/50'}`}>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${prtReturnOpt === 'other' ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'}`}>
                      {prtReturnOpt === 'other' && <div className="w-2 h-2 bg-red-500 rounded-full"></div>}
                    </div>
                    <div className="w-full min-w-0">
                      <p className={`font-extrabold text-sm ${prtReturnOpt === 'other' ? 'text-red-800 dark:text-red-300' : 'text-slate-700 dark:text-slate-300'}`}>Ir a Otro Destino</p>
                      {prtReturnOpt === 'other' ? (
                        <div className="mt-2 w-full relative z-[150]" onClick={e => e.stopPropagation()}>
                          <AutocompleteInput name="prtReturnDest" options={destinationOptions} value={prtReturnDest} onChange={e => setPrtReturnDest(e.target.value.toUpperCase())} required placeholder="Escribe el destino..." className="w-full bg-white dark:bg-slate-900 border border-red-300 dark:border-red-700/50 p-2.5 rounded-lg text-xs outline-none focus:ring-2 focus:ring-red-500 font-bold" />
                        </div>
                      ) : (
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Elige un nuevo lugar</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <button type="submit" disabled={processingId === `${prtPromptJob.id}-prt_done`} className="w-full shrink-0 py-4 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-sm shadow-md transition-colors mt-2 flex justify-center items-center gap-2 disabled:opacity-50 cursor-pointer">
                Confirmar Rechazo y Continuar
              </button>
            </form>
          </div>
        );
      })()}

      {/* NUEVO: POP-UP DE TIPO DE APROBACIÓN PRT CON DESTINO */}
      {prtApprovePromptJob && (() => {
        const assignedDest = getAssignedJobDestination(prtApprovePromptJob);
        return (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[100] p-4">
            <form onSubmit={(e) => {
              e.preventDefault();
              let finalReturnOpt = prtReturnOpt;
              let finalReturnDest = prtReturnDest;

              if (prtReturnOpt === 'destination') {
                finalReturnDest = assignedDest;
              }
              if (finalReturnOpt === 'other' && !finalReturnDest.trim()) return showAlert("[ERR-RT-DEST-02] Debes ingresar el nuevo destino para continuar.");

              if (finalReturnOpt === 'other' && finalReturnDest) {
                saveNewDestinationToMemory(finalReturnDest);
              }

              const mergedChecklist = {
                ...(prtApprovePromptJob.checklist || {}),
                rtStatus: prtApproveType,
                rtReturnOption: finalReturnOpt,
                rtReturnDestination: (finalReturnOpt === 'other' || finalReturnOpt === 'destination') ? finalReturnDest : ''
              };

              const effectiveFinalDest = (finalReturnOpt === 'other' || finalReturnOpt === 'destination')
                ? finalReturnDest
                : prtApprovePromptJob.origin;
              const prtPart = (prtApprovePromptJob.destination || '').includes('->')
                ? prtApprovePromptJob.destination.split('->')[0].trim()
                : (prtApprovePromptJob.destination?.trim() || 'PRT');
              const newDestination = prtPart ? `${prtPart} -> ${effectiveFinalDest}` : effectiveFinalDest;

              const extraUpdates = {
                prt_result: prtApproveType,
                checklist: mergedChecklist,
                destination: newDestination
              };

              if (finalReturnOpt === 'origin') {
                extraUpdates.destContactName = prtApprovePromptJob.originContactName || '';
                extraUpdates.destContactPhone = prtApprovePromptJob.originContactPhone || '';
                extraUpdates.destAddress = prtApprovePromptJob.originAddress || '';
                extraUpdates.destCommune = prtApprovePromptJob.originCommune || '';
              } else if (finalReturnOpt === 'destination') {
                extraUpdates.destContactName = prtApprovePromptJob.destContactName || finalReturnDest;
                extraUpdates.destContactPhone = prtApprovePromptJob.destContactPhone || '';
                extraUpdates.destAddress = prtApprovePromptJob.destAddress || finalReturnDest;
                extraUpdates.destCommune = prtApprovePromptJob.destCommune || '';
              } else if (finalReturnOpt === 'other' && finalReturnDest) {
                const matched = (directoryMemory || []).find(d => (d.placeName || d.name)?.trim().toLowerCase() === finalReturnDest.trim().toLowerCase());
                if (matched) {
                  extraUpdates.destContactName = matched.contactName || '';
                  extraUpdates.destContactPhone = matched.contactPhone || '';
                  extraUpdates.destAddress = matched.address || '';
                  extraUpdates.destCommune = matched.commune || '';
                } else {
                  extraUpdates.destContactName = finalReturnDest;
                  extraUpdates.destContactPhone = '';
                  extraUpdates.destAddress = finalReturnDest;
                  extraUpdates.destCommune = '';
                }
              }

              // Sincroniza hacia el interior del borrador si existe
              if (prtApprovePromptJob.draft?.formData) {
                extraUpdates['draft.formData.rtStatus'] = prtApproveType;
                extraUpdates['draft.formData.rtReturnOption'] = finalReturnOpt;
                extraUpdates['draft.formData.rtReturnDestination'] = (finalReturnOpt === 'other' || finalReturnOpt === 'destination') ? finalReturnDest : '';
                extraUpdates['draft.formData.destination'] = newDestination;
              }

              updatePhase(prtApprovePromptJob, 'prt_done', extraUpdates);
              setPrtApprovePromptJob(null);
            }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm shadow-md border-t-8 border-green-500 animate-in zoom-in-95 flex flex-col max-h-[90vh]">
              <div className="flex justify-between items-center mb-4 shrink-0">
                <h3 className="text-lg font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5"><CheckCircle className="text-green-500 w-5 h-5" /> Aprobación PRT</h3>
                <button type="button" onClick={() => setPrtApprovePromptJob(null)} className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors"><X className="w-4 h-4 text-slate-600 dark:text-slate-400" /></button>
              </div>

              <div className={`overflow-y-auto space-y-5 pr-1 ${prtReturnOpt === 'other' ? 'pb-44' : 'pb-2'}`}>
                <div className="space-y-2.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">1. Tipo de Aprobación</label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setPrtApproveType('aprobado')} className={`flex-1 py-3 rounded-xl font-black text-xs transition-all border-2 ${prtApproveType === 'aprobado' ? 'bg-green-50 dark:bg-green-900/30 border-green-500 text-green-700 dark:text-green-400 shadow-sm' : 'bg-slate-50 dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800'}`}>Legal</button>
                    <button type="button" onClick={() => setPrtApproveType('aprobado_ayuda')} className={`flex-1 py-3 rounded-xl font-black text-xs transition-all border-2 ${prtApproveType === 'aprobado_ayuda' ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-500 text-amber-700 dark:text-amber-400 shadow-sm' : 'bg-slate-50 dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800'}`}>Con Ayuda</button>
                  </div>
                </div>

                <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">2. ¿Hacia dónde se dirige ahora?</label>

                  {/* OPCION CONTINUAR A DESTINO ASIGNADO */}
                  {assignedDest ? (
                    <button type="button" onClick={() => { setPrtReturnOpt('destination'); setPrtReturnDest(assignedDest); }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${prtReturnOpt === 'destination' ? 'border-green-500 bg-green-50 dark:bg-green-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-green-200 dark:border-green-800/50'}`}>
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${prtReturnOpt === 'destination' ? 'border-green-500' : 'border-slate-300 dark:border-slate-600'}`}>
                        {prtReturnOpt === 'destination' && <div className="w-2 h-2 bg-green-500 rounded-full"></div>}
                      </div>
                      <div className="min-w-0">
                        <p className={`font-extrabold text-sm ${prtReturnOpt === 'destination' ? 'text-green-800 dark:text-green-300' : 'text-slate-700 dark:text-slate-300'}`}>Continuar a Destino</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Ir a {assignedDest}</p>
                      </div>
                    </button>
                  ) : (
                    <div className="w-full text-left p-2.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 flex items-center gap-3 opacity-60">
                      <div className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0"></div>
                      <div className="min-w-0">
                        <p className="font-extrabold text-xs text-slate-500 dark:text-slate-400">Continuar a Destino</p>
                        <p className="text-[10px] font-semibold text-slate-400 truncate">Sin destino asignado al crear el traslado</p>
                      </div>
                    </div>
                  )}

                  {/* OPCION RETORNAR AL ORIGEN */}
                  <button type="button" onClick={() => { setPrtReturnOpt('origin'); setPrtReturnDest(''); }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${prtReturnOpt === 'origin' ? 'border-green-500 bg-green-50 dark:bg-green-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-green-200 dark:border-green-800/50'}`}>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${prtReturnOpt === 'origin' ? 'border-green-500' : 'border-slate-300 dark:border-slate-600'}`}>
                      {prtReturnOpt === 'origin' && <div className="w-2 h-2 bg-green-500 rounded-full"></div>}
                    </div>
                    <div className="min-w-0">
                      <p className={`font-extrabold text-sm ${prtReturnOpt === 'origin' ? 'text-green-800 dark:text-green-300' : 'text-slate-700 dark:text-slate-300'}`}>Retornar al Origen</p>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Volver a {prtApprovePromptJob.origin}</p>
                    </div>
                  </button>

                  {/* OPCION IR A OTRO DESTINO */}
                  <div onClick={() => { if (prtReturnOpt !== 'other') { setPrtReturnOpt('other'); setPrtReturnDest(''); } }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer ${prtReturnOpt === 'other' ? 'border-green-500 bg-green-50 dark:bg-green-900/30 shadow-sm' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-green-200 dark:border-green-800/50'}`}>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${prtReturnOpt === 'other' ? 'border-green-500' : 'border-slate-300 dark:border-slate-600'}`}>
                      {prtReturnOpt === 'other' && <div className="w-2 h-2 bg-green-500 rounded-full"></div>}
                    </div>
                    <div className="w-full min-w-0">
                      <p className={`font-extrabold text-sm ${prtReturnOpt === 'other' ? 'text-green-800 dark:text-green-300' : 'text-slate-700 dark:text-slate-300'}`}>Ir a Otro Destino</p>
                      {prtReturnOpt === 'other' ? (
                        <div className="mt-2 w-full relative z-[150]" onClick={e => e.stopPropagation()}>
                          <AutocompleteInput name="prtReturnDest" options={destinationOptions} value={prtReturnDest} onChange={e => setPrtReturnDest(e.target.value.toUpperCase())} required placeholder="Escribe el destino..." className="w-full bg-white dark:bg-slate-900 border border-green-300 dark:border-green-700/50 p-2.5 rounded-lg text-xs outline-none focus:ring-2 focus:ring-green-500 font-bold" />
                        </div>
                      ) : (
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Elige un nuevo lugar</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <button type="submit" disabled={processingId === `${prtApprovePromptJob.id}-prt_done`} className="w-full shrink-0 py-4 bg-green-600 hover:bg-green-700 text-white rounded-xl font-black text-sm shadow-md transition-colors mt-2 flex justify-center items-center gap-2 disabled:opacity-50 cursor-pointer">
                Confirmar y Continuar
              </button>
            </form>
          </div>
        );
      })()}

      {relayPromptJob && (
        <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-lg p-6 sm:p-8 max-w-sm w-full text-center relative animate-in zoom-in-95 border border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setRelayPromptJob(null)} className="absolute top-4 right-4 bg-slate-100 dark:bg-slate-800 p-2 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors"><X className="w-5 h-5 text-slate-700 dark:text-slate-300" /></button>
            <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 mb-1">Traspaso a Compañero</h3>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-5">Pide al otro conductor que escanee este código con la cámara de su celular para entregarle el auto.</p>

            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border-4 border-slate-100 dark:border-slate-800 shadow-inner inline-block">
              <img src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(`${window.location.origin}/?relay=${relayPromptJob.id}`)}`} alt="QR Relevo" className="w-48 h-48 mx-auto" />
            </div>

            <div className="mt-4 bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-2">O envíale el link por WhatsApp:</p>
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`🔑 Toma mi relevo del vehículo ${relayPromptJob.plate || relayPromptJob.vin} abriendo este link: ${window.location.origin}/?relay=${relayPromptJob.id}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-green-500 hover:bg-green-600 text-white font-black py-3 rounded-xl text-sm shadow-md transition-colors flex justify-center items-center gap-2"
              >
                <Share2 className="w-4 h-4" /> Enviar Link a Compañero
              </a>
            </div>
          </div>
        </div>
      )}

      {forceCloseJob && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm shadow-md flex flex-col max-h-[80vh] animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2"><CheckCircle className="w-5 h-5 text-emerald-500" /> Asignar y Finalizar</h3>
              <button onClick={() => setForceCloseJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">Selecciona al conductor que realizó este traslado. El acta se cerrará automáticamente a su nombre (como entrega sin recepción).</p>

            <div className="overflow-y-auto space-y-2 flex-1 pr-1">
              {getAssignableDrivers(drivers).map(d => (
                <button key={d.id} onClick={async () => {
                  showConfirm(`¿Guardar el traslado de la patente ${forceCloseJob.plate || forceCloseJob.vin} a nombre de ${d.name}?`, async () => {
                    try {
                      // NUEVO: Rescatar el borrador o checklist existente para no perder fotos ni info
                      const existingData = forceCloseJob.draft?.formData || forceCloseJob.checklist || {};

                      const mergedChecklist = {
                        ...existingData, // <-- Mantiene fotos, firmas previas, equipamiento, etc.
                        client: forceCloseJob.client || '',
                        brand: forceCloseJob.brand || '',
                        model: forceCloseJob.model || '',
                        plateOrVin: forceCloseJob.plate || forceCloseJob.vin || forceCloseJob.associatedPlate || '',
                        origin: forceCloseJob.origin || '',
                        destination: forceCloseJob.destination || '',
                        fuelLevel: existingData.fuelLevel || 50,
                        photos: existingData.photos || {},
                        docs: existingData.docs || {},
                        observations: existingData.observations || 'Cierre forzado por administrador.',
                        receiverName: existingData.receiverName || 'ENTREGA FORZADA (SIN RECEPCIÓN)',
                        receiverRut: existingData.receiverRut || 'N/A',
                        noReception: existingData.noReception !== undefined ? existingData.noReception : true,
                        signatureData: existingData.signatureData || null,
                        assignedDriverName: d.name
                      };

                      await updateDoc(doc(db, 'transport_jobs', forceCloseJob.id), {
                        status: 'completed',
                        completedAt: Date.now(),
                        acceptedByEmail: d.email,
                        assignedDrivers: [{ id: d.id, name: d.name, email: d.email }],
                        assignedEmails: [d.email],
                        checklist: mergedChecklist,
                        draft: deleteField(), // <-- Limpia el borrador al cerrar
                        phase: forceCloseJob.tripType === 'revision' ? 'prt_done' : 'arrived_destination',
                        prt_result: forceCloseJob.tripType === 'revision' ? (forceCloseJob.prt_result || 'aprobado') : null
                      });
                      notifyClient({ ...forceCloseJob, acceptedByEmail: d.email, assignedDriverName: d.name }, 'finalizado');
                      setForceCloseJob(null);
                      showAlert(`✅ Traslado cerrado exitosamente a nombre de ${d.name}.`);
                    } catch (e) { console.error(e); showAlert("Error al forzar el cierre."); }
                  });
                }} className="w-full text-left p-3 bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 dark:bg-emerald-900/30 hover:border-emerald-200 dark:border-emerald-800/50 border border-slate-100 dark:border-slate-800 rounded-xl transition-colors">
                  <p className="font-extrabold text-slate-800 dark:text-slate-200">{d.name}</p>
                  <p className="text-[10px] font-bold text-slate-400">{d.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* NUEVO MENÚ CENTRAL DE FLOTAS */}
      {showFleetMenu && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-xs shadow-lg flex flex-col animate-in zoom-in-95 border-t-8 border-sky-500 relative">
            <button onClick={() => setShowFleetMenu(false)} className="absolute top-4 right-4 p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors"><X className="w-5 h-5 text-slate-700 dark:text-slate-300" /></button>
            <div className="flex items-center gap-3 mb-6">
              <div className="bg-sky-100 dark:bg-sky-900/40 p-2.5 rounded-full"><Truck className="w-6 h-6 text-sky-600 dark:text-sky-400" /></div>
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 leading-tight">Gestión de<br />Flotas</h3>
            </div>
            <div className="space-y-3">
              <button onClick={() => { setShowFleetMenu(false); setFleetSelectedIds([]); setShowFleetModal(true); }} className="w-full bg-sky-50 dark:bg-sky-900/30 hover:bg-sky-100 dark:bg-sky-900/40 border border-sky-200 dark:border-sky-800/50 text-sky-700 dark:text-sky-400 font-extrabold py-3.5 rounded-xl transition-colors flex items-center gap-3 px-4 shadow-sm">
                <Plus className="w-5 h-5" /> Crear Nueva Flota
              </button>
              <button onClick={() => { setShowFleetMenu(false); setShowActiveFleetsModal(true); }} className="w-full bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-extrabold py-3.5 rounded-xl transition-colors flex items-center gap-3 px-4 shadow-sm">
                <Edit2 className="w-5 h-5 text-sky-500" /> Modificar Flotas
              </button>
              <button onClick={() => { setShowFleetMenu(false); setShowActiveFleetsModal(true); }} className="w-full bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-extrabold py-3.5 rounded-xl transition-colors flex items-center gap-3 px-4 shadow-sm">
                <Navigation className="w-5 h-5 text-sky-500" /> Flotas Activas
              </button>
            </div>
          </div>
        </div>
      )}

      {showFleetModal && (
        <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 w-full max-w-lg shadow-lg flex flex-col max-h-[95vh] border-t-8 border-sky-500 animate-in zoom-in-95">
            <div className="flex justify-between mb-4">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2"><Truck className="w-5 h-5 text-sky-600 dark:text-sky-400" /> Agrupar Flota</h3>
              <button onClick={() => setShowFleetModal(false)} className="bg-slate-100 dark:bg-slate-800 p-2 rounded-full hover:bg-slate-200 dark:bg-slate-700"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto space-y-4 flex-1">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Selecciona los traslados activos que viajarán juntos en convoy. Esto habilitará la firma masiva para todos los conductores de este grupo.</p>
              <div className="bg-slate-50 dark:bg-slate-900 border p-3 rounded-xl">
                <div className="max-h-60 overflow-y-auto space-y-1.5">
                  {activeJobs.length === 0 ? (
                    <p className="text-xs font-bold text-slate-400 text-center">No hay vehículos activos.</p>
                  ) : (
                    activeJobs.map(j => (
                      <label key={j.id} className="flex items-center gap-3 p-3 border rounded-xl bg-white dark:bg-slate-900 cursor-pointer hover:bg-slate-50 dark:bg-slate-900">
                        <input type="checkbox" className="w-4 h-4 accent-sky-600" checked={fleetSelectedIds.includes(j.id)} onChange={e => e.target.checked ? setFleetSelectedIds([...fleetSelectedIds, j.id]) : setFleetSelectedIds(fleetSelectedIds.filter(id => id !== j.id))} />
                        <div className="text-xs font-black text-slate-700 dark:text-slate-300 flex-1 min-w-0">
                          <div className="truncate">{getJobIdentifier(j)} - {j.tripType === 'simple' ? j.description : `${j.brand} ${j.model}`}</div>
                          {j.fleetGroup && <span className="text-[9px] bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-400 px-1 rounded uppercase mt-1 inline-block">Ya en Flota</span>}
                        </div>
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            <button onClick={handleCreateFleet} disabled={processingId === 'create-fleet'} className="w-full bg-sky-600 hover:bg-sky-700 text-white py-4 rounded-xl font-black mt-4 shadow-md transition-colors disabled:opacity-50">
              {processingId === 'create-fleet' ? 'Creando...' : 'Crear Grupo de Flota'}
            </button>
          </div>
        </div>
      )}

      {/* NUEVO MODAL: GESTIÓN DE FLOTAS ACTIVAS */}
      {showActiveFleetsModal && (
        <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 w-full max-w-lg shadow-lg flex flex-col max-h-[95vh] border-t-8 border-sky-500 animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2"><Navigation className="w-5 h-5 text-sky-600 dark:text-sky-400" /> Flotas Activas</h3>
              <button onClick={() => setShowActiveFleetsModal(false)} className="bg-slate-100 dark:bg-slate-800 p-2 rounded-full hover:bg-slate-200 dark:bg-slate-700"><X className="w-5 h-5 text-slate-700 dark:text-slate-300" /></button>
            </div>
            <div className="overflow-y-auto space-y-4 flex-1 pr-1">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">Aquí puedes ver los convoyes en ruta, quitar un vehículo específico o disolver flotas enteras.</p>
              {Object.keys(activeJobs.reduce((acc, j) => { if (j.fleetGroup) acc[j.fleetGroup] = true; return acc; }, {})).length === 0 ? (
                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl p-8 text-center flex flex-col items-center">
                  <Truck className="w-12 h-12 text-slate-300 mb-3" />
                  <p className="font-extrabold text-slate-500 dark:text-slate-400">No hay ninguna flota activa en este momento.</p>
                </div>
              ) : (
                Object.entries(activeJobs.reduce((acc, job) => {
                  if (job.fleetGroup) {
                    if (!acc[job.fleetGroup]) acc[job.fleetGroup] = [];
                    acc[job.fleetGroup].push(job);
                  }
                  return acc;
                }, {})).map(([fleetId, fleetJobs]) => (
                  <div key={fleetId} className="bg-white dark:bg-slate-900 border-2 border-sky-100 dark:border-sky-800/50 rounded-xl overflow-hidden shadow-sm mb-3">
                    <div className="bg-sky-50 dark:bg-sky-900/30 p-3 flex justify-between items-center border-b border-sky-100 dark:border-sky-800/50">
                      <p className="font-black text-sky-800 dark:text-sky-300 text-sm flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Convoy: <span className="font-bold text-sky-500 text-xs">{fleetId.replace('FLT-', '')}</span>
                      </p>
                      <span className="bg-sky-200 text-sky-700 dark:text-sky-400 text-[10px] font-black px-2 py-0.5 rounded-lg">{fleetJobs.length} veh.</span>
                    </div>
                    <div className="p-3 space-y-2">
                      {fleetJobs.map(j => (
                        <div key={j.id} className="flex justify-between items-center bg-slate-50 dark:bg-slate-900 hover:bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 transition-colors">
                          <div className="flex-1 min-w-0 flex items-center gap-2">
                            <div className="w-1.5 h-1.5 bg-sky-400 rounded-full shrink-0"></div>
                            <div className="min-w-0">
                              <p className="font-extrabold text-slate-700 dark:text-slate-300 text-xs truncate flex items-center gap-1.5">
                                {getJobIdentifier(j)}
                              </p>
                              <p className="text-[9px] font-bold text-slate-400 truncate uppercase tracking-wide">
                                {j.tripType === 'simple' ? j.description : `${j.brand} ${j.model}`}
                              </p>
                            </div>
                          </div>
                          <button onClick={() => {
                            showConfirm(`¿Quitar la patente ${getJobIdentifier(j)} de este convoy?`, async () => {
                              try { await updateDoc(doc(db, 'transport_jobs', j.id), { fleetGroup: deleteField() }); showAlert("✅ Vehículo removido del convoy."); } catch { showAlert("❌ Error al desagrupar."); }
                            });
                          }} className="text-red-400 hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-900/30 p-2 rounded-lg transition-colors shrink-0" title="Quitar de la flota">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="p-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
                      <button onClick={() => {
                        showConfirm("⚠️ ¿Estás seguro de desarmar y disolver este convoy completo? Los vehículos volverán a ser individuales.", async () => {
                          setProcessingId(`disband-${fleetId}`);
                          try {
                            for (const j of fleetJobs) { await updateDoc(doc(db, 'transport_jobs', j.id), { fleetGroup: deleteField() }); }
                            showAlert("✅ Convoy desarmado completamente.");
                          } catch { showAlert("❌ Error al desarmar flota."); } finally { setProcessingId(null); }
                        });
                      }} disabled={processingId === `disband-${fleetId}`} className="w-full text-center text-[11px] font-black text-red-500 hover:text-red-700 dark:text-red-400 hover:bg-red-100 dark:bg-red-900/40 py-2.5 rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50">
                        {processingId === `disband-${fleetId}` ? <Clock className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        Disolver Convoy
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {dupPromptJob && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 w-full max-w-md shadow-lg flex flex-col max-h-[90vh] animate-in zoom-in-95 border-t-8 border-sky-500">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2"><Repeat className="w-5 h-5 text-sky-600 dark:text-sky-400" /> Nuevo Traslado</h3>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
                  {dupPromptJob.tripType === 'simple' ? dupPromptJob.description : `${dupPromptJob.brand} ${dupPromptJob.model}`} • {getJobIdentifier(dupPromptJob)}
                </p>
              </div>
              <button onClick={() => setDupPromptJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors"><X className="w-5 h-5" /></button>
            </div>

            <div className="overflow-y-auto space-y-5 pr-1 pb-4">

              {/* OPCIONES DE RUTA */}
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">¿Qué tipo de ruta hará ahora?</label>

                <button onClick={() => setDupMode('clone')} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 ${dupMode === 'clone' ? 'border-sky-600 bg-sky-50 dark:bg-sky-900/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-sky-200 dark:border-sky-800/50'}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${dupMode === 'clone' ? 'border-sky-600' : 'border-slate-300 dark:border-slate-600'}`}>
                    {dupMode === 'clone' && <div className="w-2 h-2 bg-sky-600 rounded-full"></div>}
                  </div>
                  <div>
                    <p className={`font-extrabold text-sm ${dupMode === 'clone' ? 'text-sky-800 dark:text-sky-300' : 'text-slate-700 dark:text-slate-300'}`}>Clonar Exactamente Igual</p>
                    <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">{dupPromptJob.origin} → {dupPromptJob.destination || 'Mismo destino'}</p>
                  </div>
                </button>

                <button onClick={() => setDupMode('return')} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 ${dupMode === 'return' ? 'border-sky-600 bg-sky-50 dark:bg-sky-900/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-sky-200 dark:border-sky-800/50'}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${dupMode === 'return' ? 'border-sky-600' : 'border-slate-300 dark:border-slate-600'}`}>
                    {dupMode === 'return' && <div className="w-2 h-2 bg-sky-600 rounded-full"></div>}
                  </div>
                  <div>
                    <p className={`font-extrabold text-sm ${dupMode === 'return' ? 'text-sky-800 dark:text-sky-300' : 'text-slate-700 dark:text-slate-300'}`}>Retornar al Origen</p>
                    <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">{dupPromptJob.tripType === 'revision' ? 'PRT' : (dupPromptJob.destination || dupPromptJob.origin)} ➔ {dupPromptJob.origin}</p>
                  </div>
                </button>

                <div onClick={() => { if (dupMode !== 'continue') { setDupMode('continue'); setDupDestination(''); } }} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 cursor-pointer ${dupMode === 'continue' ? 'border-sky-600 bg-sky-50 dark:bg-sky-900/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-sky-200 dark:border-sky-800/50'}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${dupMode === 'continue' ? 'border-sky-600' : 'border-slate-300 dark:border-slate-600'}`}>
                    {dupMode === 'continue' && <div className="w-2 h-2 bg-sky-600 rounded-full"></div>}
                  </div>
                  <div className="w-full min-w-0">
                    <p className={`font-extrabold text-sm ${dupMode === 'continue' ? 'text-sky-800 dark:text-sky-300' : 'text-slate-700 dark:text-slate-300'}`}>Continuar a Otro Destino</p>
                    {dupMode === 'continue' ? (
                      <div className="mt-2 animate-in fade-in slide-in-from-top-1 w-full relative z-[100]">
                        <AutocompleteInput name="dupDestination" options={destinationOptions} value={dupDestination} onChange={e => setDupDestination(e.target.value.toUpperCase())} placeholder="Escribe el nuevo destino..." className="w-full bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/50 p-2.5 rounded-lg text-xs outline-none focus:ring-2 focus:ring-sky-400 font-bold" />
                      </div>
                    ) : (
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">{dupPromptJob.tripType === 'revision' ? 'PRT' : (dupPromptJob.destination || dupPromptJob.origin)} ➔ ???</p>
                    )}
                  </div>
                </div>

                <button onClick={() => setDupMode('scratch')} className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 ${dupMode === 'scratch' ? 'border-sky-600 bg-sky-50 dark:bg-sky-900/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-sky-200 dark:border-sky-800/50'}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${dupMode === 'scratch' ? 'border-sky-600' : 'border-slate-300 dark:border-slate-600'}`}>
                    {dupMode === 'scratch' && <div className="w-2 h-2 bg-sky-600 rounded-full"></div>}
                  </div>
                  <div>
                    <p className={`font-extrabold text-sm ${dupMode === 'scratch' ? 'text-sky-800 dark:text-sky-300' : 'text-slate-700 dark:text-slate-300'}`}>Crear desde 0 con datos de vehículo</p>
                    <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">Abre el formulario con los datos pre-cargados</p>
                  </div>
                </button>
              </div>

              {/* ASIGNACIÓN DE CONDUCTORES (MÚLTIPLE) */}
              {dupMode !== 'scratch' && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Asignar a Conductores</label>
                  <div className="bg-slate-50 dark:bg-slate-900 border-2 border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="max-h-40 overflow-y-auto p-1.5 space-y-1 scrollbar-none">

                      <div onClick={() => setDupDriverEmails([])} className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${dupDriverEmails.length === 0 ? 'border-sky-500 bg-sky-50 dark:bg-sky-900/30' : 'border-transparent hover:bg-slate-100 dark:bg-slate-800'}`}>
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border-2 transition-colors ${dupDriverEmails.length === 0 ? 'border-sky-600 bg-sky-600' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'}`}>
                          {dupDriverEmails.length === 0 && <CheckCircle className="w-3 h-3 text-white" />}
                        </div>
                        <span className={`text-xs font-black ${dupDriverEmails.length === 0 ? 'text-sky-800 dark:text-sky-300' : 'text-slate-600 dark:text-slate-400'}`}>Nadie aún (Bolsa de Trabajo)</span>
                      </div>

                      {getAssignableDrivers(drivers).map(d => {
                        const isSelected = dupDriverEmails.includes(d.email);
                        return (
                          <div key={d.id} onClick={() => {
                            if (isSelected) {
                              setDupDriverEmails(dupDriverEmails.filter(email => email !== d.email));
                            } else {
                              setDupDriverEmails([...dupDriverEmails, d.email]);
                            }
                          }} className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${isSelected ? 'border-sky-500 bg-sky-50 dark:bg-sky-900/30' : 'border-transparent hover:bg-slate-100 dark:bg-slate-800'}`}>
                            <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border-2 transition-colors ${isSelected ? 'border-sky-600 bg-sky-600' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'}`}>
                              {isSelected && <CheckCircle className="w-3 h-3 text-white" />}
                            </div>
                            <span className={`text-xs font-black ${isSelected ? 'text-sky-800 dark:text-sky-300' : 'text-slate-700 dark:text-slate-300'}`}>{d.name}</span>
                          </div>
                        );
                      })}

                    </div>
                  </div>
                </div>
              )}

            </div>

            <div className="flex gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 mt-auto">
              <button onClick={() => setDupPromptJob(null)} className="flex-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 py-3.5 rounded-xl font-extrabold text-sm transition-colors">Cancelar</button>
              <button onClick={executeDuplicate} disabled={processingId === `dup-${dupPromptJob.id}`} className="flex-[2] bg-sky-600 hover:bg-sky-700 text-white py-3.5 rounded-xl font-extrabold text-sm transition-colors shadow-lg shadow-sky-200 flex justify-center items-center gap-2 disabled:opacity-50">
                {processingId === `dup-${dupPromptJob.id}` ? <Clock className="w-5 h-5 animate-spin" /> : 'Crear Traslado'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NUEVO MODAL: EDITAR CONDUCTOR DEL TRASLADO */}
      {editDriverJob && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const newDriverEmail = e.target.newDriver.value;
            if (!newDriverEmail) return showAlert("Selecciona un conductor válido");
            const newDriver = drivers.find(d => d.email === newDriverEmail);
            if (!newDriver) return showAlert("Conductor no encontrado");

            setProcessingId(`${editDriverJob.id}-driver`);
            try {
              const updateData = {
                acceptedByEmail: newDriver.email,
                assignedDrivers: [{
                  email: newDriver.email,
                  name: newDriver.name || "Conductor",
                  role: 'driver',
                  addedAt: Date.now()
                }]
              };

              if (editDriverJob.checklist) {
                updateData['checklist.assignedDriverName'] = newDriver.name || "Conductor";
              }

              await updateDoc(doc(db, 'transport_jobs', editDriverJob.id), updateData);
              showAlert("✅ Conductor actualizado correctamente.");
              setEditDriverJob(null);
            } catch (err) {
              console.error(err);
              showAlert("❌ Error al actualizar el conductor. [ERR-DB-DRIVER]");
            } finally {
              setProcessingId(null);
            }
          }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm space-y-5 shadow-lg border-t-8 border-blue-500 animate-in zoom-in-95">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <Users className="w-6 h-6 text-blue-600 dark:text-blue-400" /> Cambiar Conductor
              </h3>
              <button type="button" onClick={() => setEditDriverJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors">
                <X className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Trabajo a editar</p>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                {editDriverJob.tripType === 'simple' ? editDriverJob.description : `${editDriverJob.brand} ${editDriverJob.model}`}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{getJobIdentifier(editDriverJob)}</p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-2">Conductor Actual: {editDriverJob.acceptedByEmail}</p>
            </div>
            <div>
              <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest ml-1">Nuevo Conductor</label>
              <select name="newDriver" required defaultValue={editDriverJob.acceptedByEmail || ""} className="w-full border-2 border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-900/30 p-3.5 rounded-xl font-black text-sm text-blue-900 dark:text-blue-300 outline-none focus:border-blue-500 mt-1 shadow-sm">
                <option value="" disabled>Selecciona un conductor...</option>
                {getAssignableDrivers(drivers).map(d => (
                  <option key={d.email} value={d.email}>{d.name} ({d.email})</option>
                ))}
              </select>
            </div>
            <button type="submit" disabled={processingId === `${editDriverJob.id}-driver`} className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-sm shadow-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {processingId === `${editDriverJob.id}-driver` ? <Clock className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {processingId === `${editDriverJob.id}-driver` ? 'Guardando...' : 'Actualizar Conductor'}
            </button>
          </form>
        </div>
      )}

      {/* NUEVO MODAL: EDITAR FECHA DEL TRASLADO */}
      {editDateJob && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const dateVal = e.target.newDate.value;
            if (!dateVal) return showAlert("Selecciona una fecha válida");

            // Creamos un timestamp a las 12:00 del día seleccionado para evitar problemas de zona horaria
            const [y, m, d] = dateVal.split('-');
            const newDateObj = new Date(y, m - 1, d, 12, 0, 0);
            const newTimestamp = newDateObj.getTime();

            setProcessingId(`${editDateJob.id}-date`);
            try {
              await updateDoc(doc(db, 'transport_jobs', editDateJob.id), {
                completedAt: newTimestamp,
                scheduledDate: dateVal // Mantenemos coherencia
              });
              showAlert("✅ Fecha actualizada correctamente.");
              setEditDateJob(null);
            } catch (err) {
              console.error(err);
              showAlert("❌ Error al actualizar la fecha. [ERR-DB-DATE]");
            } finally {
              setProcessingId(null);
            }
          }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm space-y-5 shadow-lg border-t-8 border-blue-500 animate-in zoom-in-95">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <Clock className="w-6 h-6 text-blue-600 dark:text-blue-400" /> Corregir Fecha
              </h3>
              <button type="button" onClick={() => setEditDateJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors">
                <X className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Trabajo a editar</p>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                {editDateJob.tripType === 'simple' ? editDateJob.description : `${editDateJob.brand} ${editDateJob.model}`}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{getJobIdentifier(editDateJob)}</p>
            </div>
            <div>
              <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest ml-1">Fecha Real de Término</label>
              <input name="newDate" type="date" defaultValue={new Date(editDateJob.completedAt || editDateJob.createdAt).toISOString().split('T')[0]} required className="w-full border-2 border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-900/30 p-3.5 rounded-xl font-black text-lg text-blue-900 dark:text-blue-300 outline-none focus:border-blue-500 mt-1 shadow-sm" />
            </div>
            <button type="submit" disabled={processingId === `${editDateJob.id}-date`} className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-sm shadow-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {processingId === `${editDateJob.id}-date` ? <Clock className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {processingId === `${editDateJob.id}-date` ? 'Guardando...' : 'Actualizar Fecha'}
            </button>
          </form>
        </div>
      )}

      {/* NUEVO MODAL: EDITAR COBRO DEL TRASLADO */}
      {editPriceJob && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const newPrice = Number(e.target.price.value) || 0;
            setProcessingId(`${editPriceJob.id}-price`);
            try {
              await updateDoc(doc(db, 'transport_jobs', editPriceJob.id), { companyPrice: newPrice });
              showAlert("✅ Ingreso actualizado correctamente.");
              setEditPriceJob(null);
            } catch (err) {
              console.error(err);
              showAlert("❌ Error al actualizar el cobro. [ERR-DB-PRICE]");
            } finally {
              setProcessingId(null);
            }
          }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm space-y-5 shadow-lg border-t-8 border-emerald-500 animate-in zoom-in-95">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <DollarSign className="w-6 h-6 text-emerald-600 dark:text-emerald-400" /> Editar Cobro
              </h3>
              <button type="button" onClick={() => setEditPriceJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors">
                <X className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Trabajo a editar</p>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                {editPriceJob.tripType === 'simple' ? editPriceJob.description : `${editPriceJob.brand} ${editPriceJob.model}`}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{getJobIdentifier(editPriceJob)}</p>
            </div>
            <div>
              <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest ml-1">Nuevo Valor del Servicio ($)</label>
              <input name="price" type="number" defaultValue={editPriceJob.companyPrice || 0} required autoFocus className="w-full border-2 border-emerald-200 dark:border-emerald-800/50 bg-emerald-50 dark:bg-emerald-900/30 p-3.5 rounded-xl font-black text-xl text-emerald-900 dark:text-emerald-300 outline-none focus:border-emerald-500 mt-1 shadow-sm" />
            </div>
            <button type="submit" disabled={processingId === `${editPriceJob.id}-price`} className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-sm shadow-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {processingId === `${editPriceJob.id}-price` ? <Clock className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {processingId === `${editPriceJob.id}-price` ? 'Guardando...' : 'Guardar Nuevo Valor'}
            </button>
          </form>
        </div>
      )}

      {/* NUEVO MODAL: EDITAR KILOMETRAJE DEL TRASLADO */}
      {editKmJob && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-[200] p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            let rawValue = e.target.kmValue.value.trim();
            if (!rawValue) return showAlert("Ingresa un valor válido.");

            // Reemplazamos la coma por punto para formatear a número y luego reconstruimos el string
            rawValue = rawValue.replace(',', '.');
            const numValue = parseFloat(rawValue);

            if (isNaN(numValue)) return showAlert("El valor debe ser numérico.");

            const finalKmStr = numValue.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';

            setProcessingId(`${editKmJob.id}-km`);
            try {
              await updateDoc(doc(db, 'transport_jobs', editKmJob.id), { drivenDistance: finalKmStr });
              showAlert("✅ Kilometraje actualizado manualmente.");
              setEditKmJob(null);
            } catch (err) {
              console.error(err);
              showAlert("❌ Error al actualizar el kilometraje. [ERR-DB-KM]");
            } finally {
              setProcessingId(null);
            }
          }} className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm space-y-5 shadow-lg border-t-8 border-emerald-500 animate-in zoom-in-95">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <MapIcon className="w-6 h-6 text-emerald-600 dark:text-emerald-400" /> Editar Distancia
              </h3>
              <button type="button" onClick={() => setEditKmJob(null)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:bg-slate-700 transition-colors">
                <X className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Trabajo a editar</p>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                {editKmJob.tripType === 'simple' ? editKmJob.description : `${editKmJob.brand} ${editKmJob.model}`}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{getJobIdentifier(editKmJob)}</p>
            </div>
            <div>
              <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest ml-1">Distancia Total (KM)</label>
              <div className="relative mt-1">
                <input name="kmValue" type="text" inputMode="decimal" defaultValue={editKmJob.drivenDistance ? editKmJob.drivenDistance.replace(/[^\d.,]/g, '') : ''} required autoFocus autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 border-emerald-200 dark:border-emerald-800/50 bg-emerald-50 dark:bg-emerald-900/30 p-3.5 pr-12 rounded-xl font-black text-xl text-emerald-900 dark:text-emerald-300 outline-none focus:border-emerald-500 shadow-sm" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-black text-emerald-600 dark:text-emerald-400/50">km</span>
              </div>
            </div>
            <button type="submit" disabled={processingId === `${editKmJob.id}-km`} className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-sm shadow-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {processingId === `${editKmJob.id}-km` ? <Clock className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {processingId === `${editKmJob.id}-km` ? 'Guardando...' : 'Guardar Kilometraje'}
            </button>
          </form>
        </div>
      )}

      {showBulkSign && (
        <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-[200] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 w-full max-w-lg shadow-lg flex flex-col max-h-[95vh] border-t-8 border-emerald-500">
            <div className="flex justify-between mb-4">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 flex items-center gap-2"><PenTool className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> Firma Masiva</h3>
              <button onClick={() => setShowBulkSign(false)} className="bg-slate-100 dark:bg-slate-800 p-2 rounded-full hover:bg-slate-200 dark:bg-slate-700"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto space-y-4 flex-1">
              <div className="bg-slate-50 dark:bg-slate-900 border p-3 rounded-xl">
                <p className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase mb-2">Selecciona los vehículos a entregar:</p>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {inProgressJobsList.filter(j => j.fleetGroup).length === 0 ? (
                    <p className="text-xs font-bold text-slate-400 text-center">No perteneces a ninguna flota activa.</p>
                  ) : (
                    inProgressJobsList.filter(j => j.fleetGroup).map(j => (
                      <label key={j.id} className="flex items-center gap-3 p-3 border rounded-xl bg-white dark:bg-slate-900 cursor-pointer hover:bg-slate-50 dark:bg-slate-900">
                        <input type="checkbox" className="w-4 h-4 accent-emerald-600" checked={bulkSelectedIds.includes(j.id)} onChange={e => e.target.checked ? setBulkSelectedIds([...bulkSelectedIds, j.id]) : setBulkSelectedIds(bulkSelectedIds.filter(id => id !== j.id))} />
                        <div className="text-xs font-black text-slate-700 dark:text-slate-300">
                          {getJobIdentifier(j)} - {j.tripType === 'simple' ? j.description : `${j.brand} ${j.model}`}
                        </div>
                      </label>
                    ))
                  )}
                </div>
              </div>
              <input type="text" placeholder="Nombre del Receptor" value={bulkReceiverName} onChange={e => setBulkReceiverName(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck="false" className="w-full border-2 p-3 rounded-xl font-bold outline-none focus:border-emerald-500" />
              <input type="text" placeholder="RUT Receptor" maxLength="12" value={bulkReceiverRut} onChange={(e) => { let val = e.target.value.replace(/[^0-9kK]/g, '').toUpperCase(); if (val.length > 1) { const dv = val.slice(-1); const body = val.slice(0, -1); val = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv; } setBulkReceiverRut(val); }} autoComplete="off" autoCorrect="off" spellCheck="false" autoCapitalize="characters" className="w-full border-2 p-3 rounded-xl font-bold outline-none focus:border-emerald-500" />
              <div className="border-2 rounded-xl overflow-hidden">
                <SignaturePad onSave={d => setBulkSignature(d)} onClear={() => setBulkSignature(null)} />
              </div>
            </div>
            <button onClick={handleBulkSignSubmit} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 rounded-xl font-black mt-4 shadow-md transition-colors">Finalizar Flota</button>
          </div>
        </div>
      )}

      <BulkReplaceModal
        showReplaceModal={showReplaceModal}
        setShowReplaceModal={setShowReplaceModal}
        replaceField={replaceField}
        setReplaceField={setReplaceField}
        replaceSearchTerm={replaceSearchTerm}
        setReplaceSearchTerm={setReplaceSearchTerm}
        replaceNewTerm={replaceNewTerm}
        setReplaceNewTerm={setReplaceNewTerm}
        executeBulkReplace={executeBulkReplace}
        processingId={processingId}
      />

      <GuideUploadModal
        guideUploadJob={guideUploadJob}
        setGuideUploadJob={setGuideUploadJob}
        guideLink={guideLink}
        setGuideLink={setGuideLink}
        guideFileBase64={guideFileBase64}
        setGuideFileBase64={setGuideFileBase64}
        processingId={processingId}
        setProcessingId={setProcessingId}
        showAlert={showAlert}
        notifyClient={notifyClient}
        db={db}
      />

      <FullScreenPhotoModal
        fullScreenPhoto={fullScreenPhoto}
        setFullScreenPhoto={setFullScreenPhoto}
      />

      <JobExpenseModal
        job={expenseModalJob}
        isOpen={Boolean(expenseModalJob)}
        onClose={() => setExpenseModalJob(null)}
        currentUserEmail={currentUserEmail}
        drivers={drivers}
        showAlert={showAlert}
        showConfirm={showConfirm}
        db={db}
        setFullScreenPhoto={setFullScreenPhoto}
      />

      <HistoryModal
        selectedHistoryJob={selectedHistoryJob}
        setSelectedHistoryJob={setSelectedHistoryJob}
        getJobIdentifier={getJobIdentifier}
        getRouteStr={getRouteStr}
        vehicles={vehicles}
        drivers={drivers}
        setFullScreenPhoto={setFullScreenPhoto}
        cpyWapp={cpyWapp}
      />



      {/* NUEVO MODAL: REQUISITO LLEGADA (GENERAL / GRANDLEASING) */}

      <PickupModal
        pickupPromptJob={pickupPromptJob}
        setPickupPromptJob={setPickupPromptJob}
        pickupMileage={pickupMileage}
        setPickupMileage={setPickupMileage}
        pickupPhoto={pickupPhoto}
        setPickupPhoto={setPickupPhoto}
        pickupFuelPhoto={pickupFuelPhoto}
        setPickupFuelPhoto={setPickupFuelPhoto}
        pickupFuelLevel={pickupFuelLevel}
        setPickupFuelLevel={setPickupFuelLevel}
        processingId={processingId}
        submitPickup={submitPickup}
        handleRequestPhotoOverride={handleRequestPhotoOverride}
        openCamera={(title, target) => setCameraConfig({ isOpen: true, title, target })}
        vehicles={vehicles}
      />

      <ArrivalModal
        arrivalPromptJob={arrivalPromptJob}
        setArrivalPromptJob={setArrivalPromptJob}
        arrivalMileage={arrivalMileage}
        setArrivalMileage={setArrivalMileage}
        arrivalPhoto={arrivalPhoto}
        setArrivalPhoto={setArrivalPhoto}
        arrivalFuelPhoto={arrivalFuelPhoto}
        setArrivalFuelPhoto={setArrivalFuelPhoto}
        arrivalFuelLevel={arrivalFuelLevel}
        setArrivalFuelLevel={setArrivalFuelLevel}
        processingId={processingId}
        submitArrival={submitArrival}
        handleRequestPhotoOverride={handleRequestPhotoOverride}
        openCamera={(title, target) => setCameraConfig({ isOpen: true, title, target })}
        vehicles={vehicles}
      />

      {/* --- CÁMARA INTERNA NATIVA --- */}
      <InAppCamera
        isOpen={cameraConfig.isOpen}
        title={cameraConfig.title}
        onClose={() => setCameraConfig({ isOpen: false, title: '', target: null })}
        onCapture={async (file) => {
          setProcessingId('processing-' + cameraConfig.target);
          if (cameraConfig.target === 'arrivalPhoto') {
            try {
              const compressed = await resizeAndWatermarkImage(file, 800, 0.5);
              setArrivalPhoto(compressed.base64);
            } catch { showAlert("❌ Error procesando foto del odómetro. Código: [ERR-PHOTO-ODOMETER]"); }
          } else if (cameraConfig.target === 'arrivalFuelPhoto') {
            try {
              const compressed = await resizeAndWatermarkImage(file, 800, 0.5);
              setArrivalFuelPhoto(compressed.base64);
            } catch { showAlert("❌ Error procesando foto de combustible. Código: [ERR-PHOTO-FUEL]"); }
          } else if (cameraConfig.target === 'pickupPhoto') {
            try {
              const compressed = await resizeAndWatermarkImage(file, 800, 0.5);
              setPickupPhoto(compressed.base64);
            } catch { showAlert("❌ Error procesando foto del odómetro. Código: [ERR-PHOTO-ODOMETER]"); }
          } else if (cameraConfig.target === 'pickupFuelPhoto') {
            try {
              const compressed = await resizeAndWatermarkImage(file, 800, 0.5);
              setPickupFuelPhoto(compressed.base64);
            } catch { showAlert("❌ Error procesando foto de combustible. Código: [ERR-PHOTO-FUEL]"); }
          }
          setProcessingId(null);
        }}
      />

      {/* Modal de Confirmación para iOS/Safari al Compartir PDF y Texto */}
      {pdfReadyToShare && (
        <div className="fixed inset-0 bg-slate-900/90 z-[9999] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl w-full max-w-sm flex flex-col items-center text-center border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 max-h-[92dvh] overflow-y-auto">
            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-full flex items-center justify-center mb-3 shadow-inner shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="font-black text-lg mb-1 text-slate-800 dark:text-slate-200">¡Documento Listo!</h3>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3 leading-relaxed">
              En iPhone, el recuadro de comentario al adjuntar PDF en WhatsApp puede quitar los saltos de línea. Usa <span className="font-bold text-slate-700 dark:text-slate-200">Enviar Texto a WhatsApp</span> o pégalo directo en el chat.
            </p>

            <div className="w-full mb-3 text-left bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Resumen con formato</span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(pdfReadyToShare.textToShare);
                    if (ok) {
                      setModalCopied(true);
                      setTimeout(() => setModalCopied(false), 2000);
                    } else {
                      showAlert("❌ [ERR-CLIP-04] Tu navegador bloqueó el copiado automático. Mantén presionado el texto para copiarlo.");
                    }
                  }}
                  className="text-[11px] font-bold px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 flex items-center gap-1 cursor-pointer"
                >
                  {modalCopied ? <><CheckCircle className="w-3 h-3 text-emerald-500" /> Copiado</> : <><Copy className="w-3 h-3" /> Copiar Texto</>}
                </button>
              </div>
              <textarea
                readOnly
                rows={4}
                value={pdfReadyToShare.textToShare}
                onFocus={(e) => {
                  e.target.select();
                  try { e.target.setSelectionRange(0, e.target.value.length); } catch { /* ignore */ }
                }}
                className="w-full bg-transparent text-xs font-mono text-slate-700 dark:text-slate-200 resize-none outline-none leading-snug whitespace-pre-wrap"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (navigator.canShare && navigator.canShare({ files: [pdfReadyToShare.file] })) {
                  navigator.share({ files: [pdfReadyToShare.file] })
                    .then(() => {
                      if (!getPlatformConfig().share.keepModalOpenAfterPdfShare) setPdfReadyToShare(null);
                    })
                    .catch(e => {
                      if (e.name !== 'AbortError') {
                        showAlert("⚠️ [ERR-SHARE-PDF-01] Tu dispositivo rechazó compartir el archivo directamente. Lo descargaremos en su lugar.");
                        pdfReadyToShare.docPDF.save(pdfReadyToShare.fileName);
                        setPdfReadyToShare(null);
                      }
                    });
                } else {
                  pdfReadyToShare.docPDF.save(pdfReadyToShare.fileName);
                  setPdfReadyToShare(null);
                }
              }}
              className="w-full bg-[#25D366] text-white font-bold py-3.5 rounded-xl flex justify-center items-center gap-2 mb-2 hover:bg-[#128C7E] transition-colors shadow-md text-sm cursor-pointer"
            >
              <Share2 className="w-4 h-4" /> Compartir PDF (Archivo)
            </button>

            <button
              type="button"
              onClick={() => {
                window.open(`https://wa.me/?text=${encodeURIComponent(pdfReadyToShare.textToShare)}`, '_blank');
              }}
              className="w-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-bold py-3 rounded-xl flex justify-center items-center gap-2 mb-2 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition-colors text-xs cursor-pointer"
            >
              Enviar Texto Formateado a WhatsApp
            </button>

            <button
              type="button"
              onClick={() => {
                pdfReadyToShare.docPDF.save(pdfReadyToShare.fileName);
                setPdfReadyToShare(null);
              }}
              className="w-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold py-3 rounded-xl flex justify-center items-center gap-2 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-xs cursor-pointer"
            >
              <FileDown className="w-4 h-4" /> Descargar al Dispositivo
            </button>

            <button type="button" onClick={() => setPdfReadyToShare(null)} className="w-full text-slate-400 dark:text-slate-500 text-xs font-bold py-3 mt-1 uppercase tracking-widest hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer">
              Cerrar
            </button>
          </div>
        </div>
      )}

      <DriveBackupProgressModal
        state={driveBackupModal}
        onCancel={() => { driveBackupCancelRef.current = true; }}
        onClose={() => setDriveBackupModal(null)}
      />

    </div>
  );
}
