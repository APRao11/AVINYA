import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RefreshCw, WifiOff, X } from 'lucide-react';
import { Call108Pill, Spinner } from '../../components/ui.jsx';
import { HelpIconButton } from '../../components/Help.jsx';
import { api, isAbort } from '../../lib/api.js';
import { ACTIVE_EMERGENCY_KEY, clearEmergencySession, getActiveEmergencyId, session } from '../../lib/storage.js';
import DescribeStep from './DescribeStep.jsx';
import LiveStatus from './LiveStatus.jsx';
import StepCall from './StepCall.jsx';
import StepPhoto from './StepPhoto.jsx';
import StepReview from './StepReview.jsx';
import StepType from './StepType.jsx';

const STEP_LABELS = ['Call 108', 'Type', 'Photo', 'Send'];

function FlowHeader({ step, onBack, onClose }) {
  return (
    <header className="glass sticky top-0 z-[1050]">
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center gap-3 px-4 sm:px-6">
        {step > 1 ? (
          <button type="button" className="icon-btn icon-btn-float" onClick={onBack} aria-label="Back">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="icon-btn icon-btn-float" onClick={onClose} aria-label="Cancel and go home">
            <X size={22} aria-hidden="true" />
          </button>
        )}
        <nav aria-label="Alert progress" className="min-w-0 flex-1 sm:max-w-md">
          <p className="truncate text-xs text-ink-3">
            Step <span className="tnum">{step}</span> of 4 · <span className="font-medium text-ink">{STEP_LABELS[step - 1]}</span>
          </p>
          <ol className="mt-2 grid grid-cols-4 gap-1.5">
            {STEP_LABELS.map((label, index) => {
              const number = index + 1;
              const state = number < step ? 'done' : number === step ? 'current' : 'upcoming';
              return (
                <li key={label} aria-current={state === 'current' ? 'step' : undefined}>
                  <span
                    className={`block h-2 rounded-full transition-colors duration-500 ${
                      state === 'upcoming' ? 'bg-white shadow-[inset_0_0_0_1px_var(--color-line-strong)]' : state === 'current' ? 'bg-sand-300' : 'bg-navy-800'
                    }`}
                  />
                  <span className="sr-only">
                    {label}
                    {state === 'done' ? ' (done)' : state === 'current' ? ' (current step)' : ''}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
        <span className="ml-auto flex items-center gap-2">
          <HelpIconButton className="icon-btn-float" />
          <Call108Pill />
        </span>
      </div>
    </header>
  );
}

export default function EmergencyFlow() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState('restoring'); // restoring | restore-error | steps | describe | live
  const [step, setStep] = useState(1);
  const [emergencyType, setEmergencyType] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [note, setNote] = useState('');
  const [emergency, setEmergency] = useState(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const headingRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    document.title = phase === 'live' ? 'Alert live · AVINYA' : 'Get help · AVINYA';
  }, [phase]);

  // Resume an alert after a refresh: only if it still exists and has its scene photo.
  useEffect(() => {
    const id = getActiveEmergencyId();
    if (!id) {
      setPhase('steps');
      return undefined;
    }
    const controller = new AbortController();
    setPhase('restoring');
    api(`/api/emergencies/${id}`, { signal: controller.signal })
      .then(({ emergency: restored }) => {
        if (!restored?.has_scene_photo) {
          clearEmergencySession();
          setPhase('steps');
          return;
        }
        setEmergency(restored);
        setEmergencyType(restored.emergency_type);
        setPhase(restored.emergency_type === 'Other' && !restored.description?.trim() ? 'describe' : 'live');
      })
      .catch((error) => {
        if (isAbort(error)) return;
        // Unknown alert: start fresh. Network trouble: don't silently drop an active alert.
        if (error.status === 404 || error.status === 400) {
          clearEmergencySession();
          setPhase('steps');
        } else {
          setPhase('restore-error');
        }
      });
    return () => controller.abort();
  }, [restoreAttempt]);

  // Move focus to the new screen's heading so screen readers follow along.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    headingRef.current?.focus();
  }, [step, phase]);

  function handleTypeSelected(value) {
    if (value === 'Other') {
      setPhoto(null);
      setNote('');
    }
    setEmergencyType(value);
    setStep(3);
  }

  function handleSent(created) {
    session.set(ACTIVE_EMERGENCY_KEY, created.id);
    setEmergency(created);
    setPhase(created.emergency_type === 'Other' && !created.description?.trim() ? 'describe' : 'live');
  }

  function exitToHome() {
    clearEmergencySession();
    navigate('/');
  }

  if (phase === 'live') {
    return <LiveStatus initialEmergency={emergency} headingRef={headingRef} onExit={exitToHome} />;
  }

  let content;
  if (phase === 'restoring') {
    content = (
      <div className="flex flex-col items-center gap-3 py-24 text-center" role="status">
        <Spinner size={32} className="text-navy-700" />
        <p className="text-lg font-semibold">Opening your alert…</p>
      </div>
    );
  } else if (phase === 'restore-error') {
    content = (
      <div className="flex flex-col items-center py-16 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-warn-50 text-warn-700">
          <WifiOff size={28} aria-hidden="true" />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="mt-4 text-2xl outline-none">
          We couldn't load your alert
        </h1>
        <p className="mt-2 max-w-sm text-ink-3">
          Your connection may have dropped. Your alert is still active for responders. Keep 108 on the line.
        </p>
        <div className="mt-6 flex w-full max-w-sm flex-col gap-2.5">
          <button type="button" className="btn btn-dark btn-lg" onClick={() => setRestoreAttempt((n) => n + 1)}>
            <RefreshCw size={20} aria-hidden="true" />
            Try again
          </button>
          <button type="button" className="btn btn-ghost btn-lg" onClick={exitToHome}>
            Start over
          </button>
        </div>
      </div>
    );
  } else if (phase === 'describe') {
    content = (
      <DescribeStep
        emergency={emergency}
        headingRef={headingRef}
        onDone={(updated) => {
          setEmergency(updated);
          setPhase('live');
        }}
      />
    );
  } else {
    content = (
      <>
        {step === 1 && <StepCall headingRef={headingRef} onContinue={() => setStep(2)} />}
        {step === 2 && <StepType headingRef={headingRef} selected={emergencyType} onSelect={handleTypeSelected} />}
        {step === 3 && <StepPhoto headingRef={headingRef} photo={photo} onPhotoChange={setPhoto} onContinue={() => setStep(4)} />}
        {step === 4 && (
          <StepReview
            headingRef={headingRef}
            emergencyType={emergencyType}
            photo={photo}
            note={note}
            onNoteChange={setNote}
            onEdit={setStep}
            onSent={handleSent}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-dvh">
      {phase === 'steps' ? (
        <FlowHeader step={step} onBack={() => setStep(step - 1)} onClose={exitToHome} />
      ) : (
        <header className="glass sticky top-0 z-[1050]">
          <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-end gap-2 px-4 sm:px-6">
            <HelpIconButton className="icon-btn-float" />
            <Call108Pill />
          </div>
        </header>
      )}
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-36 pt-2 outline-none sm:px-6">
        {content}
      </main>
    </div>
  );
}
