import { useEffect, useState } from 'react';
import { Ban, HeartHandshake, Phone, RefreshCw, Sparkles } from 'lucide-react';
import { Notice } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { fixedGuideFor, GENERAL_FALLBACK, SAFETY_MESSAGE } from '../../lib/firstAid.js';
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

/** Renders "Label: text" items with the label emphasised. */
function Item({ text }) {
  const split = text.indexOf(': ');
  if (split > 0 && split < 40) {
    return (
      <>
        <strong className="font-extrabold text-ink">{text.slice(0, split)}:</strong> {text.slice(split + 2)}
      </>
    );
  }
  return text;
}

function Steps({ steps }) {
  return (
    <ol className="relative space-y-4">
      {steps.map((step, index) => (
        <li key={step} className="relative flex gap-3.5">
          {index < steps.length - 1 && (
            <span className="absolute left-[15px] top-9 h-[calc(100%-1.25rem)] w-0.5 rounded-full bg-navy-100" aria-hidden="true" />
          )}
          <span
            aria-hidden="true"
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-800 text-sm font-extrabold text-white tnum"
          >
            {index + 1}
          </span>
          <p className="pt-1 font-medium leading-snug text-ink">
            <span className="sr-only">Step {index + 1}: </span>
            <Item text={step} />
          </p>
        </li>
      ))}
    </ol>
  );
}

function DoNots({ items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-5 rounded-2xl bg-warn-50 p-4">
      <p className="mb-2.5 text-sm font-extrabold uppercase tracking-wide text-warn-700">Do not</p>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5 text-sm">
            <Ban size={18} aria-hidden="true" className="mt-px shrink-0 text-warn-700" />
            <span className="text-ink-2">
              <Item text={item} />
            </span>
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
        <p className="mb-4 flex items-center gap-2 text-sm font-bold text-ink-3">
          <Sparkles size={17} aria-hidden="true" className="text-mint-700" />
          Getting guidance for what you described…
        </p>
        <div className="space-y-4" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex gap-3.5">
              <span className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-navy-50" />
              <span className="h-5 flex-1 animate-pulse rounded-full bg-navy-50" />
            </div>
          ))}
        </div>
      </div>
    );
  } else if (isOther && ai.status === 'ready') {
    body = (
      <>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h3 className="text-base">{ai.guidance.title}</h3>
          <span className="chip chip-info">
            <Sparkles size={13} aria-hidden="true" />
            AI-generated
          </span>
        </div>
        <Steps steps={ai.guidance.steps} />
        <p className="mt-4 rounded-xl bg-subtle p-3 text-xs font-medium text-ink-3">{ai.guidance.disclaimer}</p>
      </>
    );
  } else {
    body = (
      <>
        {isOther && (
          <Notice
            tone="warn"
            title="We couldn't get tailored guidance"
            className="mb-5"
            action={
              <button type="button" className="btn btn-light btn-sm" onClick={ai.retry}>
                <RefreshCw size={15} aria-hidden="true" />
                Try again
              </button>
            }
          >
            Follow the 108 operator's instructions and these general steps.
          </Notice>
        )}
        <Steps steps={GENERAL_FALLBACK.steps} />
        <DoNots items={GENERAL_FALLBACK.doNots} />
      </>
    );
  }

  return (
    <section aria-labelledby="first-aid-title" className="card p-5">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-mint-700">
          <HeartHandshake size={22} aria-hidden="true" />
        </span>
        <div>
          <h2 id="first-aid-title" className="text-lg">
            What to do now
          </h2>
          <p className="text-xs font-semibold text-ink-3">Until help arrives</p>
        </div>
      </div>
      {body}
      <p className="mt-5 text-xs leading-relaxed text-ink-3">{SAFETY_MESSAGE}</p>
      <a href="tel:108" className="btn btn-urgent-soft btn-block mt-4">
        <Phone size={19} aria-hidden="true" />
        Call 108
      </a>
    </section>
  );
}
