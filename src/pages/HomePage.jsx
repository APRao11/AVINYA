import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, CircleHelp, HeartHandshake, Phone, Radio, Stethoscope } from 'lucide-react';
import AppShell from '../components/AppShell.jsx';
import { useHelp } from '../components/Help.jsx';
import { clearEmergencySession, getActiveEmergencyId } from '../lib/storage.js';

/** Decorative: concentric search rings with responders converging on a pin. */
function RadarArt({ className = '' }) {
  return (
    <svg viewBox="0 0 240 240" className={className} aria-hidden="true" focusable="false">
      <circle cx="120" cy="120" r="112" fill="none" stroke="#3ed69b" strokeOpacity="0.25" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
      <circle cx="120" cy="120" r="74" fill="#3ed69b" fillOpacity="0.08" stroke="#3ed69b" strokeOpacity="0.35" strokeWidth="1.5" />
      <circle cx="120" cy="120" r="36" fill="#3ed69b" fillOpacity="0.1" />
      {[
        [52, 74],
        [192, 92],
        [160, 196],
      ].map(([x, y]) => (
        <g key={x}>
          <path d={`M${x} ${y} L120 120`} stroke="#fff" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
          <circle cx={x} cy={y} r="13" fill="#fff" />
          <circle cx={x} cy={y - 3} r="3.4" fill="#161e45" />
          <path d={`M${x - 5.5} ${y + 7}c.6-3.4 2.9-5 5.5-5s4.9 1.6 5.5 5`} fill="#161e45" />
          <circle cx={x + 9} cy={y - 9} r="4" fill="#3ed69b" stroke="#161e45" strokeWidth="2" />
        </g>
      ))}
      <path d="M120 140s16-14.8 16-27a16 16 0 0 0-32 0c0 12.2 16 27 16 27z" fill="#e53b43" stroke="#fff" strokeWidth="3" />
      <circle cx="120" cy="113" r="5.5" fill="#fff" />
    </svg>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const { openHelp } = useHelp();
  const [activeId] = useState(() => getActiveEmergencyId());

  function startNewAlert() {
    clearEmergencySession();
    navigate('/emergency');
  }

  return (
    <AppShell pageTitle="AVINYA · Help nearby">
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-1">
        {activeId && (
          <Link
            to="/emergency"
            className="card flex items-center gap-3 p-4 no-underline outline-offset-4"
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
              <span className="block text-sm text-ink-3">Tap to see responders and first-aid steps</span>
            </span>
            <ChevronRight size={22} aria-hidden="true" className="text-ink-3" />
          </Link>
        )}

        {/* Hero: one obvious action for someone in a hurry */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden rounded-[1.75rem] bg-navy-800 text-white">
          <RadarArt className="pointer-events-none absolute hidden opacity-90 sm:-right-6 sm:top-1/2 sm:block sm:w-72 sm:-translate-y-1/2" />
          <div className="relative p-6 pt-8 sm:max-w-md sm:p-8 lg:max-w-lg lg:p-10">
            <h1 id="hero-title" className="text-3xl text-white lg:text-4xl">
              Someone needs medical help?
            </h1>
            <p className="mt-2 text-navy-100">Alert verified doctors and volunteers near you while the ambulance is on its way.</p>

            <button
              type="button"
              onClick={startNewAlert}
              className="btn btn-urgent btn-block mt-7 min-h-24 flex-col gap-1 rounded-[1.5rem] text-2xl shadow-float"
            >
              <span className="flex items-center gap-2.5">
                <HeartHandshake size={30} aria-hidden="true" />
                Get help nearby
              </span>
              <span className="text-sm font-semibold text-white/85">No sign-up · about 30 seconds</span>
            </button>

            <a href="tel:108" className="btn btn-lg btn-block mt-3 bg-white text-urgent-700 hover:bg-urgent-50">
              <Phone size={20} aria-hidden="true" />
              Call 108 ambulance
            </a>

            <button
              type="button"
              onClick={openHelp}
              aria-haspopup="dialog"
              className="mx-auto mt-4 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-navy-100 hover:bg-white/10 hover:text-white"
            >
              <CircleHelp size={17} aria-hidden="true" />
              How it works
            </button>
          </div>
        </section>

        {/* Responders: secondary, compact */}
        <Link
          to="/responder/register"
          className="card flex items-center gap-4 p-4 no-underline outline-offset-4 sm:p-5"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-mint-700">
            <Stethoscope size={24} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold text-ink">Register as a responder</span>
            <span className="block text-sm text-ink-3">Doctor, medical student or trained volunteer? Get alerts within 2 km.</span>
          </span>
          <ChevronRight size={22} aria-hidden="true" className="shrink-0 text-ink-3" />
        </Link>

        <p className="px-2 pb-4 text-center text-sm text-ink-3">
          AVINYA supports emergency services and never replaces them. In an emergency, always call{' '}
          <a href="tel:108" className="font-bold text-urgent-700 underline underline-offset-2">
            108
          </a>
          .
        </p>
      </div>
    </AppShell>
  );
}
