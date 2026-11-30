import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ambulance, ArrowUpRight, ChevronRight, HeartHandshake, HeartPulse, MapPin, Radio, Stethoscope } from 'lucide-react';
import AppShell, { TopBar } from '../components/AppShell.jsx';
import { Call108Pill } from '../components/ui.jsx';
import { clearEmergencySession, getActiveEmergencyId } from '../lib/storage.js';

/** Decorative floating tile around the main button (illustration only, not interactive). */
function FloatTile({ icon: Icon, className = '', tone = 'light', delay = '0s' }) {
  return (
    <span
      aria-hidden="true"
      style={{ animationDelay: delay }}
      className={`pointer-events-none absolute flex items-center justify-center rounded-[1.25rem] animate-float ${
        tone === 'dark' ? 'glass-dark h-16 w-16' : 'h-14 w-14 bg-surface shadow-card'
      } ${className}`}
    >
      <Icon size={tone === 'dark' ? 26 : 22} strokeWidth={2} className={tone === 'dark' ? 'text-white' : 'text-urgent-600'} />
    </span>
  );
}

/**
 * Two buttons, nothing else to read: "Get help nearby" and "Register as responder".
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
      <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-6xl flex-col items-center justify-center px-6 lg:min-h-[calc(100dvh-6rem)]">
        <h1 className="sr-only">AVINYA: get medical help nearby</h1>

        {activeId && (
          <Link
            to="/emergency"
            className="card mb-10 flex w-full max-w-md items-center gap-3 p-3.5 text-left no-underline outline-offset-4"
            aria-label={`Your alert #${activeId} is live. Open it.`}
          >
            <span className="tile relative bg-urgent-50 text-urgent-600">
              <span className="absolute inset-0 animate-ping-slow rounded-[0.9rem] bg-urgent-500/25" aria-hidden="true" />
              <Radio size={20} aria-hidden="true" className="relative" />
            </span>
            <span className="flex-1">
              <span className="block font-semibold text-ink">
                Alert <span className="tnum">#{activeId}</span> is live
              </span>
              <span className="block text-sm text-ink-3">Tap to see who is coming</span>
            </span>
            <ChevronRight size={20} aria-hidden="true" className="text-ink-3" />
          </Link>
        )}

        {/* 1. Get help nearby: a glossy sphere that gently floats */}
        <div className="relative flex items-center justify-center p-10 sm:p-14">
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border border-white/80" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-[9%] rounded-full bg-white/40 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.9)]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-[18%] animate-ping-slow rounded-full bg-urgent-500/15" />

          <FloatTile icon={Ambulance} className="-left-2 top-[14%] sm:left-0" delay="-1s" />
          <FloatTile icon={MapPin} className="-right-1 top-[6%] sm:right-2" delay="-3s" />
          <FloatTile icon={Stethoscope} className="bottom-[8%] -left-1 sm:left-4" delay="-4.5s" />
          <FloatTile icon={HeartPulse} tone="dark" className="-right-3 bottom-[12%] sm:right-0" delay="-2s" />

          <div className="animate-float-slow">
            <button
              type="button"
              onClick={startNewAlert}
              className="group relative flex h-[min(64vw,17rem)] w-[min(64vw,17rem)] flex-col items-center justify-center gap-3 rounded-full text-white transition-transform duration-300 hover:scale-[1.03] active:scale-[0.97] lg:h-[19rem] lg:w-[19rem]"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_24%,#ff9a9c_0%,#f1484e_26%,#d72d34_58%,#9b141b_100%)] shadow-urgent"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-full shadow-[inset_0_-22px_44px_rgb(80_0_6/0.45),inset_0_12px_26px_rgb(255_255_255/0.22)]"
              />
              <span aria-hidden="true" className="absolute left-[19%] top-[9%] h-[24%] w-[38%] -rotate-[22deg] rounded-full bg-white/45 blur-[10px]" />
              <HeartHandshake size={50} strokeWidth={1.9} aria-hidden="true" className="relative drop-shadow-[0_2px_6px_rgb(80_0_6/0.4)]" />
              <span className="relative text-2xl font-semibold tracking-[-0.03em] drop-shadow-[0_2px_8px_rgb(80_0_6/0.35)] lg:text-[1.75rem]">
                Get help nearby
              </span>
            </button>
          </div>
        </div>

        {/* 2. Register as responder */}
        <Link
          to="/responder/register"
          className="group relative z-10 mt-6 flex items-center gap-3 rounded-[1.5rem] bg-surface p-2 pr-3 no-underline shadow-card ring-1 ring-black/[0.03] transition hover:-translate-y-0.5 hover:shadow-float"
        >
          <span className="tile text-urgent-600">
            <Stethoscope size={20} aria-hidden="true" />
          </span>
          <span className="pr-2 font-semibold tracking-[-0.01em] text-ink">Register as responder</span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sand-200 text-ink transition group-hover:rotate-45">
            <ArrowUpRight size={17} aria-hidden="true" />
          </span>
        </Link>
      </div>
    </AppShell>
  );
}
