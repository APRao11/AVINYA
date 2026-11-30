import { Check } from 'lucide-react';
import { initialsOf } from '../../components/ui.jsx';
import { hasCoords } from '../../lib/geo.js';

const RING = 92; // diameter of the full 2 km ring, as a percentage of the stage
const KM_PER_DEG_LAT = 111.32;

/** Where an alerted responder dot sits: spread evenly inside the search area (golden-angle spiral). */
function dotPosition(index, radiusPct) {
  const angle = index * 2.399963; // golden angle in radians
  const distance = Math.sqrt((index + 0.6) / 9) * radiusPct * 0.88;
  return { left: 50 + Math.cos(angle) * distance, top: 50 + Math.sin(angle) * distance };
}

/** Real bearing and distance from the scene to the primary responder, so the picture matches the map. */
function primaryPosition(scene, primary) {
  if (!primary || !hasCoords(scene?.lat, scene?.lng) || !hasCoords(primary.lat, primary.lng)) return null;
  const dy = (Number(primary.lat) - Number(scene.lat)) * KM_PER_DEG_LAT;
  const dx = (Number(primary.lng) - Number(scene.lng)) * KM_PER_DEG_LAT * Math.cos((Number(scene.lat) * Math.PI) / 180);
  const km = Math.hypot(dx, dy);
  const reach = Math.min(Math.max(km / 2, 0.2), 0.95) * (RING / 2); // never on top of the pin, never off the stage
  const angle = km < 0.001 ? -Math.PI / 4 : Math.atan2(dx, dy);
  return { left: 50 + Math.sin(angle) * reach, top: 50 - Math.cos(angle) * reach };
}

/**
 * The search, drawn instead of described: the area being searched grows from 1 km to 2 km, responders
 * light up as they are alerted, and when someone accepts the radar calms down and shows them coming.
 */
export default function RadarStage({
  phase, // searching | accepted | resolved
  radiusKm = 1,
  secondsLeft = 0,
  expansionSeconds = 30,
  matched = 0,
  scene,
  primary = null,
}) {
  const searching = phase === 'searching';
  const expanded = radiusKm >= 2;
  const counting = searching && !expanded;
  const activeRadiusPct = (expanded ? RING : RING / 2) / 2;
  const dots = searching ? Math.min(matched, 9) : 0;
  const arcLength = 2 * Math.PI * 23;
  const primaryAt = phase === 'accepted' ? (primaryPosition(scene, primary) ?? { left: 74, top: 28 }) : null;

  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-[min(78vw,21rem)] select-none">
      {/* soft glow behind everything */}
      <div
        className={`absolute inset-[2%] rounded-full transition-opacity duration-700 ${
          phase === 'resolved' ? 'opacity-0' : 'opacity-100'
        } bg-[radial-gradient(circle,rgb(62_214_155/0.22)_0%,rgb(62_214_155/0.06)_55%,transparent_72%)]`}
      />

      {/* the 2 km boundary: dashed while it is still ahead of us, solid once the search has reached it */}
      <div
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors duration-700 ${
          expanded ? 'border-mint-500/70' : 'border-dashed border-navy-200'
        }`}
        style={{ width: `${RING}%`, height: `${RING}%` }}
      />

      {/* the active search area: scales from 1 km to 2 km */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-[1200ms] ease-[cubic-bezier(0.3,0.8,0.25,1)]"
        style={{ width: `${RING}%`, height: `${RING}%`, scale: expanded ? '1' : '0.5' }}
      >
        <div
          className={`absolute inset-0 overflow-hidden rounded-full border-[5px] transition-all duration-700 ${
            phase === 'searching' ? 'border-mint-500 bg-mint-400/10' : phase === 'accepted' ? 'border-mint-400/40 bg-mint-400/5' : 'border-navy-100 bg-transparent'
          }`}
        >
          {searching && (
            <div className="absolute inset-0 animate-radar-sweep rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_240deg,rgb(31_191_131/0.4)_360deg)]" />
          )}
        </div>
        {searching && (
          <>
            <span className="absolute inset-0 animate-ring-out rounded-full border-[5px] border-mint-400" />
            <span className="absolute inset-0 animate-ring-out rounded-full border-[5px] border-mint-400 [animation-delay:1.5s]" />
          </>
        )}
      </div>

      {/* countdown to the 2 km search, drawn around the 1 km ring */}
      {counting && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r="23"
            fill="none"
            stroke="#161e45"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={arcLength * (1 - Math.max(0, Math.min(1, secondsLeft / expansionSeconds)))}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
      )}

      {/* ring labels */}
      <span className="absolute left-1/2 top-[27%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 px-1.5 text-[11px] font-extrabold text-navy-800 tnum shadow-sm">
        1 km
      </span>
      <span className="absolute left-1/2 top-[4%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 px-1.5 text-[11px] font-extrabold text-navy-800 tnum shadow-sm">
        2 km
      </span>

      {/* alerted responders */}
      {Array.from({ length: dots }, (_, index) => {
        const at = dotPosition(index, activeRadiusPct);
        return (
          <span
            key={index}
            className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 animate-fade-in rounded-full border-2 border-white bg-mint-500 shadow transition-all duration-1000"
            style={{ left: `${at.left}%`, top: `${at.top}%` }}
          />
        );
      })}

      {/* route to the primary responder */}
      {primaryAt && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <line
            x1="50"
            y1="50"
            x2={primaryAt.left}
            y2={primaryAt.top}
            stroke="#161e45"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeDasharray="0.1 3"
            className="animate-dash-flow"
          />
        </svg>
      )}

      {/* the person who needs help */}
      <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
        {phase !== 'resolved' && <span className="absolute h-full w-full animate-ping-slow rounded-full bg-urgent-500/35" />}
        <span
          className={`relative flex h-7 w-7 items-center justify-center rounded-full border-[3px] border-white shadow-float ${
            phase === 'resolved' ? 'bg-mint-500' : 'bg-urgent-600'
          }`}
        >
          {phase === 'resolved' && <Check size={14} strokeWidth={4} className="text-white" />}
        </span>
      </span>

      {/* the primary responder */}
      {primaryAt && (
        <span
          className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 animate-fade-in items-center justify-center rounded-full border-[3px] border-white bg-navy-800 text-sm font-extrabold text-white shadow-float transition-all duration-1000"
          style={{ left: `${primaryAt.left}%`, top: `${primaryAt.top}%` }}
        >
          {initialsOf(primary?.name)}
          <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-mint-400" />
        </span>
      )}
    </div>
  );
}
