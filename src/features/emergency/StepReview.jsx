import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, LocateFixed, MapPin, RefreshCw, Send } from 'lucide-react';
import MapView from '../../components/MapView.jsx';
import { BottomBar, Notice, Spinner } from '../../components/ui.jsx';
import StepLayout from './StepLayout.jsx';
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
    <StepLayout
      step={4}
      stepLabel="Check and send"
      title={['Check', 'and send']}
      subtitle="Nearby verified responders are alerted the moment you send."
      headingRef={headingRef}
      titleId="step-review-title"
    >
      <section aria-labelledby="step-review-title" className="space-y-4">
        {/* Location */}
        <div className="card rounded-[2.25rem] p-2.5">
          <MapView
            height={280}
            rounded="rounded-[1.8rem]"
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
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pb-2 pt-3 text-sm">
            {location ? (
              <>
                <span className="flex items-center gap-1.5 font-medium text-ink-2">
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
          <Notice tone={location ? 'warn' : 'error'} title={message.title}>
            {message.body}
            {location && <p className="mt-1">We'll use the location found earlier.</p>}
          </Notice>
        )}
        {location && location.accuracy > 500 && (
          <Notice tone="warn" live={false}>
            This location is approximate. Tell the 108 operator your exact address or a landmark.
          </Notice>
        )}

        {/* What you're sending: two cards you can tap to change */}
        <div className="grid grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onEdit(2)}
            className="card flex flex-col rounded-[1.9rem] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-float"
            aria-label={`Emergency: ${emergencyTypeLabel(emergencyType)}. Change`}
          >
            <span className="flex items-start justify-between">
              <span className={`flex h-11 w-11 items-center justify-center rounded-[0.95rem] ${emergencyTypeTint(emergencyType)}`}>
                <TypeIcon size={20} aria-hidden="true" />
              </span>
              <span className="flex items-center gap-0.5 pt-1 text-sm text-ink-2">
                Change
                <ChevronRight size={16} aria-hidden="true" />
              </span>
            </span>
            <span className="mt-5 text-xs text-ink-3">Emergency</span>
            <span className="text-lg font-medium leading-tight tracking-[-0.02em]">{emergencyTypeLabel(emergencyType)}</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(3)}
            className="card flex flex-col rounded-[1.9rem] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-float"
            aria-label="Scene photo. Retake"
          >
            <span className="flex items-start justify-between">
              {photo ? (
                <img src={photo} alt="" className="h-11 w-11 rounded-[0.95rem] object-cover" />
              ) : (
                <span className="h-11 w-11 rounded-[0.95rem] bg-subtle" />
              )}
              <span className="flex items-center gap-0.5 pt-1 text-sm text-ink-2">
                {photo ? 'Retake' : 'Add'}
                <ChevronRight size={16} aria-hidden="true" />
              </span>
            </span>
            <span className="mt-5 text-xs text-ink-3">Scene photo</span>
            <span className="text-lg font-medium leading-tight tracking-[-0.02em]">{photo ? 'Ready to send' : 'A photo is required'}</span>
          </button>
        </div>

        {isOther ? (
          <Notice tone="info" live={false}>
            Right after sending, we'll ask you to describe what's happening in a few words.
          </Notice>
        ) : (
          <div className="card rounded-[1.9rem] p-4">
            <label htmlFor={noteId} className="field-label">
              Note for responders <span className="font-normal text-ink-3">(optional)</span>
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
            <p id={counterId} className="mt-1.5 text-right text-xs text-ink-3 tnum">
              {note.length} / {MAX_NOTE}
            </p>
          </div>
        )}

        {sendError && (
          <Notice tone="error" title="Your alert wasn't sent">
            {sendError} Tap Send again. Keep 108 on the line.
          </Notice>
        )}
      </section>

      <BottomBar>
        <button type="button" className="btn btn-urgent btn-xl btn-block" onClick={send} disabled={!canSend}>
          {sending ? <Spinner size={24} /> : location ? <Send size={22} aria-hidden="true" /> : <LocateFixed size={22} aria-hidden="true" />}
          {sending ? 'Sending alert…' : location ? 'Send alert' : 'Waiting for location…'}
        </button>
      </BottomBar>
    </StepLayout>
  );
}
