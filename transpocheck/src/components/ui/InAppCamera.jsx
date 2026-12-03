import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Camera, X, CheckCircle, RefreshCw, Edit3, AlertCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { safeStorageSet } from '../../utils/helpers';
import { getPlatformConfig, classifyCamerasForPlatform, acquireCameraStreamForPlatform } from '../../utils/platformConfig';

const dataUrlToJpegBlob = (dataUrl) => {
  const parts = dataUrl.split(',');
  const byteString = atob(parts[1]);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i += 1) {
    bytes[i] = byteString.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/jpeg' });
};

const canvasToJpegFile = (canvas, filename, quality = 0.9) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const finishFromDataUrl = () => {
      if (settled) return;
      settled = true;
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const blob = dataUrlToJpegBlob(dataUrl);
        resolve(new File([blob], filename, { type: 'image/jpeg' }));
      } catch (err) {
        reject(err);
      }
    };

    const fallbackTimer = setTimeout(finishFromDataUrl, 1500);

    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          if (settled) return;
          clearTimeout(fallbackTimer);
          if (blob) {
            settled = true;
            resolve(new File([blob], filename, { type: 'image/jpeg' }));
          } else {
            finishFromDataUrl();
          }
        }, 'image/jpeg', quality);
      } else {
        clearTimeout(fallbackTimer);
        finishFromDataUrl();
      }
    } catch {
      clearTimeout(fallbackTimer);
      finishFromDataUrl();
    }
  });

export default function InAppCamera({ isOpen, onClose, onCapture, title, enableAnnotation = false }) {
  const platformConfig = getPlatformConfig();
  const [stream, setStream] = useState(null);
  const [devices, setDevices] = useState([]);
  const [currentDeviceId, setCurrentDeviceId] = useState(null);
  const [landscapeAngle, setLandscapeAngle] = useState(0);
  const [digitalZoom, setDigitalZoom] = useState(1);
  const [activeZoomLabel, setActiveZoomLabel] = useState(0.5);
  const [isManualOverride, setIsManualOverride] = useState(false);
  const [isSwitchingLens, setIsSwitchingLens] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const videoRef = useRef(null);

  // Hardware Camera Classification Refs
  const mainCameraRef = useRef(null);
  const ultraCameraRef = useRef(null);
  const teleCameraRef = useRef(null);
  const currentDeviceIdRef = useRef(null);
  const streamRef = useRef(null);
  const toastTimeoutRef = useRef(null);
  const sessionIdRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const isCapturingRef = useRef(false);

  // States for Photo Annotation
  const [previewImage, setPreviewImage] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const canvasRef = useRef(null);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Sync stream ref
  useEffect(() => {
    streamRef.current = stream;
  }, [stream]);

  // Sync current device ID ref
  useEffect(() => {
    currentDeviceIdRef.current = currentDeviceId;
  }, [currentDeviceId]);

  const showToast = (msg) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const stopStreamTracks = (targetStream) => {
    if (!targetStream) return;
    targetStream.getTracks().forEach(t => {
      try { t.stop(); } catch { /* ignore */ }
    });
  };

  const stopActiveTracks = () => {
    if (streamRef.current) {
      stopStreamTracks(streamRef.current);
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      try { videoRef.current.srcObject = null; } catch { /* ignore */ }
    }
    setIsCameraReady(false);
  };

  const applyActiveStream = (nextStream, nextDeviceId) => {
    streamRef.current = nextStream;
    setStream(nextStream);
    if (nextDeviceId !== undefined) {
      currentDeviceIdRef.current = nextDeviceId;
      setCurrentDeviceId(nextDeviceId);
    }
  };

  // Clasifica los dispositivos de cámara disponibles según la configuración de la plataforma detectada
  const classifyCameras = (deviceList, activeDeviceId) =>
    classifyCamerasForPlatform(platformConfig, deviceList, activeDeviceId);

  const safeGetUserMedia = (targetDeviceId) =>
    acquireCameraStreamForPlatform(platformConfig, targetDeviceId);

  const startCamera = async () => {
    const mySessionId = ++sessionIdRef.current;
    setCameraError(null);
    setIsCameraReady(false);
    stopActiveTracks();

    try {
      // 1. Abrir cámara base por defecto
      let initialStream = await safeGetUserMedia(null);
      if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
        stopStreamTracks(initialStream);
        return;
      }

      let activeTrack = initialStream.getVideoTracks()[0];
      let activeDeviceId = activeTrack?.getSettings()?.deviceId || null;

      // 2. Enumerate devices para conocer el hardware físico del teléfono
      const devs = await navigator.mediaDevices.enumerateDevices();
      if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
        stopStreamTracks(initialStream);
        return;
      }

      const { main, ultra, tele, cameras } = classifyCameras(devs, activeDeviceId);

      setDevices(cameras);
      mainCameraRef.current = main;
      ultraCameraRef.current = ultra;
      teleCameraRef.current = tele;

      // Guardar ultraId si se identificó
      if (ultra?.deviceId) {
        safeStorageSet('ultraCameraId', ultra.deviceId);
      }

      // 3. Revisar si el track nativo soporta zoom por hardware
      const caps = activeTrack && typeof activeTrack.getCapabilities === 'function' ? activeTrack.getCapabilities() : {};
      const hasNativeZoom = !!caps.zoom;

      // Decidir si iniciamos en 0.5x (por preferencia de checklist) o 1x
      let currentActiveStream = initialStream;

      if (hasNativeZoom && caps.zoom.min <= 0.6) {
        // La cámara principal soporta zoom ultra-wide nativo
        try {
          await activeTrack.applyConstraints({ advanced: [{ zoom: Math.max(caps.zoom.min, 0.5) }] });
        } catch (e) {
          console.warn("[ERR-CAM-START-01] Error aplicando zoom nativo 0.5:", e);
        }
        setDigitalZoom(1);
        setActiveZoomLabel(0.5);
      } else if (ultra && ultra.deviceId && ultra.deviceId !== activeDeviceId) {
        // Cambiar al lente ultra gran angular físico
        try {
          stopStreamTracks(initialStream);
          await new Promise(r => setTimeout(r, 150)); // Pausa para liberar sensor en iOS/Android
          if (!isOpenRef.current || sessionIdRef.current !== mySessionId) return;

          const ultraStream = await safeGetUserMedia(ultra.deviceId);
          if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
            stopStreamTracks(ultraStream);
            return;
          }
          currentActiveStream = ultraStream;
          activeTrack = ultraStream.getVideoTracks()[0];
          activeDeviceId = activeTrack?.getSettings()?.deviceId || ultra.deviceId;
          setDigitalZoom(1);
          setActiveZoomLabel(0.5);
        } catch (switchErr) {
          console.warn("[ERR-CAM-START-02] No se pudo conmutar a ultra gran angular inicial:", switchErr);
          if (!isOpenRef.current || sessionIdRef.current !== mySessionId) return;
          // Si falló cambiar a ultra, recuperamos la principal a 1x
          currentActiveStream = await safeGetUserMedia(main?.deviceId || null);
          if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
            stopStreamTracks(currentActiveStream);
            return;
          }
          activeTrack = currentActiveStream.getVideoTracks()[0];
          activeDeviceId = activeTrack?.getSettings()?.deviceId || null;
          setActiveZoomLabel(1);
          setDigitalZoom(1);
        }
      } else {
        // Dispositivo sin ultra gran angular físico ni zoom nativo < 1
        setActiveZoomLabel(1);
        setDigitalZoom(1);
      }

      if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
        stopStreamTracks(currentActiveStream);
        return;
      }

      applyActiveStream(currentActiveStream, activeDeviceId);
    } catch (error) {
      if (!isOpenRef.current || sessionIdRef.current !== mySessionId) return;
      console.error("[ERR-CAM-INIT-01] Error iniciando cámara:", error);
      setCameraError({
        code: "[ERR-CAM-INIT-01]",
        message: "No se pudo acceder a la cámara. Por favor asegúrate de haber concedido los permisos de cámara en tu navegador."
      });
    }
  };

  // Cambio dinámico de lente y nivel de zoom
  const setZoomLevel = async (level) => {
    if (isSwitchingLens) return;
    setActiveZoomLabel(level);
    setIsSwitchingLens(true);

    try {
      const activeStream = streamRef.current;
      const activeTrack = activeStream?.getVideoTracks()[0];
      const caps = activeTrack && typeof activeTrack.getCapabilities === 'function' ? activeTrack.getCapabilities() : {};
      const hasNativeZoom = !!caps.zoom;

      // ==========================================
      // CASO 0.5x (Ultra Gran Angular)
      // ==========================================
      if (level === 0.5) {
        // Intento 1: Zoom nativo si la cámara actual lo permite
        if (hasNativeZoom && caps.zoom.min <= 0.6) {
          try {
            await activeTrack.applyConstraints({ advanced: [{ zoom: Math.max(caps.zoom.min, 0.5) }] });
            setDigitalZoom(1);
            setIsSwitchingLens(false);
            return;
          } catch (e) {
            console.warn("[ERR-CAM-ZOOM-05N] Falló zoom nativo 0.5:", e);
          }
        }

        // Intento 2: Conmutar al lente físico ultra gran angular si existe
        const ultraCam = ultraCameraRef.current;
        if (ultraCam && ultraCam.deviceId && ultraCam.deviceId !== currentDeviceIdRef.current) {
          const mySessionId = sessionIdRef.current;
          setIsCameraReady(false);
          stopActiveTracks();
          await new Promise(r => setTimeout(r, 150)); // Pausa de liberación de hardware
          try {
            const newStream = await safeGetUserMedia(ultraCam.deviceId);
            if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
              stopStreamTracks(newStream);
              return;
            }
            const newTrack = newStream.getVideoTracks()[0];
            const newId = newTrack?.getSettings()?.deviceId || ultraCam.deviceId;
            applyActiveStream(newStream, newId);
            setDigitalZoom(1);
            setIsSwitchingLens(false);
            return;
          } catch (switchErr) {
            console.error("[ERR-CAM-ZOOM-05SW] Error conmutando a ultra gran angular:", switchErr);
            showToast("No se pudo activar el lente 0.5x en este dispositivo. [ERR-CAM-ZOOM-05SW]");
          }
        }

        setDigitalZoom(1);
        setIsSwitchingLens(false);
        return;
      }

      // ==========================================
      // CASO 1x (Lente Estándar / Principal)
      // ==========================================
      if (level === 1) {
        const mainCam = mainCameraRef.current;
        let workingStream = activeStream;

        // Si estamos actualmente en el lente ultra (o tele) y tenemos la cámara principal identificada, conmutar a la principal
        if (mainCam && mainCam.deviceId && mainCam.deviceId !== currentDeviceIdRef.current) {
          const mySessionId = sessionIdRef.current;
          setIsCameraReady(false);
          stopActiveTracks();
          await new Promise(r => setTimeout(r, 150));
          try {
            const newStream = await safeGetUserMedia(mainCam.deviceId);
            if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
              stopStreamTracks(newStream);
              return;
            }
            workingStream = newStream;
            const newTrack = newStream.getVideoTracks()[0];
            const newId = newTrack?.getSettings()?.deviceId || mainCam.deviceId;
            applyActiveStream(newStream, newId);
          } catch (switchErr) {
            console.error("[ERR-CAM-ZOOM-1XSW] Error conmutando a cámara principal:", switchErr);
            showToast("Error al volver al lente 1x. [ERR-CAM-ZOOM-1XSW]");
            // Fallback a environment estándar
            const fallbackStream = await safeGetUserMedia(null);
            if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
              stopStreamTracks(fallbackStream);
              return;
            }
            workingStream = fallbackStream;
            applyActiveStream(fallbackStream, fallbackStream.getVideoTracks()[0]?.getSettings()?.deviceId || null);
          }
        }

        // En la cámara principal, restaurar zoom nativo a 1.0 si está disponible
        const currentTrack = workingStream?.getVideoTracks()[0];
        const currentCaps = currentTrack && typeof currentTrack.getCapabilities === 'function' ? currentTrack.getCapabilities() : {};
        if (currentCaps.zoom) {
          try {
            const targetZ = Math.max(currentCaps.zoom.min, Math.min(1.0, currentCaps.zoom.max));
            await currentTrack.applyConstraints({ advanced: [{ zoom: targetZ }] });
          } catch (zErr) {
            console.warn("[ERR-CAM-ZOOM-1XN] Falló aplicar zoom nativo 1.0:", zErr);
          }
        }

        setDigitalZoom(1);
        setIsSwitchingLens(false);
        return;
      }

      // ==========================================
      // CASO 3x (Teleobjetivo Óptico / Zoom 3x)
      // ==========================================
      if (level === 3) {
        // Según configuración de plataforma: Android usa teleobjetivo óptico si existe; iOS mantiene lente 1x con AF continuo
        const teleCam = platformConfig.camera.useOpticalTelephotoIn3x ? teleCameraRef.current : null;
        if (teleCam && teleCam.deviceId) {
          try {
            let teleStream = activeStream;
            if (teleCam.deviceId !== currentDeviceIdRef.current) {
              const mySessionId = sessionIdRef.current;
              setIsCameraReady(false);
              stopActiveTracks();
              await new Promise(r => setTimeout(r, 150));
              teleStream = await safeGetUserMedia(teleCam.deviceId);
              if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
                stopStreamTracks(teleStream);
                return;
              }
              const newTrack = teleStream.getVideoTracks()[0];
              const newId = newTrack?.getSettings()?.deviceId || teleCam.deviceId;
              applyActiveStream(teleStream, newId);
            }

            const teleTrack = teleStream?.getVideoTracks()[0];
            const teleCaps = teleTrack && typeof teleTrack.getCapabilities === 'function' ? teleTrack.getCapabilities() : {};
            const teleLabel = (teleCam.label || '').toLowerCase();
            const isExplicit2xOnly = teleLabel.includes('2x') && !teleLabel.includes('3x');

            if (isExplicit2xOnly) {
              // Si el sensor dedicado es 2x, ajustar a 3x con zoom nativo (1.5x) o digital
              if (teleCaps.zoom && teleCaps.zoom.max >= 1.5) {
                await teleTrack.applyConstraints({ advanced: [{ zoom: 1.5 }] });
                setDigitalZoom(1);
              } else {
                setDigitalZoom(1.5);
              }
            } else {
              if (teleCaps.zoom) {
                const targetZ = Math.max(teleCaps.zoom.min, Math.min(1.0, teleCaps.zoom.max));
                await teleTrack.applyConstraints({ advanced: [{ zoom: targetZ }] });
              }
              setDigitalZoom(1);
            }

            setIsSwitchingLens(false);
            return;
          } catch (teleErr) {
            console.warn("[ERR-CAM-ZOOM-3XSW] Falló cambio a teleobjetivo físico, intentando zoom óptico nativo 3x:", teleErr);
          }
        }

        // Intento 2: Asegurar cámara principal 1x (evitar zoom digital sobre el lente 0.5x) y aplicar zoom óptico/nativo 3.0 o digital UHD
        const mainCam = mainCameraRef.current;
        let workingStream = streamRef.current;
        if (mainCam && mainCam.deviceId && mainCam.deviceId !== currentDeviceIdRef.current) {
          const mySessionId = sessionIdRef.current;
          setIsCameraReady(false);
          stopActiveTracks();
          await new Promise(r => setTimeout(r, 150));
          try {
            const newStream = await safeGetUserMedia(mainCam.deviceId);
            if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
              stopStreamTracks(newStream);
              return;
            }
            workingStream = newStream;
            const newTrack = newStream.getVideoTracks()[0];
            const newId = newTrack?.getSettings()?.deviceId || mainCam.deviceId;
            applyActiveStream(newStream, newId);
          } catch (e) {
            console.warn("[ERR-CAM-ZOOM-3X-MAIN] Error cambiando a cámara principal para zoom 3x:", e);
            try {
              const fallbackStream = await safeGetUserMedia(null);
              if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
                stopStreamTracks(fallbackStream);
                return;
              }
              workingStream = fallbackStream;
              applyActiveStream(fallbackStream, fallbackStream.getVideoTracks()[0]?.getSettings()?.deviceId || null);
            } catch (fbErr) {
              console.warn("[ERR-CAM-ZOOM-3X-FB] Fallback environment falló:", fbErr);
            }
          }
        } else if (platformConfig.camera.allowFallbackToEnvWhenNoMainIn3x && !mainCam?.deviceId && currentDeviceIdRef.current === ultraCameraRef.current?.deviceId) {
          const mySessionId = sessionIdRef.current;
          setIsCameraReady(false);
          stopActiveTracks();
          await new Promise(r => setTimeout(r, 150));
          try {
            const fallbackStream = await safeGetUserMedia(null);
            if (!isOpenRef.current || sessionIdRef.current !== mySessionId) {
              stopStreamTracks(fallbackStream);
              return;
            }
            workingStream = fallbackStream;
            applyActiveStream(fallbackStream, fallbackStream.getVideoTracks()[0]?.getSettings()?.deviceId || null);
          } catch (fbErr) {
            console.warn("[ERR-CAM-ZOOM-3X-IOSFB] Fallback environment en iOS falló:", fbErr);
          }
        }

        const currentTrack = workingStream?.getVideoTracks()[0];
        const currentCaps = currentTrack && typeof currentTrack.getCapabilities === 'function' ? currentTrack.getCapabilities() : {};
        if (currentCaps.zoom && currentCaps.zoom.max >= 3.0) {
          try {
            await currentTrack.applyConstraints({ advanced: [{ zoom: 3.0 }] });
            setDigitalZoom(1);
            setIsSwitchingLens(false);
            return;
          } catch (e) {
            console.warn("[ERR-CAM-ZOOM-3XN] Falló zoom nativo 3.0:", e);
          }
        } else if (currentCaps.zoom && currentCaps.zoom.max > 1.0) {
          try {
            const maxNative = currentCaps.zoom.max;
            await currentTrack.applyConstraints({ advanced: [{ zoom: maxNative }] });
            setDigitalZoom(3.0 / maxNative);
            setIsSwitchingLens(false);
            return;
          } catch (e) {
            console.warn("[ERR-CAM-ZOOM-3XHYB] Falló zoom híbrido hasta 3.0:", e);
          }
        }

        // Intento 3: Fallback a Zoom Digital 3x de alta resolución sobre el sensor principal 1x enfocado
        setDigitalZoom(3);
        setIsSwitchingLens(false);
        return;
      }
    } catch (unexpectedError) {
      console.error("[ERR-CAM-ZOOM-UNEXPECTED] Error general al cambiar zoom:", unexpectedError);
      showToast("No se pudo cambiar el lente seleccionado. [ERR-CAM-ZOOM-UNEXPECTED]");
    } finally {
      setIsSwitchingLens(false);
    }
  };

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setCameraError(null);
      setPreviewImage(null);
      setHasDrawing(false);
      setIsDrawing(false);
      setIsManualOverride(false);
      setIsCapturing(false);
      isCapturingRef.current = false;
      setIsCameraReady(false);
      startCamera();
    } else {
      sessionIdRef.current += 1;
      stopActiveTracks();
      setStream(null);
      setDevices([]);
      currentDeviceIdRef.current = null;
      setCurrentDeviceId(null);
      setLandscapeAngle(0);
      setIsManualOverride(false);
      setActiveZoomLabel(0.5);
      setDigitalZoom(1);
      setIsCapturing(false);
      isCapturingRef.current = false;
      setIsCameraReady(false);
      setPreviewImage(null);
      setHasDrawing(false);
      setIsDrawing(false);
      setCameraError(null);
      setToastMessage(null);
    }
    return () => {
      sessionIdRef.current += 1;
      stopActiveTracks();
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
    // eslint-disable-next-line
  }, [isOpen]);

  const toggleOrientation = () => {
    setIsManualOverride(true);
    setLandscapeAngle(prev => prev === 0 ? -90 : 0);
  };

  const syncVideoReadiness = () => {
    const video = videoRef.current;
    if (!video) return false;
    const ready = video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2;
    if (ready) {
      setIsCameraReady(true);
    }
    return ready;
  };

  // Conectar el video al reproductor web
  useEffect(() => {
    if (isOpen && stream && videoRef.current) {
      const video = videoRef.current;
      video.srcObject = stream;
      video.play()
        .then(() => {
          syncVideoReadiness();
        })
        .catch(e => {
          console.warn("[ERR-CAM-PLAY] Autoplay bloqueado:", e);
        });
    }
  }, [isOpen, stream]);

  // Detección de giroscopio con histéresis
  useEffect(() => {
    const handleOrientation = (event) => {
      if (isManualOverride) return;

      const gamma = event.gamma;
      const beta = event.beta;

      if (gamma === null || beta === null) return;

      // Si el teléfono está plano sobre la mesa, ignorar cambios bruscos
      if (Math.abs(beta) < 25 && Math.abs(gamma) < 25) return;

      // Histéresis: ángulos más amplios para activar, más cerrados para desactivar
      if (gamma > 50) setLandscapeAngle(-90);
      else if (gamma < -50) setLandscapeAngle(90);
      else if (Math.abs(gamma) < 35) setLandscapeAngle(0);
    };

    if (isOpen) window.addEventListener('deviceorientation', handleOrientation);
    else setLandscapeAngle(0);

    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [isOpen, isManualOverride]);

  const ensureVideoFrameReady = async (video) => {
    if (!video) return false;
    if (video.paused) {
      try {
        await video.play();
      } catch (e) {
        console.warn("[ERR-CAM-PLAY-TAP] No se pudo reanudar el video al capturar:", e);
      }
    }
    if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
      return true;
    }
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (!isOpenRef.current) return false;
      await new Promise(r => setTimeout(r, 80));
      if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
        setIsCameraReady(true);
        return true;
      }
    }
    return video.videoWidth > 0 && video.videoHeight > 0;
  };

  const takeInAppPhoto = async () => {
    if (isCapturingRef.current || isSwitchingLens) return;
    const video = videoRef.current;
    if (!video) return;

    const activeTrack = streamRef.current?.getVideoTracks?.()[0];
    if (streamRef.current && (!activeTrack || activeTrack.readyState === 'ended')) {
      showToast("Reconectando cámara... Intenta de nuevo en un instante. [ERR-CAM-TRACK-01]");
      startCamera();
      return;
    }

    isCapturingRef.current = true;
    setIsCapturing(true);

    try {
      const ready = await ensureVideoFrameReady(video);
      if (!isOpenRef.current) return;

      if (!ready) {
        showToast("La cámara se está inicializando. Intenta en un segundo. [ERR-CAM-BUSY]");
        return;
      }

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        showToast("No se pudo inicializar el lienzo de captura. [ERR-CAM-CTX-01]");
        return;
      }

      if (platformConfig.camera.highQualityCanvasSmoothing) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }

      const needsRotation = (landscapeAngle !== 0) && (video.videoHeight > video.videoWidth);
      const applyRotationNow = needsRotation && !enableAnnotation;

      const currentZoom = digitalZoom || 1;
      const sx = (video.videoWidth - (video.videoWidth / currentZoom)) / 2;
      const sy = (video.videoHeight - (video.videoHeight / currentZoom)) / 2;
      const sWidth = video.videoWidth / currentZoom;
      const sHeight = video.videoHeight / currentZoom;

      // LIMITAR LA RESOLUCIÓN PARA EVITAR QUE toDataURL/toBlob CONGELE LA PANTALLA
      const MAX_DIMENSION = 1920;
      let scale = 1;
      if (sWidth > MAX_DIMENSION || sHeight > MAX_DIMENSION) {
        scale = MAX_DIMENSION / Math.max(sWidth, sHeight);
      }

      const drawWidth = Math.max(1, Math.round(sWidth * scale));
      const drawHeight = Math.max(1, Math.round(sHeight * scale));

      try {
        if (applyRotationNow) {
          canvas.width = drawHeight;
          canvas.height = drawWidth;
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate(-landscapeAngle * Math.PI / 180);
          ctx.drawImage(video, sx, sy, sWidth, sHeight, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        } else {
          // Dibujamos sin rotar para que el usuario pueda hacer anotaciones de forma natural
          canvas.width = drawWidth;
          canvas.height = drawHeight;
          ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, drawWidth, drawHeight);
        }
      } catch (drawErr) {
        console.error("[ERR-CAM-DRAW-01] Error dibujando frame de video:", drawErr);
        showToast("No se pudo capturar el cuadro de la cámara. Intenta nuevamente. [ERR-CAM-DRAW-01]");
        return;
      }

      if (enableAnnotation) {
        setPreviewImage(canvas.toDataURL('image/jpeg', 0.88));
        stopActiveTracks();
        return;
      }

      const capturedFile = await canvasToJpegFile(canvas, "photo_capture.jpg", 0.9);
      if (!isOpenRef.current) return;
      onCapture(capturedFile);
      onClose();
    } catch (err) {
      console.error("[ERR-CAM-BLOB-01] Error al procesar fotografía:", err);
      showToast("Error al procesar la fotografía. [ERR-CAM-BLOB-01]");
    } finally {
      isCapturingRef.current = false;
      setIsCapturing(false);
    }
  };

  // --- ANNOTATION LOGIC ---
  useEffect(() => {
    if (previewImage && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0, img.width, img.height);
        setHasDrawing(false);
      };
      img.src = previewImage;
    }
  }, [previewImage]);

  const handlePointerDown = (e) => {
    if (!canvasRef.current) return;
    setIsDrawing(true);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();

    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e) => {
    if (!isDrawing || !canvasRef.current) return;
    if (e.touches && e.touches.length > 0) e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();

    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    ctx.lineTo(x, y);
    ctx.globalCompositeOperation = 'source-over';

    // Borde negro (Sombra fuerte) para contraste en fondos claros
    ctx.shadowColor = 'black';
    ctx.shadowBlur = 8;

    // Color principal fluorescente para contraste en fondos oscuros
    ctx.strokeStyle = '#eab308'; // Amarillo brillante
    ctx.lineWidth = Math.max(5, canvas.width / 100);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    setHasDrawing(true);
  };

  const handlePointerUp = () => {
    if (isDrawing) {
      setIsDrawing(false);
      if (canvasRef.current) canvasRef.current.getContext('2d').closePath();
    }
  };

  const clearAnnotation = () => {
    if (previewImage && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, img.width, img.height);
        setHasDrawing(false);
      };
      img.src = previewImage;
    }
  };

  const confirmAnnotation = async () => {
    if (!canvasRef.current || isCapturingRef.current) return;
    isCapturingRef.current = true;
    setIsCapturing(true);

    try {
      const canvas = canvasRef.current;
      const needsRotation = (landscapeAngle !== 0) && (canvas.height > canvas.width);
      let targetCanvas = canvas;

      if (needsRotation) {
        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = canvas.height;
        finalCanvas.height = canvas.width;
        const ctx = finalCanvas.getContext('2d');
        if (!ctx) {
          showToast("Error al rotar la anotación. [ERR-CAM-CTX-02]");
          return;
        }
        ctx.translate(finalCanvas.width / 2, finalCanvas.height / 2);
        ctx.rotate(-landscapeAngle * Math.PI / 180);
        ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        targetCanvas = finalCanvas;
      }

      const file = await canvasToJpegFile(targetCanvas, "photo_capture_annotated.jpg", 0.9);
      if (!isOpenRef.current) return;
      onCapture(file);
      setPreviewImage(null);
      onClose();
    } catch (err) {
      console.error("[ERR-CAM-BLOB-02] Error al confirmar foto anotada:", err);
      showToast("Error al guardar la fotografía marcada. [ERR-CAM-BLOB-02]");
    } finally {
      isCapturingRef.current = false;
      setIsCapturing(false);
    }
  };

  const retryPhoto = () => {
    setPreviewImage(null);
    setHasDrawing(false);
    startCamera();
  };
  // -------------------------

  if (!isOpen) return null;

  const modalContent = cameraError ? (
    <div className="fixed inset-0 w-full h-full bg-slate-950 z-[99999] flex flex-col justify-center items-center p-6 text-white text-center">
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-lg max-w-sm w-full flex flex-col items-center gap-4 shadow-lg">
        <div className="w-12 h-12 rounded-md bg-red-950/60 border border-red-800 flex items-center justify-center text-red-400">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold text-base text-white">Error de Cámara</h3>
          <span className="text-[11px] font-mono font-semibold text-red-400 bg-red-950/60 px-2 py-0.5 rounded border border-red-800">
            {cameraError.code}
          </span>
        </div>
        <p className="text-slate-300 text-xs leading-relaxed">{cameraError.message}</p>
        <div className="flex flex-col w-full gap-2 pt-2">
          <button
            type="button"
            onClick={() => startCamera()}
            className="w-full bg-blue-700 hover:bg-blue-600 active:bg-blue-800 text-white font-semibold py-2.5 rounded-md flex items-center justify-center gap-2 text-sm transition-colors cursor-pointer touch-manipulation"
          >
            <RefreshCw className="w-4 h-4" /> Reintentar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold py-2.5 rounded-md text-sm border border-slate-700 transition-colors cursor-pointer touch-manipulation"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  ) : previewImage ? (
    <div className="fixed inset-0 w-full h-full bg-slate-950 z-[99999] flex flex-col">
      <div className="bg-slate-900 text-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between items-center z-10 border-b border-slate-800 shrink-0">
        <h3 className="font-semibold text-xs uppercase tracking-wider flex items-center gap-2 truncate max-w-[50%]">
          <Edit3 className="w-4 h-4 text-red-400 shrink-0" /> Marcar Daños
        </h3>
        <button type="button" onClick={onClose} aria-label="Cerrar cámara" className="bg-slate-800 p-2 rounded-md text-slate-200 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 relative bg-slate-950 flex items-center justify-center overflow-hidden touch-none">
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-900 px-3 py-1.5 rounded-md text-slate-200 text-xs font-medium pointer-events-none z-20 border border-slate-700">
          Dibuja con tu dedo para marcar zonas
        </div>

        <canvas
          ref={canvasRef}
          className="max-w-full max-h-full object-contain cursor-crosshair"
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onMouseLeave={handlePointerUp}
          onTouchStart={handlePointerDown}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerUp}
          onTouchCancel={handlePointerUp}
        />
      </div>

      <div className="bg-slate-900 pt-4 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] flex flex-col gap-3 z-10 border-t border-slate-800 shrink-0">
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={retryPhoto}
            disabled={isCapturing}
            className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-100 py-2.5 rounded-md font-semibold text-xs flex justify-center items-center gap-2 border border-slate-700 transition-colors cursor-pointer touch-manipulation"
          >
            <RefreshCw className="w-4 h-4" /> Reintentar
          </button>
          {hasDrawing && (
            <button
              type="button"
              onClick={clearAnnotation}
              disabled={isCapturing}
              className="flex-1 bg-red-950/60 hover:bg-red-900/60 text-red-300 py-2.5 rounded-md font-semibold text-xs flex justify-center items-center gap-2 border border-red-800 transition-colors cursor-pointer touch-manipulation"
            >
              <X className="w-4 h-4" /> Borrar Trazo
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={confirmAnnotation}
          disabled={isCapturing}
          className="w-full min-h-[48px] bg-blue-700 hover:bg-blue-600 active:scale-[0.98] active:bg-blue-800 text-white py-3 rounded-md font-semibold text-sm flex justify-center items-center gap-2 transition-all cursor-pointer touch-manipulation select-none"
        >
          {isCapturing ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Guardando...</>
          ) : (
            <><CheckCircle className="w-5 h-5" /> Confirmar y Guardar</>
          )}
        </button>
      </div>
    </div>
  ) : (
    <div className="fixed inset-0 w-full h-full bg-slate-950 z-[99999] flex flex-col">
      <div className="bg-slate-900 text-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between items-center z-10 border-b border-slate-800 shrink-0">
        <h3 className="font-semibold text-xs uppercase tracking-wider flex items-center gap-2 truncate max-w-[55%]">
          <Camera className="w-4 h-4 text-blue-400 shrink-0" /> {title}
        </h3>
        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleOrientation} aria-label="Rotar orientación de captura" className="bg-slate-800 p-2 rounded-md text-slate-200 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button type="button" onClick={onClose} aria-label="Cerrar cámara" className="bg-slate-800 p-2 rounded-md text-slate-200 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative bg-black flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          onLoadedMetadata={syncVideoReadiness}
          onCanPlay={syncVideoReadiness}
          onPlaying={syncVideoReadiness}
          onEmptied={() => setIsCameraReady(false)}
          className="w-full h-full object-cover transition-transform duration-150"
          style={platformConfig.camera.getVideoTransformStyle(digitalZoom)}
        />

        {isCapturing && (
          <div className="absolute inset-0 bg-white/25 pointer-events-none z-30" />
        )}

        {/* Notificación Toast Nativa */}
        {toastMessage && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 bg-slate-900 text-amber-300 text-xs px-3.5 py-2 rounded-md shadow-md z-50 border border-amber-700 font-medium max-w-[90%] text-center flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        <div className="absolute top-5 left-1/2 -translate-x-1/2 bg-slate-900/95 px-4 py-2 rounded-md text-white text-center font-medium text-xs shadow-md border border-slate-700 z-40 w-[85%] max-w-xs flex items-center justify-center gap-2 pointer-events-none">
          <Camera className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span>Fotografiar:</span> <span className="text-blue-400 font-semibold truncate">{title}</span>
        </div>

        {landscapeAngle !== 0 && (
          <div
            className="absolute top-1/2 left-1/2 bg-emerald-700 text-white px-4 py-2 rounded-md font-semibold text-xs uppercase tracking-wider flex items-center gap-2 z-50 border border-emerald-500 shadow-md transition-transform duration-150 pointer-events-none"
            style={{
              transform: `translate(-50%, -50%) rotate(${landscapeAngle}deg)`,
              transformOrigin: 'center center'
            }}
          >
            <CheckCircle className="w-4 h-4" /> Apaisado Activo
          </div>
        )}

        {/* Controles de Lente / Zoom Inteligente */}
        <div className="absolute bottom-5 left-1/2 transform -translate-x-1/2 flex gap-1 bg-slate-900/95 p-1 rounded-md border border-slate-700 z-20 shadow-md">
          <button
            type="button"
            onClick={() => setZoomLevel(0.5)}
            disabled={isSwitchingLens || isCapturing}
            className={`w-10 h-9 rounded font-mono text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${activeZoomLabel === 0.5 ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'}`}
          >
            0.5x
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel(1)}
            disabled={isSwitchingLens || isCapturing}
            className={`w-10 h-9 rounded font-mono text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${activeZoomLabel === 1 ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'}`}
          >
            1x
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel(3)}
            disabled={isSwitchingLens || isCapturing}
            className={`w-10 h-9 rounded font-mono text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${activeZoomLabel === 3 ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'}`}
          >
            3x
          </button>
        </div>
      </div>

      <div className="bg-slate-900 pt-4 px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] flex flex-col gap-3 z-10 border-t border-slate-800 shrink-0">
        <button
          type="button"
          onClick={takeInAppPhoto}
          disabled={isCapturing || isSwitchingLens}
          className="w-full min-h-[52px] bg-blue-700 hover:bg-blue-600 active:scale-[0.98] active:bg-blue-800 text-white py-3.5 rounded-md font-semibold text-sm flex justify-center items-center gap-2.5 transition-all cursor-pointer touch-manipulation select-none"
        >
          {isCapturing ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Capturando...</>
          ) : isSwitchingLens ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Cambiando lente...</>
          ) : !isCameraReady ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Iniciando cámara...</>
          ) : (
            <><Camera className="w-5 h-5" /> TOMAR FOTO AHORA</>
          )}
        </button>
        <label className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 py-3 rounded-md font-medium text-xs flex justify-center items-center gap-2 cursor-pointer transition-colors border border-slate-700 touch-manipulation select-none">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) {
                if (enableAnnotation) {
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    setPreviewImage(ev.target.result);
                    stopActiveTracks();
                  };
                  reader.readAsDataURL(f);
                } else {
                  onCapture(f);
                  onClose();
                }
              }
            }}
          />
          Elegir imagen desde la galería
        </label>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
