import { useEffect, useId, useState } from 'react';
import { ChevronRight, HandHeart, HeartPulse, ShieldCheck, Sparkles, Star, Users, X, Zap } from 'lucide-react';
import { Sheet, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatISTTime, parseServerTime } from '../../lib/time.js';

const DAY_PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

/** { day: '24', month: 'Nov' } in India time, for the big timeline dates. */
function dayParts(value) {
  const time = parseServerTime(value);
  if (time === null) return { day: '–', month: '' };
  const parts = Object.fromEntries(DAY_PARTS.formatToParts(new Date(time)).map((part) => [part.type, part.value]));
  return { day: parts.day, month: parts.month };
}
import { RoleBadge } from './roles.jsx';

const MILESTONE_ICONS = {
  first_response: HandHeart,
  took_the_lead: Star,
  quick_to_act: Zap,
  team_player: Users,
  steady_hands: ShieldCheck,
  lifeline: HeartPulse,
};

/** Loads a responder's private record. Shared by the teaser card and the pop-up. */
export function useImpact(responderId, refreshKey) {
  const [record, setRecord] = useState(null);
  useEffect(() => {
    if (!responderId) return undefined;
    let active = true;
    api(`/api/responders/${responderId}/record`)
      .then(({ record: data }) => active && setRecord(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [responderId, refreshKey]);
  return record;
}

function helpedSentence(count) {
  if (!count) return 'Your first response will show up here.';
  return `You've shown up for ${count} ${count === 1 ? 'person' : 'people'}.`;
}

/** A small, quiet entry point. The record itself only opens when asked for. */
export function ImpactTeaser({ record, onOpen, className = '' }) {
  const helped = record?.stats.responses ?? 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={`card group flex w-full items-center gap-3.5 rounded-[1.9rem] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-float ${className}`}
    >
      <span className="tile h-12 w-12 text-urgent-600">
        <HandHeart size={24} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-semibold leading-tight">Your impact</span>
        <span className="block text-sm text-ink-3">{record ? helpedSentence(helped) : 'See the people you have helped'}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
    </button>
  );
}

function Stat({ value, label }) {
  return (
    <div className="rounded-[1.4rem] bg-surface px-4 py-3.5 shadow-card">
      <p className="num-display text-4xl">{value}</p>
      <p className="mt-1.5 text-xs font-medium text-ink-3">{label}</p>
    </div>
  );
}

/**
 * A private thank-you, not a scoreboard: what you did, the milestones you've reached and your latest
 * responses. No points, levels or rankings, and nothing "locked" to chase.
 */
export function ImpactSheet({ open, onClose, record, name }) {
  const titleId = useId();
  const firstName = name?.replace(/^(dr\.?\s+)/i, '').split(/\s+/)[0];
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId} wide>
      <div className="relative overflow-hidden bg-subtle px-5 pb-5 pt-6 sm:px-7">
        <button type="button" onClick={onClose} className="icon-btn icon-btn-float absolute right-4 top-4" aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>
        <span className="relative flex h-14 w-14 items-center justify-center rounded-[1.2rem] bg-white text-urgent-600 shadow-card">
          <HandHeart size={28} aria-hidden="true" />
        </span>
        <h2 id={titleId} className="relative mt-4 text-3xl font-medium tracking-[-0.04em]">
          Thank you{firstName ? `, ${firstName}` : ''}
        </h2>
        <p className="relative mt-1 text-ink-2">
          {record ? helpedSentence(record.stats.responses) : 'Loading your record…'} Every response matters.
        </p>
        {record && (
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            <Stat value={record.stats.responses} label="Responses" />
            <Stat value={record.stats.primary} label="First on scene" />
            <Stat value={record.stats.resolved} label="Stayed till the end" />
          </div>
        )}
      </div>

      <div className="space-y-6 px-5 pb-7 pt-5 sm:px-7">
        {!record ? (
          <div className="flex items-center justify-center gap-2 py-6" role="status">
            <Spinner size={18} className="text-navy-700" />
            <span className="text-sm font-semibold">Loading…</span>
          </div>
        ) : (
          <>
            <section aria-labelledby={`${titleId}-milestones`}>
              <h3 id={`${titleId}-milestones`} className="section-title text-base">
                Milestones
              </h3>
              {record.milestones.length === 0 ? (
                <p className="mt-2 flex items-center gap-2 rounded-2xl bg-subtle p-3.5 text-sm text-ink-3">
                  <Sparkles size={16} aria-hidden="true" className="shrink-0 text-mint-700" />
                  Milestones appear here as you help people. There's nothing to chase.
                </p>
              ) : (
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {record.milestones.map((milestone) => {
                    const Icon = MILESTONE_ICONS[milestone.key] ?? Sparkles;
                    return (
                      <li key={milestone.key} className="flex items-center gap-3 rounded-[1.3rem] bg-sand-50 p-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sand-200 text-ink">
                          <Icon size={19} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">{milestone.name}</span>
                          <span className="block text-xs text-ink-3">{milestone.description}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby={`${titleId}-recent`}>
              <h3 id={`${titleId}-recent`} className="section-title text-base">
                Recent responses
              </h3>
              {record.recent.length === 0 ? (
                <p className="mt-2 rounded-2xl bg-subtle p-3.5 text-sm text-ink-3">When you accept an alert, it will be listed here.</p>
              ) : (
                <ol className="mt-3 space-y-3">
                  {record.recent.map((entry) => {
                    const Icon = emergencyTypeIcon(entry.emergency_type);
                    const { day, month } = dayParts(entry.at);
                    return (
                      <li key={entry.emergency_id} className="flex items-start gap-4">
                        <span className="w-12 shrink-0 pt-2 text-right">
                          <span className="block text-xs text-ink-3">{month}</span>
                          <span className="num-display block text-3xl">{day}</span>
                        </span>
                        <span className="flex min-w-0 flex-1 items-center gap-3 rounded-[1.3rem] bg-subtle p-3">
                          <span className={`tile h-10 w-10 bg-white ${entry.outcome === 'resolved' ? 'text-mint-700' : 'text-urgent-600'}`}>
                            <Icon size={18} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{emergencyTypeLabel(entry.emergency_type)}</span>
                            <span className="block text-xs text-ink-3 tnum">
                              {formatISTTime(entry.at)}
                              {entry.outcome === 'resolved' ? ' · Handled' : ''}
                            </span>
                          </span>
                          {entry.role && <RoleBadge role={entry.role} size="sm" short />}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <p className="text-center text-xs text-ink-3">Only you can see this.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
