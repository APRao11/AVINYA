import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, HeartHandshake, Radio, Stethoscope } from 'lucide-react';
import AppShell, { TopBar } from '../components/AppShell.jsx';
import { Call108Pill } from '../components/ui.jsx';
import { clearEmergencySession, getActiveEmergencyId } from '../lib/storage.js';

/**
 * Deliberately minimal: someone in a hurry should see exactly two things. The big "Get help nearby"
 * button, and a smaller "Register as responder" button for doctors and volunteers.
 */
export default function HomePage() {
  const navigate = useNavigate();
  const [activeId] = useState(() => getActiveEmergencyId());

  function startNewAlert() {
    clearEmergencySession();
    navigate('/emergency');
  }

  return (
    <AppShell pageTitle="AVINYA · Help nearby" topBar={<TopBar logo actions={<Call108Pill />} />}>
      <div className="mx-auto flex min-h-[calc(100dvh-11rem)] max-w-md flex-col items-center justify-center gap-10 px-6 pb-4 text-center lg:min-h-[calc(100dvh-8rem)]">
        {activeId && (
          <Link
            to="/emergency"
            className="card flex w-full items-center gap-3 p-4 text-left no-underline outline-offset-4"
            aria-label={`Your alert #${activeId} is live. Open it.`}
          >
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-urgent-50 text-urgent-700">
              <span className="absolute inset-0 animate-ping-slow rounded-full bg-urgent-500/25" aria-hidden="true" />
              <Radio size={22} aria-hidden="true" className="relative" />
            </span>
            <span className="flex-1">
              <span className="block font-extrabold text-ink">
                Alert <span className="tnum">#{activeId}</span> is live
              </span>
              <span className="block text-sm text-ink-3">Tap to see who is coming</span>
            </span>
            <ChevronRight size={22} aria-hidden="true" className="text-ink-3" />
          </Link>
        )}

        <h1 className="sr-only">AVINYA: get medical help nearby</h1>

        {/* 1. The main action */}
        <div className="relative flex items-center justify-center">
          <span aria-hidden="true" className="pointer-events-none absolute h-full w-full animate-ping-slow rounded-full bg-urgent-500/30" />
          <span aria-hidden="true" className="pointer-events-none absolute h-full w-full animate-ping-slow rounded-full bg-urgent-500/20 [animation-delay:1.2s]" />
          <button
            type="button"
            onClick={startNewAlert}
            className="relative flex h-[min(70vw,18rem)] w-[min(70vw,18rem)] flex-col items-center justify-center gap-2 rounded-full bg-[radial-gradient(circle_at_35%_28%,#ee5159,#d3222b_58%,#b0151e)] px-6 text-white shadow-urgent ring-8 ring-white/70 transition active:scale-[0.97] lg:h-[20rem] lg:w-[20rem]"
          >
            <HeartHandshake size={54} strokeWidth={2.2} aria-hidden="true" />
            <span className="font-display text-2xl font-bold leading-tight lg:text-3xl">Get help nearby</span>
            <span className="text-sm font-semibold text-white/90">No sign-up · about 30 seconds</span>
          </button>
        </div>

        {/* 2. The secondary action, well clear of the pulsing rings */}
        <Link to="/responder/register" className="btn btn-light btn-lg relative z-10 mt-4 bg-white/90 shadow-card backdrop-blur">
          <Stethoscope size={20} aria-hidden="true" />
          Register as responder
        </Link>
      </div>
    </AppShell>
  );
}
