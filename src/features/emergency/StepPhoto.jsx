import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CameraOff, Clock, Lock, Phone, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';
import { IconTile } from '../../components/studio.jsx';
import { BottomBar, Spinner } from '../../components/ui.jsx';
import StepLayout from './StepLayout.jsx';

const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.7;

const STAMP_FORMAT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

/** "26 Nov 2026, 9:03:12 PM IST": the moment the photo was taken, in India time. */
function captureStamp(date = new Date()) {
  return `${STAMP_FORMAT.format(date).replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())} IST`;
}

/**
 * Downscale so the longest side is at most 1280px, burn the capture time into the
 * bottom-left corner, and export as JPEG (quality 0.7).
 */
function toStampedJpegDataUrl(source, width, height) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  const label = `AVINYA · ${captureStamp()}`;
  const fontSize = Math.max(14, Math.round(Math.min(canvas.width, canvas.height) * 0.035));
  const pad = Math.round(fontSize * 0.55);
  const margin = Math.round(fontSize * 0.7);
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = 'middle';
  const boxW = Math.ceil(ctx.measureText(label).width) + pad * 2;
  const boxH = fontSize + pad * 2;
  const x = margin;
  const y = canvas.height - margin - boxH;
  ctx.fillStyle = 'rgba(16, 22, 52, 0.72)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, boxW, boxH, Math.round(boxH / 3));
  else ctx.rect(x, y, boxW, boxH);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, x + pad, y + boxH / 2 + 1);

  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

const PROBLEMS = {
  denied: {
    icon: ShieldAlert,
    title: 'Camera access is blocked',
    body: (
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-left">
        <li>Tap the lock or settings icon next to the web address.</li>
        <li>
          Set <strong>Camera</strong> to <strong>Allow</strong>.
        </li>
        <li>Come back and tap Try again.</li>
      </ol>
    ),
  },
  insecure: {
    icon: Lock,
    title: 'Camera needs a secure connection',
    body: <p>Open AVINYA through its https:// link to use the live camera.</p>,
  },
  unsupported: {
    icon: CameraOff,
    title: "This browser can't open the camera",
    body: <p>Open AVINYA in Chrome or Safari to take a live photo of the scene.</p>,
  },
  notfound: {
    icon: CameraOff,
    title: 'No camera was found',
    body: <p>Check that your camera works, or use another phone if you can.</p>,
  },
  busy: {
    icon: CameraOff,
    title: 'Your camera is busy',
    body: <p>Another app may be using it. Close that app, then tap Try again.</p>,
  },
  error: {
    icon: CameraOff,
    title: "The camera didn't start",
    body: <p>Tap Try again. If it keeps failing, close other apps that use the camera.</p>,
  },
};

/**
 * Live capture only. There is deliberately no gallery/file upload: a bystander can't
 * attach an old or unrelated picture, and every photo carries the time it was taken.
 */
export default function StepPhoto({ headingRef, photo, onPhotoChange, onContinue }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const tokenRef = useRef(0);
  const [camera, setCamera] = useState(photo ? 'captured' : 'idle');
  const [videoReady, setVideoReady] = useState(false);

  const stopCamera = useCallback(() => {
    tokenRef.current += 1; // invalidates any pending getUserMedia
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setVideoReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    if (!window.isSecureContext) {
      setCamera('insecure');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('unsupported');
      return;
    }
    const token = tokenRef.current;
    setCamera('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (token !== tokenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.play().catch(() => {});
      }
      setCamera('ready');
    } catch (error) {
      if (token !== tokenRef.current) return;
      const name = error?.name;
      if (['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(name)) setCamera('denied');
      else if (['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'].includes(name)) setCamera('notfound');
      else if (['NotReadableError', 'TrackStartError', 'AbortError'].includes(name)) setCamera('busy');
      else setCamera('error');
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!photo) startCamera();
    return () => stopCamera();
    // Start once on entry; retake/retry restart explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const dataUrl = toStampedJpegDataUrl(video, video.videoWidth, video.videoHeight);
    stopCamera(); // stop camera tracks right after capture
    onPhotoChange(dataUrl);
    setCamera('captured');
  }

  function retake() {
    onPhotoChange(null);
    startCamera();
  }

  const problem = PROBLEMS[camera];
  const ProblemIcon = problem?.icon;
  const captured = camera === 'captured' && photo;

  return (
    <StepLayout
      step={3}
      stepLabel="Photo of the scene"
      title={['Photo of', 'the scene']}
      subtitle="Only if it's safe. Show the person and their surroundings."
      headingRef={headingRef}
      titleId="step-photo-title"
      aside={
        <p className="flex max-w-xs items-start gap-3 text-sm text-ink-2">
          <IconTile icon={Lock} tone="mint" size="sm" />
          Live photo only, stamped with the time it was taken. Shared only with verified responders for this alert.
        </p>
      }
    >
    <section aria-labelledby="step-photo-title" className="card rounded-[2.25rem] p-2.5">
      <div className="relative aspect-[3/4] max-h-[64dvh] w-full overflow-hidden rounded-[1.8rem] bg-navy-900 sm:aspect-[4/3]">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          hidden={camera !== 'ready'}
          onLoadedMetadata={() => setVideoReady(true)}
          className="h-full w-full object-cover"
          aria-label="Live camera view"
        />

        {captured && <img src={photo} alt="Your photo of the scene" className="h-full w-full object-cover" />}

        {(camera === 'ready' || captured) && (
          <div className="absolute inset-x-3 top-3 flex flex-wrap justify-between gap-2">
            <span className="chip bg-black/45 text-white backdrop-blur-md">
              <Lock size={13} aria-hidden="true" />
              Only verified responders see this
            </span>
            <span className="chip bg-black/45 text-white backdrop-blur-md">
              <Clock size={13} aria-hidden="true" />
              {captured ? 'Time-stamped' : 'Live'}
            </span>
          </div>
        )}

        {(camera === 'requesting' || camera === 'idle') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white" role="status">
            <Spinner size={34} />
            <p className="text-lg font-semibold">Opening the camera…</p>
            <p className="text-sm text-navy-200">If your phone asks, tap Allow.</p>
          </div>
        )}

        {camera === 'ready' && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-linear-to-t from-navy-900/80 to-transparent pb-6 pt-16">
            <button
              type="button"
              onClick={capture}
              disabled={!videoReady}
              className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white/90 transition-transform active:scale-90 disabled:opacity-40"
              aria-label="Take photo"
            >
              <span className="h-[3.75rem] w-[3.75rem] rounded-full bg-white" aria-hidden="true" />
            </button>
          </div>
        )}

        {problem && (
          <div className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto bg-surface p-6 text-center">
            <div role="alert" className="flex flex-col items-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-[1.3rem] bg-sand-100 text-warn-700">
                <ProblemIcon size={28} aria-hidden="true" />
              </span>
              <p className="mt-4 text-xl font-semibold">{problem.title}</p>
              <div className="mt-2 text-sm text-ink-2">{problem.body}</div>
            </div>
            <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
              <button type="button" className="btn btn-dark" onClick={startCamera}>
                <RefreshCw size={18} aria-hidden="true" />
                Try again
              </button>
              <a href="tel:108" className="btn btn-urgent-soft">
                <Phone size={18} aria-hidden="true" />
                Call 108 meanwhile
              </a>
            </div>
          </div>
        )}
      </div>

    </section>

      <p className="mt-4 flex items-start gap-2 px-2 text-sm text-ink-3 lg:hidden">
        <Lock size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-mint-700" />
        Live photo only, stamped with the time it was taken. Shared only with verified responders for this alert.
      </p>

      {captured && (
        <BottomBar className="flex gap-2.5">
          <button type="button" className="btn btn-soft btn-lg" onClick={retake}>
            <RotateCcw size={20} aria-hidden="true" />
            Retake
          </button>
          <button type="button" className="btn btn-dark btn-lg flex-1" onClick={onContinue}>
            Use this photo
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </BottomBar>
      )}
    </StepLayout>
  );
}
