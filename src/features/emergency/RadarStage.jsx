import { Check } from 'lucide-react';
import { initialsOf } from '../../components/ui.jsx';
import { hasCoords } from '../../lib/geo.js';

const RING = 88; // diameter of the full 2 km ring, as a percentage of the stage
const KM_PER_DEG_LAT = 111.32;

/** Where an alerted responder dot sits: spread evenly inside the search area (golden-angle spiral). */
function dotPosition(index, radiusPct) {
  const angle = index * 2.399963; // golden angle in radians
  const distance = Math.sqrt((index + 0.6) / 9) * radiusPct * 0.85;
  return { left: 50 + Math.cos(angle) * distance, top: 50 + Math.sin(angle) * distance };
}

/** Real bearing and distance from the scene to the primary responder, so the picture matches the map. */
function primaryPosition(scene, primary) {
  if (!primary || !hasCoords(scene?.lat, scene?.lng) || !hasCoords(primary.lat, primary.lng)) return null;
  const dy = (Number(primary.lat) - Number(scene.lat)) * KM_PER_DEG_LAT;
  const dx = (Number(primary.lng) - Number(scene.lng)) * KM_PER_DEG_LAT * Math.cos((Number(scene.lat) * Math.PI) / 180);
  const km = Math.hypot(dx, dy);
  const reach = Math.min(Math.max(km / 2, 0.55), 0.95) * (RING / 2); // never on top of the person, never off the disc
  const angle = km < 0.001 ? -Math.PI / 4 : Math.atan2(dx, dy);
  return { left: 50 + Math.sin(angle) * reach, top: 50 - Math.cos(angle) * reach };
}

/**
 * The search, drawn instead of described. The person who needs help is at the centre. While searching,
 * ripples spread out and the searched area grows from 1 km to 2 km; alerted responders light up. Once
 * someone accepts, the ripples calm down and the doctor appears where they really are, with a route in.
 */
export default function RadarStage({
  phase, // searching | accepted | resolved
  radiusKm = 1,
  secondsLeft = 0,
  expansionSeconds = 30,
  matched = 0,
  scene,
  primary = null,
  eta = null,
  className = '',
}) {
  const searching = phase === 'searching';
  const resolved = phase === 'resolved';
  const expanded = radiusKm >= 2;
  const counting = searching && !expanded;
  const activeRadiusPct = (expanded ? RING : RING / 2) / 2;
  const dots = searching ? Math.min(matched, 9) : 0;
  const arcLength = 2 * Math.PI * 22;
  const primaryAt = phase === 'accepted' ? (primaryPosition(scene, primary) ?? { left: 76, top: 26 }) : null;

  return (
    <div aria-hidden="true" className={`relative aspect-square w-full select-none ${className}`}>
      {/* the disc: frosted, with a soft lip, like a tray seen from above */}
      <div className="absolute inset-0 rounded-full bg-white/55 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.9),inset_0_-18px_40px_rgb(0_0_0/0.04),0_40px_80px_-40px_rgb(0_0_0/0.35)] backdrop-blur-xl" />
      <div className="absolute inset-[18%] rounded-full border border-black/[0.04]" />
      <div className="absolute inset-[34%] rounded-full border border-black/[0.04]" />

      {/* the 2 km boundary: dashed while it is still ahead, solid once the search reaches it */}
      <div
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border transition-colors duration-700 ${
          expanded && searching ? 'border-urgent-500/40' : 'border-dashed border-line-strong'
        }`}
        style={{ width: `${RING}%`, height: `${RING}%` }}
      />

      {/* the searched area: grows from 1 km to 2 km */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-[1400ms] ease-[cubic-bezier(0.3,0.8,0.25,1)]"
        style={{ width: `${RING}%`, height: `${RING}%`, scale: expanded ? '1' : '0.5' }}
      >
        <div
          className={`absolute inset-0 rounded-full transition-all duration-700 ${
            searching
              ? 'bg-[radial-gradient(circle,rgb(236_77_82/0.16)_0%,rgb(236_77_82/0.06)_60%,rgb(236_77_82/0.02)_100%)] shadow-[inset_0_0_0_1.5px_rgb(236_77_82/0.35)]'
              : resolved
                ? 'bg-mint-100/30'
                : 'bg-[radial-gradient(circle,rgb(200_217_245/0.45)_0%,rgb(200_217_245/0.12)_70%)]'
          }`}
        />
        {searching && (
          <>
            <span className="absolute inset-0 animate-ring-out rounded-full border-2 border-urgent-500/45" />
            <span className="absolute inset-0 animate-ring-out rounded-full border-2 border-urgent-500/45 [animation-delay:1s]" />
            <span className="absolute inset-0 animate-ring-out rounded-full border-2 border-urgent-500/45 [animation-delay:2s]" />
          </>
        )}
      </div>

      {/* countdown to the 2 km search, drawn around the 1 km ring */}
      {counting && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r="22"
            fill="none"
            stroke="#1c1c1f"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={arcLength * (1 - Math.max(0, Math.min(1, secondsLeft / expansionSeconds)))}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
      )}

      {/* ring labels */}
      {searching && (
        <span className="absolute left-1/2 top-[28%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-ink-2 shadow-card tnum">
          1 km
        </span>
      )}
      <span className="absolute left-1/2 top-[6%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-ink-2 shadow-card tnum">
        2 km
      </span>

      {/* alerted responders */}
      {Array.from({ length: dots }, (_, index) => {
        const at = dotPosition(index, activeRadiusPct);
        return (
          <span
            key={index}
            className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 animate-fade-in rounded-full border-2 border-white bg-info-500 shadow-card transition-all duration-1000"
            style={{ left: `${at.left}%`, top: `${at.top}%` }}
          />
        );
      })}

      {/* the route the doctor is taking */}
      {primaryAt && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <line x1="50" y1="50" x2={primaryAt.left} y2={primaryAt.top} stroke="#1c1c1f" strokeOpacity="0.12" strokeWidth="3" strokeLinecap="round" />
          <line
            x1="50"
            y1="50"
            x2={primaryAt.left}
            y2={primaryAt.top}
            stroke="#1c1c1f"
            strokeWidth="1.1"
            strokeLinecap="round"
            strokeDasharray="0.1 2.6"
            className="animate-dash-flow"
          />
        </svg>
      )}

      {/* the person who needs help, at the centre */}
      <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
        {!resolved && <span className="absolute h-full w-full animate-ping-slow rounded-full bg-urgent-500/30" />}
        <span
          className={`relative flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white shadow-float ${
            resolved ? 'bg-mint-500' : 'bg-[radial-gradient(circle_at_35%_30%,#ff8a8e,#e03b41_60%,#a5161d)]'
          }`}
        >
          {resolved && <Check size={16} strokeWidth={3.5} className="text-white" />}
        </span>
      </span>

      {/* the doctor */}
      {primaryAt && (
        <span
          className="absolute flex -translate-x-1/2 -translate-y-1/2 animate-fade-in flex-col items-center transition-all duration-1000"
          style={{ left: `${primaryAt.left}%`, top: `${primaryAt.top}%` }}
        >
          <span className="relative flex h-12 w-12 items-center justify-center rounded-full border-[3px] border-white bg-sand-200 text-sm font-semibold text-ink shadow-float">
            {initialsOf(primary?.name)}
            <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 animate-beacon rounded-full border-2 border-white bg-mint-500" />
          </span>
          {eta ? (
            <span className="mt-1.5 whitespace-nowrap rounded-full bg-navy-800 px-2 py-0.5 text-[11px] font-medium text-white tnum shadow-float">
              ~{eta} min
            </span>
          ) : null}
        </span>
      )}
    </div>
  );
}
