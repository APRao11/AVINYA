import { useEffect, useState } from 'react';
import { Ban, Droplet, HandHeart, HeartPulse, Phone, RefreshCw, ShieldAlert, Sparkles, Wind } from 'lucide-react';
import { api } from '../../lib/api.js';
import { fallbackGuideFor, fixedGuideFor, SAFETY_MESSAGE } from '../../lib/firstAid.js';
import { AI_GUIDANCE_PREFIX, session } from '../../lib/storage.js';

// One request per (emergency id + description), shared across re-renders, remounts and refreshes.
const inflight = new Map();
const cacheKey = (emergencyId, description) => `${emergencyId}::${description}`;

function requestGuidance(emergencyId, description) {
  const key = cacheKey(emergencyId, description);
  if (inflight.has(key)) return inflight.get(key);

  const stored = session.get(AI_GUIDANCE_PREFIX + key);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed?.steps) && parsed.steps.length) {
        const cached = Promise.resolve(parsed);
        inflight.set(key, cached);
        return cached;
      }
    } catch {
      /* ignore bad cache */
    }
  }

  const promise = api('/api/ai/emergency-guidance', { method: 'POST', body: { description } }).then(({ guidance }) => {
    if (!Array.isArray(guidance?.steps) || guidance.steps.length === 0) throw new Error('No guidance returned');
    session.set(AI_GUIDANCE_PREFIX + key, JSON.stringify(guidance));
    return guidance;
  });
  promise.catch(() => {});
  inflight.set(key, promise);
  return promise;
}

function useAiGuidance(emergencyId, description, enabled) {
  const [state, setState] = useState({ status: 'idle', guidance: null });
  const [attempt, setAttempt] = useState(0);
  const text = description?.trim() ?? '';

  useEffect(() => {
    if (!enabled) return undefined;
    if (!text) {
      setState({ status: 'failed', guidance: null });
      return undefined;
    }
    let active = true;
    setState({ status: 'loading', guidance: null });
    requestGuidance(emergencyId, text)
      .then((guidance) => active && setState({ status: 'ready', guidance }))
      .catch(() => active && setState({ status: 'failed', guidance: null }));
    return () => {
      active = false;
    };
  }, [emergencyId, text, enabled, attempt]);

  function retry() {
    inflight.delete(cacheKey(emergencyId, text));
    setAttempt((value) => value + 1);
  }

  return { ...state, retry };
}

/** A small picture for each step, picked from its wording. No images to load, so it works offline. */
const ICON_RULES = [
  [/\b(call|108|phone|dispatcher|operator)\b/i, Phone],
  [/\b(cpr|compress|chest|pulse|heart|aed)\b/i, HeartPulse],
  [/\b(bleed|blood|press|cloth|wound|burn|water|cool)\b/i, Droplet],
  [/\b(breath|breathing|inhaler|air|cough|choking)\b/i, Wind],
  [/\b(safe|safety|danger|traffic|fire|smoke|hazard)\b/i, ShieldAlert],
];

function iconFor(text) {
  return ICON_RULES.find(([pattern]) => pattern.test(text))?.[1] ?? HandHeart;
}

/** Renders "Label: text" items with the label emphasised. */
function Item({ text, labelClass = 'text-ink' }) {
  const split = text.indexOf(': ');
  if (split > 0 && split < 40) {
    return (
      <>
        <strong className={`block font-display text-lg font-bold leading-tight ${labelClass}`}>{text.slice(0, split)}</strong>
        <span>{text.slice(split + 2)}</span>
      </>
    );
  }
  return <span>{text}</span>;
}

function Steps({ steps }) {
  return (
    <ol className="space-y-3.5">
      {steps.map((step, index) => {
        const Icon = iconFor(step);
        return (
          <li key={step} className="flex items-start gap-3.5">
            <span className="relative mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-mint-100 text-mint-800">
              <Icon size={24} strokeWidth={2.4} aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-navy-800 text-[11px] font-extrabold text-white ring-2 ring-white tnum"
              >
                {index + 1}
              </span>
            </span>
            <p className="min-w-0 pt-0.5 text-base leading-snug text-ink-2">
              <span className="sr-only">Step {index + 1}: </span>
              <Item text={step} />
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function DoNots({ items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-5 rounded-2xl bg-warn-50 p-4">
      <p className="mb-2.5 text-xs font-extrabold uppercase tracking-widest text-warn-700">Please don't</p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5 text-sm font-medium text-ink-2">
            <Ban size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-warn-700" />
            <span>{item.includes(': ') ? item.slice(item.indexOf(': ') + 2) : item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function FirstAidGuidance({ emergencyId, emergencyType, description }) {
  const fixed = fixedGuideFor(emergencyType);
  const isOther = emergencyType === 'Other';
  const ai = useAiGuidance(emergencyId, description, isOther && !fixed);

  let title = fixed?.title ?? 'Until help arrives';
  let badge = null;
  let body;
  if (fixed) {
    body = (
      <>
        <Steps steps={fixed.steps} />
        <DoNots items={fixed.doNots} />
      </>
    );
  } else if (isOther && (ai.status === 'loading' || ai.status === 'idle')) {
    body = (
      <div role="status" aria-busy="true">
        <p className="mb-4 flex items-center gap-2 text-sm font-bold text-ink-2">
          <Sparkles size={17} aria-hidden="true" className="text-mint-700" />
          Getting guidance for what you described…
        </p>
        <div className="space-y-4" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex gap-3.5">
              <span className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-mint-50" />
              <span className="mt-2 h-8 flex-1 animate-pulse rounded-full bg-navy-50" />
            </div>
          ))}
        </div>
      </div>
    );
  } else if (isOther && ai.status === 'ready') {
    title = ai.guidance.title || title;
    badge = (
      <span className="chip chip-info">
        <Sparkles size={13} aria-hidden="true" />
        AI-generated
      </span>
    );
    body = (
      <>
        <Steps steps={ai.guidance.steps} />
        <p className="mt-5 rounded-xl bg-subtle p-3 text-xs font-medium leading-relaxed text-ink-3">{ai.guidance.disclaimer}</p>
      </>
    );
  } else {
    // AI not configured, or it failed: show the closest built-in guide for what was described.
    const guide = isOther ? fallbackGuideFor(description) : fallbackGuideFor('');
    title = guide.title;
    body = (
      <>
        {isOther && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle px-3.5 py-2.5 text-sm font-semibold text-ink-2">
            <span>Showing general steps for this situation.</span>
            <button type="button" className="inline-flex items-center gap-1.5 font-extrabold text-mint-700 underline-offset-2 hover:underline" onClick={ai.retry}>
              <RefreshCw size={15} aria-hidden="true" />
              Try personalised
            </button>
          </div>
        )}
        <Steps steps={guide.steps} />
        <DoNots items={guide.doNots} />
      </>
    );
  }

  return (
    <section
      aria-labelledby="first-aid-title"
      className="card relative overflow-hidden rounded-[2rem] p-5 sm:p-6"
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-mint-50 to-transparent" />
      <div className="relative mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mint-500 text-white shadow-card">
          <HeartPulse size={23} strokeWidth={2.4} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-widest text-mint-700">What to do now</p>
          <h2 id="first-aid-title" className="truncate text-xl text-ink">
            {title}
          </h2>
        </div>
        {badge}
      </div>
      <div className="relative">{body}</div>
      <p className="relative mt-5 text-xs leading-relaxed text-ink-3">{SAFETY_MESSAGE}</p>
    </section>
  );
}
