import { useEffect, useId, useState } from 'react';
import { ChevronRight, HandHeart, HeartPulse, ShieldCheck, Sparkles, Star, Users, X, Zap } from 'lucide-react';
import { Sheet, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatIST } from '../../lib/time.js';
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
      className={`card group flex w-full items-center gap-3.5 rounded-[1.5rem] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-float ${className}`}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-[#ffe3e6] to-[#ffd0d5] text-urgent-600">
        <HandHeart size={24} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-bold leading-tight">Your impact</span>
        <span className="block text-sm text-ink-3">{record ? helpedSentence(helped) : 'See the people you have helped'}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
    </button>
  );
}

function Stat({ value, label }) {
  return (
    <div className="rounded-2xl bg-white/80 px-3 py-3 text-center ring-1 ring-line">
      <p className="font-display text-2xl font-bold leading-none tnum">{value}</p>
      <p className="mt-1 text-xs font-semibold text-ink-3">{label}</p>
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
      <div className="relative overflow-hidden bg-linear-to-br from-[#fff1f2] via-white to-mint-50 px-5 pb-5 pt-6 sm:px-7">
        <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-mint-100/70 blur-2xl" />
        <button type="button" onClick={onClose} className="icon-btn absolute right-3 top-3" aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>
        <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-urgent-600 shadow-card">
          <HandHeart size={28} aria-hidden="true" />
        </span>
        <h2 id={titleId} className="relative mt-3 text-2xl">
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
            <span className="text-sm font-bold">Loading…</span>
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
                      <li key={milestone.key} className="flex items-center gap-3 rounded-2xl bg-mint-50/70 p-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-mint-700 shadow-card">
                          <Icon size={19} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold leading-tight">{milestone.name}</span>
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
                <ul className="mt-1 divide-y divide-line">
                  {record.recent.map((entry) => {
                    const Icon = emergencyTypeIcon(entry.emergency_type);
                    return (
                      <li key={entry.emergency_id} className="flex items-center gap-3 py-2.5">
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${emergencyTypeTint(entry.emergency_type)}`}>
                          <Icon size={17} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">{emergencyTypeLabel(entry.emergency_type)}</span>
                          <span className="block text-xs text-ink-3 tnum">
                            {formatIST(entry.at)}
                            {entry.outcome === 'resolved' ? ' · Handled' : ''}
                          </span>
                        </span>
                        {entry.role && <RoleBadge role={entry.role} size="sm" short />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <p className="text-center text-xs text-ink-3">Only you can see this.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
