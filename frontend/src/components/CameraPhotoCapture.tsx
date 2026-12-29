import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, RotateCcw, Trash2, MapPin, AlertCircle, X } from 'lucide-react';

export interface CapturedPhotoPayload {
  file: File;
  previewUrl: string;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  capturedAt: string;
}

interface CameraPhotoCaptureProps {
  value: CapturedPhotoPayload | null;
  onChange: (photo: CapturedPhotoPayload | null) => void;
  label?: string;
}

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export const CameraPhotoCapture: React.FC<CameraPhotoCaptureProps> = ({
  value,
  onChange,
  label = 'Site Photo Evidence (Camera or File Upload)',
}) => {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lat: number; lon: number; acc: number } | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string>('GPS optional — capture location if on site.');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTracks();
    };
  }, []);

  const openCamera = async (deviceIdOverride?: string) => {
    setCameraError(null);
    stopTracks();

    if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      setCameraError('Camera access requires HTTPS or localhost secure context. Use file upload below.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser. Please upload a photo file instead.');
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: deviceIdOverride
          ? { deviceId: { exact: deviceIdOverride } }
          : { facingMode: 'environment' },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      setCameraOpen(true);

      const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
      setDevices(videoDevices);
      if (!deviceIdOverride && videoDevices.length > 0) {
        setSelectedDeviceId(videoDevices[0].deviceId);
      }

      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch (err: any) {
      stopTracks();
      setCameraOpen(false);
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('Camera permission denied. Allow camera access in browser settings or use file upload.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError('No camera hardware detected. Use file upload as fallback.');
      } else {
        setCameraError('Unable to start camera stream. Please upload a photo file instead.');
      }
    }
  };

  const closeCamera = () => {
    stopTracks();
    setCameraOpen(false);
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera preview is not ready yet.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError('Failed to capture image frame.');
          return;
        }
        const file = new File([blob], `nirikshan-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const previewUrl = URL.createObjectURL(blob);
        onChange({
          file,
          previewUrl,
          latitude: gps?.lat ?? null,
          longitude: gps?.lon ?? null,
          gpsAccuracyMeters: gps?.acc ?? null,
          capturedAt: new Date().toISOString(),
        });
        closeCamera();
      },
      'image/jpeg',
      0.9
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCameraError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      setCameraError('Unsupported file type. Please choose a JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setCameraError('Image exceeds 5 MB limit. Please choose a smaller image.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    onChange({
      file,
      previewUrl,
      latitude: gps?.lat ?? null,
      longitude: gps?.lon ?? null,
      gpsAccuracyMeters: gps?.acc ?? null,
      capturedAt: new Date().toISOString(),
    });
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsNotice('GPS unavailable in this browser; photo will be submitted without coordinates.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy),
        };
        setGps(next);
        setGpsNotice(`GPS captured: ${next.lat.toFixed(5)}, ${next.lon.toFixed(5)} (±${next.acc}m)`);
        if (value) {
          onChange({
            ...value,
            latitude: next.lat,
            longitude: next.lon,
            gpsAccuracyMeters: next.acc,
          });
        }
      },
      () => {
        setGpsNotice('GPS permission denied or unavailable; photo can still be uploaded without GPS.');
      }
    );
  };

  return (
    <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-2xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-[#0B1729] flex items-center gap-2">
          <Camera className="h-4 w-4 text-[#0F8B83]" />
          <span>{label}</span>
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCaptureGps}
            className="px-3 py-1.5 rounded-xl border border-[#D8E2EC] bg-white hover:border-[#0F8B83] text-[#0F8B83] font-semibold flex items-center gap-1.5 transition-colors"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Attach GPS (Optional)</span>
          </button>
          {!cameraOpen && (
            <button
              type="button"
              onClick={() => openCamera()}
              className="px-3 py-1.5 rounded-xl bg-[#0B1729] hover:bg-[#0F8B83] text-white font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Camera className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Open Camera</span>
            </button>
          )}
          <label className="px-3 py-1.5 rounded-xl border border-[#D8E2EC] bg-white hover:border-[#0F8B83] text-[#0B1729] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
            <Upload className="h-3.5 w-3.5 text-[#0F8B83]" />
            <span>Upload Photo</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>
      </div>

      <div className="text-[11px] text-[#486581]">{gpsNotice}</div>

      {cameraError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded p-2 text-[11px] flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      {cameraOpen && (
        <div className="bg-black rounded-lg p-2 space-y-2">
          {devices.length > 1 && (
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                openCamera(e.target.value);
              }}
              className="w-full bg-white text-[#1E293B] rounded px-2 py-1 text-[11px]"
            >
              {devices.map((d, idx) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          <video ref={videoRef} autoPlay playsInline muted className="w-full max-h-64 rounded object-contain mx-auto" />
          <div className="flex justify-center gap-2 pb-1">
            <button
              type="button"
              onClick={handleCapture}
              className="px-4 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white rounded font-bold text-xs"
            >
              Capture Photo
            </button>
            <button
              type="button"
              onClick={closeCamera}
              className="px-3 py-1.5 bg-white text-[#1E293B] rounded font-semibold text-xs flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close Camera</span>
            </button>
          </div>
        </div>
      )}

      {value && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <img src={value.previewUrl} alt="Captured site evidence" className="h-24 w-32 object-cover rounded-lg border border-[#D8E2EC]" />
          <div className="flex-1 text-[11px] space-y-1">
            <div className="font-bold text-[#0B1729]">{value.file.name}</div>
            <div className="text-[#486581]">
              Size: {(value.file.size / 1024).toFixed(1)} KB •{' '}
              {value.latitude != null && value.longitude != null
                ? `GPS: ${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`
                : 'GPS metadata unavailable'}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => openCamera()}
                className="px-2.5 py-1 rounded-lg border border-[#D8E2EC] text-[#0F8B83] font-semibold flex items-center gap-1 hover:border-[#0F8B83]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(value.previewUrl);
                  onChange(null);
                }}
                className="px-2.5 py-1 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] font-semibold flex items-center gap-1"
              >
                <Trash2 className="h-3 w-3" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
