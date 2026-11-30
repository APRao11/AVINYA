import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Ban, Building2, Clock3, FileText, GraduationCap, IdCard, Inbox, Mail, Phone, RefreshCw, ShieldAlert } from 'lucide-react';
import AppShell, { TopBar } from '../../components/AppShell.jsx';
import { BigStat, StackTitle } from '../../components/studio.jsx';
import { Avatar, ConfirmSheet, Notice, Snackbar, Spinner, useSnackbar } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { formatIST } from '../../lib/time.js';

const FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

const STATUS_CHIPS = {
  pending: { className: 'chip-warn', icon: Clock3, label: 'Pending' },
  verified: { className: 'chip-mint', icon: BadgeCheck, label: 'Verified' },
  rejected: { className: 'chip-neutral', icon: Ban, label: 'Rejected' },
};

function StatusChip({ status }) {
  const chip = STATUS_CHIPS[status] ?? STATUS_CHIPS.pending;
  const Icon = chip.icon;
  return (
    <span className={`chip ${chip.className}`}>
      <Icon size={13} aria-hidden="true" />
      {chip.label}
    </span>
  );
}

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.8rem] bg-subtle text-ink-2">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-ink-3">{label}</span>
        <span className="block break-words text-ink">{children}</span>
      </span>
    </div>
  );
}

function ApplicantCard({ responder, onDecide }) {
  const pending = responder.verification_status === 'pending';
  return (
    <article className="card flex w-full flex-col rounded-[2rem] p-4 sm:p-5" aria-labelledby={`applicant-${responder.id}`}>
      <div className="flex items-start justify-between gap-3">
        <Avatar name={responder.name} size={52} className="rounded-[1.1rem]!" />
        <StatusChip status={responder.verification_status} />
      </div>
      <h3 id={`applicant-${responder.id}`} className="mt-5 text-2xl font-medium leading-[1.05] tracking-[-0.035em]">
        {responder.name}
      </h3>
      <p className="mt-1 text-sm text-ink-3">{responder.role}</p>

      <div className="mt-5 space-y-2.5">
        <Row icon={GraduationCap} label="Qualification">
          {responder.qualification}
        </Row>
        <Row icon={Building2} label="Institution">
          {responder.institution}
        </Row>
        <Row icon={IdCard} label="ID">
          <span className="tnum">{responder.identity_id}</span>
        </Row>
        <Row icon={Phone} label="Phone">
          <span className="tnum">{responder.phone}</span>
        </Row>
        <Row icon={Mail} label="Email">
          {responder.email}
        </Row>
      </div>

      {responder.has_document ? (
        <a
          href={`/api/responders/${responder.id}/document`}
          download={responder.document_filename || true}
          className="mt-5 flex items-center gap-3 rounded-[1.4rem] bg-sand-100 p-3 no-underline transition hover:bg-sand-200"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.95rem] bg-white text-urgent-600">
            <FileText size={20} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">{responder.document_filename || 'Verification document'}</span>
            <span className="block text-xs text-ink-2">Download to review</span>
          </span>
          <span className="sr-only">(download verification document for {responder.name})</span>
        </a>
      ) : (
        <p className="mt-5 rounded-[1.4rem] bg-subtle p-3 text-sm text-ink-3">No document</p>
      )}

      <div className="mt-auto pt-5">
        {pending ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className="btn btn-soft" onClick={() => onDecide(responder, 'reject')}>
              <Ban size={17} aria-hidden="true" />
              Reject
            </button>
            <button type="button" className="btn btn-dark" onClick={() => onDecide(responder, 'verify')}>
              <BadgeCheck size={17} aria-hidden="true" />
              Verify
            </button>
          </div>
        ) : (
          responder.created_at && <p className="text-xs text-ink-3 tnum">Registered {formatIST(responder.created_at)} · reviewed</p>
        )}
      </div>
    </article>
  );
}

export default function AdminPage() {
  const [responders, setResponders] = useState([]);
  const [state, setState] = useState('loading');
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [pendingDecision, setPendingDecision] = useState(null);
  const [deciding, setDeciding] = useState(false);
  const { snack, show: notify, hide: hideSnack } = useSnackbar();

  const load = useCallback(async () => {
    setState((current) => (current === 'ready' ? 'refreshing' : 'loading'));
    try {
      const data = await api('/api/responders');
      setResponders(data.responders);
      setState('ready');
      setError(null);
    } catch (loadError) {
      setError(loadError.message);
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const tally = { pending: 0, verified: 0, rejected: 0, all: responders.length };
    for (const responder of responders) tally[responder.verification_status] = (tally[responder.verification_status] ?? 0) + 1;
    return tally;
  }, [responders]);

  const visible = filter === 'all' ? responders : responders.filter((responder) => responder.verification_status === filter);

  async function decide() {
    if (!pendingDecision) return;
    const { responder, decision } = pendingDecision;
    setDeciding(true);
    try {
      const data = await api(`/api/responders/${responder.id}/verification`, { method: 'PATCH', body: { decision } });
      notify('ok', data.message);
    } catch (decisionError) {
      notify('error', decisionError.message);
    } finally {
      setDeciding(false);
      setPendingDecision(null);
      load();
    }
  }

  const refreshButton = (
    <button type="button" className="icon-btn icon-btn-float" onClick={load} disabled={state === 'loading' || state === 'refreshing'} aria-label="Refresh list">
      <RefreshCw size={19} aria-hidden="true" className={state === 'refreshing' ? 'animate-spin' : ''} />
    </button>
  );

  return (
    <AppShell pageTitle="Admin review · AVINYA" topBar={<TopBar logo actions={refreshButton} />}>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-10 pt-2 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <StackTitle lines={['Verify', 'responders']} as="h1" size="xl" />
          <BigStat value={counts.pending} label={counts.pending === 1 ? 'Waiting for review' : 'Waiting for review'} className="mt-9" />

          <div role="group" aria-label="Filter by status" className="no-scrollbar -mx-4 mt-9 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
            {FILTERS.map((item) => {
              const selected = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(item.key)}
                  className={`flex shrink-0 items-center justify-between gap-4 rounded-[1.1rem] px-4 py-3 text-sm font-medium transition lg:w-full ${
                    selected ? 'bg-sand-200 text-ink' : 'bg-surface text-ink-2 shadow-card hover:shadow-float'
                  }`}
                >
                  {item.label}
                  <span className="num-display text-xl">{counts[item.key] ?? 0}</span>
                </button>
              );
            })}
          </div>

          <p className="mt-6 flex items-start gap-2.5 text-xs text-ink-3">
            <ShieldAlert size={16} aria-hidden="true" className="mt-px shrink-0" />
            Only verified responders can go online and see alerts. Decisions are final in this prototype, and admin access has no sign-in yet.
          </p>
        </div>

        <div className="min-w-0">
          {state === 'loading' ? (
            <div className="flex items-center gap-3 py-16" role="status">
              <Spinner size={22} className="text-ink-2" />
              <span className="font-medium">Loading registrations…</span>
            </div>
          ) : state === 'error' ? (
            <Notice
              tone="error"
              title="We couldn't load registrations"
              action={
                <button type="button" className="btn btn-light btn-sm" onClick={load}>
                  Try again
                </button>
              }
            >
              {error}
            </Notice>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-start gap-6 rounded-[2.5rem] bg-white/55 p-8 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.9)] backdrop-blur-xl">
              <span className="flex h-14 w-14 items-center justify-center rounded-[1.15rem] bg-white text-ink-2 shadow-card">
                <Inbox size={24} aria-hidden="true" />
              </span>
              <StackTitle lines={filter === 'pending' ? ['All', 'caught up'] : ['Nothing', 'here']} size="md" />
              <p className="text-ink-2">
                {filter === 'pending' ? 'New responder registrations will appear here for review.' : 'No responders match this filter.'}
              </p>
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {visible.map((responder) => (
                <li key={responder.id} className="flex">
                  <ApplicantCard responder={responder} onDecide={(target, decision) => setPendingDecision({ responder: target, decision })} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Snackbar snack={snack} onClose={hideSnack} />

      <ConfirmSheet
        open={Boolean(pendingDecision)}
        icon={pendingDecision?.decision === 'verify' ? BadgeCheck : Ban}
        tone={pendingDecision?.decision === 'verify' ? 'mint' : 'warn'}
        title={pendingDecision?.decision === 'verify' ? `Verify ${pendingDecision?.responder.name}?` : `Reject ${pendingDecision?.responder.name ?? ''}?`}
        confirmLabel={pendingDecision?.decision === 'verify' ? 'Verify responder' : 'Reject registration'}
        busy={deciding}
        onConfirm={decide}
        onCancel={() => setPendingDecision(null)}
      >
        {pendingDecision?.decision === 'verify' ? (
          <p>They'll be able to go online, receive emergency alerts and see scene photos. This decision is final.</p>
        ) : (
          <p>They won't be able to go online or receive alerts. This decision is final.</p>
        )}
      </ConfirmSheet>
    </AppShell>
  );
}
