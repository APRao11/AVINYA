import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, LocateFixed, MapPin, RefreshCw, Send } from 'lucide-react';
import MapView from '../../components/MapView.jsx';
import { BottomBar, Notice, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatCoord, geoErrorKind, locateBystander } from '../../lib/geo.js';

const MAX_NOTE = 240;

const LOCATION_MESSAGES = {
  denied: {
    title: 'Location is blocked',
    body: 'Tap the lock or settings icon next to the web address, set Location to Allow, then tap Try again.',
  },
  unavailable: {
    title: "We couldn't find your location",
    body: 'Turn on location (GPS) in your phone settings and move to an open area, then try again.',
  },
  timeout: {
    title: 'Finding your location took too long',
    body: 'Move near a window or outdoors, then try again.',
  },
  insecure: {
    title: 'Location needs a secure connection',
    body: 'Open AVINYA through its https:// link to share your location. Tell the 108 operator where you are.',
  },
  unsupported: {
    title: "This browser can't share your location",
    body: 'Try another browser if you can. Tell the 108 operator exactly where you are.',
  },
};

function formatAccuracy(meters) {
  if (!Number.isFinite(meters)) return null;
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(1, Math.round(meters))} m`;
}

export default function StepReview({ headingRef, emergencyType, photo, note, onNoteChange, onEdit, onSent }) {
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(true);
  const [locationError, setLocationError] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null);
  const requestRef = useRef(0);
  const noteId = useId();
  const counterId = useId();
  const isOther = emergencyType === 'Other';
  const TypeIcon = emergencyTypeIcon(emergencyType);

  const detectLocation = useCallback(async () => {
    const request = ++requestRef.current;
    setLocating(true);
    setLocationError(null);
    try {
      const position = await locateBystander();
      if (request !== requestRef.current) return;
      setLocation(position);
    } catch (error) {
      if (request !== requestRef.current) return;
      setLocationError(geoErrorKind(error));
    } finally {
      if (request === requestRef.current) setLocating(false);
    }
  }, []);

  useEffect(() => {
    detectLocation();
    return () => {
      requestRef.current += 1;
    };
  }, [detectLocation]);

  async function send() {
    if (!location || !photo || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const body = {
        emergency_type: emergencyType,
        latitude: location.latitude,
        longitude: location.longitude,
        scene_photo: photo,
      };
      const trimmed = note.trim();
      if (!isOther && trimmed) body.description = trimmed;
      const result = await api('/api/emergencies', { method: 'POST', body });
      onSent(result.emergency);
    } catch (error) {
      setSendError(error.message);
      setSending(false);
    }
  }

  const message = locationError ? LOCATION_MESSAGES[locationError] ?? LOCATION_MESSAGES.unavailable : null;
  const accuracy = formatAccuracy(location?.accuracy);
  const canSend = Boolean(location && photo && emergencyType) && !sending;

  const statusChip = locating ? (
    <span className="chip chip-float" role="status">
      <Spinner size={15} className="text-navy-700" />
      Finding your location…
    </span>
  ) : location ? (
    <span className="chip chip-float" role="status">
      <CheckCircle2 size={15} aria-hidden="true" className="text-mint-700" />
      Location found
    </span>
  ) : null;

  return (
    <section aria-labelledby="step-review-title" className="pt-4">
      <h1 id="step-review-title" ref={headingRef} tabIndex={-1} className="text-3xl outline-none">
        Check and send
      </h1>
      <p className="mt-1.5 text-ink-3">Nearby verified responders are alerted the moment you send.</p>

      {/* Location */}
      <div className="mt-5">
        <MapView
          height={250}
          label="Map preview of your location"
          markers={location ? [{ id: 'scene', kind: 'emergency', lat: location.latitude, lng: location.longitude, title: 'Your location' }] : []}
          accuracy={location ? { lat: location.latitude, lng: location.longitude, meters: location.accuracy } : null}
          legend={false}
          emptyText={locating ? 'Finding your location…' : 'Your location will show here.'}
          overlay={
            <>
              {statusChip}
              {!locating && (location || locationError) && (
                <button type="button" className="chip chip-float hover:bg-subtle" onClick={detectLocation}>
                  <RefreshCw size={14} aria-hidden="true" />
                  {location ? 'Refresh' : 'Try again'}
                </button>
              )}
            </>
          }
        />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-sm">
          {location ? (
            <>
              <span className="flex items-center gap-1.5 font-semibold text-ink-2">
                <MapPin size={15} aria-hidden="true" className="text-urgent-600" />
                <span className="tnum">
                  {formatCoord(location.latitude)}, {formatCoord(location.longitude)}
                </span>
              </span>
              {accuracy && <span className="text-ink-3 tnum">Accurate to about {accuracy}</span>}
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-ink-3">
              <LocateFixed size={15} aria-hidden="true" />
              Sending is available once your location is found
            </span>
          )}
        </div>
      </div>

      {message && (
        <Notice tone={location ? 'warn' : 'error'} title={message.title} className="mt-3">
          {message.body}
          {location && <p className="mt-1">We'll use the location found earlier.</p>}
        </Notice>
      )}
      {location && location.accuracy > 500 && (
        <Notice tone="warn" className="mt-3" live={false}>
          This location is approximate. Tell the 108 operator your exact address or a landmark.
        </Notice>
      )}

      {/* Summary */}
      <div className="card mt-5 divide-y divide-line">
        <button type="button" onClick={() => onEdit(2)} className="flex w-full items-center gap-3 p-4 text-left" aria-label={`Emergency: ${emergencyTypeLabel(emergencyType)}. Change`}>
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${emergencyTypeTint(emergencyType)}`}>
            <TypeIcon size={24} aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span className="kicker block">Emergency</span>
            <span className="block font-semibold">{emergencyTypeLabel(emergencyType)}</span>
          </span>
          <span className="flex items-center gap-0.5 text-sm font-semibold text-ink-3">
            Change
            <ChevronRight size={18} aria-hidden="true" />
          </span>
        </button>
        <button type="button" onClick={() => onEdit(3)} className="flex w-full items-center gap-3 p-4 text-left" aria-label="Scene photo. Retake">
          {photo ? (
            <img src={photo} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-cover" />
          ) : (
            <span className="h-12 w-12 shrink-0 rounded-2xl bg-subtle" />
          )}
          <span className="flex-1">
            <span className="kicker block">Scene photo</span>
            <span className="block font-semibold">{photo ? 'Ready to send' : 'A photo is required'}</span>
          </span>
          <span className="flex items-center gap-0.5 text-sm font-semibold text-ink-3">
            {photo ? 'Retake' : 'Add'}
            <ChevronRight size={18} aria-hidden="true" />
          </span>
        </button>
      </div>

      {isOther ? (
        <Notice tone="info" className="mt-4" live={false}>
          Right after sending, we'll ask you to describe what's happening in a few words.
        </Notice>
      ) : (
        <div className="mt-5">
          <label htmlFor={noteId} className="field-label">
            Note for responders <span className="font-medium text-ink-3">(optional)</span>
          </label>
          <textarea
            id={noteId}
            className="field-input"
            rows={3}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(event) => onNoteChange(event.target.value.slice(0, MAX_NOTE))}
            placeholder="e.g. Near the bus stop, gate 2. Person is bleeding from the head."
            aria-describedby={counterId}
          />
          <p id={counterId} className="mt-1 text-right text-xs font-semibold text-ink-3 tnum">
            {note.length} / {MAX_NOTE}
          </p>
        </div>
      )}

      {sendError && (
        <Notice tone="error" title="Your alert wasn't sent" className="mt-4">
          {sendError} Tap Send again. Keep 108 on the line.
        </Notice>
      )}

      <BottomBar>
        <button type="button" className="btn btn-urgent btn-xl btn-block" onClick={send} disabled={!canSend}>
          {sending ? <Spinner size={24} /> : location ? <Send size={22} aria-hidden="true" /> : <LocateFixed size={22} aria-hidden="true" />}
          {sending ? 'Sending alert…' : location ? 'Send alert' : 'Waiting for location…'}
        </button>
      </BottomBar>
    </section>
  );
}
