import { useEffect, useState } from 'react';
import { Ban, Droplet, HandHeart, HeartPulse, Phone, RefreshCw, ShieldAlert, Sparkles, Wind } from 'lucide-react';
import { CardRow, IconTile, MiniCard, Orbs } from '../../components/studio.jsx';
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

/** "Label: text" -> a short title and the rest; plain steps use their first few words as the title. */
function splitStep(text) {
  const split = text.indexOf(': ');
  if (split > 0 && split < 40) return { title: text.slice(0, split), body: text.slice(split + 2) };
  return { title: null, body: text };
}

function StepCard({ step, index }) {
  const Icon = iconFor(step);
  const { title, body } = splitStep(step);
  return (
    <MiniCard
      icon={Icon}
      meta={<span className="tnum">Step {index + 1}</span>}
      title={title ?? body}
      className="min-h-[13.5rem]"
      footer={
        <Orbs
          items={[
            { icon: Icon, tone: index % 2 ? 'sky' : 'sand' },
            { tone: index % 2 ? 'sand' : 'sky' },
          ]}
        />
      }
    >
      <span className="sr-only">Step {index + 1}: </span>
      {title ? <span className="leading-snug">{body}</span> : null}
    </MiniCard>
  );
}

function DoNotCard({ items }) {
  if (!items?.length) return null;
  return (
    <article className="flex h-full min-h-[13.5rem] flex-col rounded-[1.9rem] bg-sand-100 p-4">
      <div className="flex items-start justify-between">
        <IconTile icon={Ban} tone="white" />
        <span className="pt-1 text-sm text-ink-2">Avoid</span>
      </div>
      <p className="mt-5 text-lg font-medium leading-tight tracking-[-0.02em]">Please don't</p>
      <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-warn-700" />
            <span>{item.includes(': ') ? item.slice(item.indexOf(': ') + 2) : item}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function SkeletonCard() {
  return (
    <div className="card h-[13.5rem] rounded-[1.9rem] p-4" aria-hidden="true">
      <span className="block h-11 w-11 animate-pulse rounded-[0.95rem] bg-subtle" />
      <span className="mt-6 block h-5 w-3/4 animate-pulse rounded-full bg-subtle" />
      <span className="mt-2 block h-4 w-1/2 animate-pulse rounded-full bg-subtle" />
    </div>
  );
}

/**
 * "What to do now": first-aid steps as a row of cards you can swipe through, the do-nots as a sand card
 * at the end. Built-in guides for the four main emergencies; AI guidance (with an offline fallback) for "Other".
 */
export default function FirstAidGuidance({ emergencyId, emergencyType, description, className = '' }) {
  const fixed = fixedGuideFor(emergencyType);
  const isOther = emergencyType === 'Other';
  const ai = useAiGuidance(emergencyId, description, isOther && !fixed);

  let title = fixed?.title ?? 'Until help arrives';
  let note = null;
  let cards;
  if (fixed) {
    cards = [...fixed.steps.map((step, index) => <StepCard key={step} step={step} index={index} />), <DoNotCard key="dont" items={fixed.doNots} />];
  } else if (isOther && (ai.status === 'loading' || ai.status === 'idle')) {
    note = (
      <p className="flex items-center gap-2 text-sm text-ink-2" role="status">
        <Sparkles size={16} aria-hidden="true" className="text-info-700" />
        Getting guidance for what you described…
      </p>
    );
    cards = [0, 1, 2].map((key) => <SkeletonCard key={key} />);
  } else if (isOther && ai.status === 'ready') {
    title = ai.guidance.title || title;
    note = (
      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
        <span className="chip chip-info">
          <Sparkles size={13} aria-hidden="true" />
          AI-generated
        </span>
        {ai.guidance.disclaimer}
      </p>
    );
    cards = ai.guidance.steps.map((step, index) => <StepCard key={step} step={step} index={index} />);
  } else {
    // AI not configured, or it failed: show the closest built-in guide for what was described.
    const guide = isOther ? fallbackGuideFor(description) : fallbackGuideFor('');
    title = guide.title;
    if (isOther) {
      note = (
        <p className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
          Showing general steps for this situation.
          <button type="button" className="btn btn-light btn-sm" onClick={ai.retry}>
            <RefreshCw size={15} aria-hidden="true" />
            Try personalised
          </button>
        </p>
      );
    }
    cards = [...guide.steps.map((step, index) => <StepCard key={step} step={step} index={index} />), <DoNotCard key="dont" items={guide.doNots} />];
  }

  return (
    <div className={className}>
      <CardRow title={['What to', 'do now']} titleId="first-aid-title" action={<span className="hidden text-sm text-ink-3 sm:inline">{title}</span>}>
        {cards}
      </CardRow>
      {note && <div className="mt-1">{note}</div>}
      <p className="mt-3 max-w-2xl text-xs leading-relaxed text-ink-3">{SAFETY_MESSAGE}</p>
    </div>
  );
}
