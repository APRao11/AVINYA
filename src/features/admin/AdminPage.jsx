import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Ban, Building2, Clock3, FileText, GraduationCap, IdCard, Inbox, Mail, Phone, RefreshCw, ShieldAlert } from 'lucide-react';
import AppShell, { TopBar } from '../../components/AppShell.jsx';
import { Avatar, ConfirmSheet, EmptyState, Notice, Snackbar, Spinner, useSnackbar } from '../../components/ui.jsx';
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
    <div className="flex items-start gap-2.5 text-sm">
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

function ApplicantCard({ responder, onDecide }) {
  const pending = responder.verification_status === 'pending';
  return (
    <article className="card flex w-full flex-col p-5" aria-labelledby={`applicant-${responder.id}`}>
      <div className="flex items-start gap-3">
        <Avatar name={responder.name} size={48} />
        <div className="min-w-0 flex-1">
          <h3 id={`applicant-${responder.id}`} className="truncate text-base">
            {responder.name}
          </h3>
          <p className="text-sm text-ink-3">{responder.role}</p>
        </div>
        <StatusChip status={responder.verification_status} />
      </div>

      <div className="mt-4 space-y-2">
        <Row icon={GraduationCap} label="Qualification">
          <strong>{responder.qualification}</strong>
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
          className="mt-4 flex items-center gap-3 rounded-2xl bg-subtle p-3 no-underline hover:bg-navy-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-info-50 text-info-700">
            <FileText size={20} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{responder.document_filename || 'Verification document'}</span>
            <span className="block text-xs font-semibold text-info-700">Download to review</span>
          </span>
          <span className="sr-only">(download verification document for {responder.name})</span>
        </a>
      ) : (
        <p className="mt-4 rounded-2xl bg-subtle p-3 text-sm text-ink-3">No document</p>
      )}

      <div className="mt-auto pt-4">
        {pending ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className="btn btn-light" onClick={() => onDecide(responder, 'reject')}>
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
    <button type="button" className="icon-btn" onClick={load} disabled={state === 'loading' || state === 'refreshing'} aria-label="Refresh list">
      <RefreshCw size={20} aria-hidden="true" className={state === 'refreshing' ? 'animate-spin' : ''} />
    </button>
  );

  return (
    <AppShell pageTitle="Admin review · AVINYA" topBar={<TopBar title="Verification" actions={refreshButton} />}>
      <div className="mx-auto max-w-6xl px-4">
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-info-50 p-3.5 text-sm text-ink-2">
          <ShieldAlert size={19} aria-hidden="true" className="mt-px shrink-0 text-info-700" />
          <p>Only verified responders can go online and see alerts. Decisions are final in this prototype, and admin access has no sign-in yet.</p>
        </div>

        <div role="group" aria-label="Filter by status" className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
          {FILTERS.map((item) => {
            const selected = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(item.key)}
                className={`btn btn-sm shrink-0 ${selected ? 'btn-dark' : 'btn-light'}`}
              >
                {item.label}
                <span className={`rounded-full px-1.5 text-xs leading-5 tnum ${selected ? 'bg-white/15' : 'bg-navy-50'}`}>{counts[item.key] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {state === 'loading' ? (
          <div className="flex items-center justify-center gap-3 py-16" role="status">
            <Spinner size={24} className="text-navy-700" />
            <span className="font-semibold">Loading registrations…</span>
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
          <div className="card">
            <EmptyState icon={Inbox} title={filter === 'pending' ? 'All caught up' : 'Nothing here'}>
              {filter === 'pending' ? 'New responder registrations will appear here for review.' : 'No responders match this filter.'}
            </EmptyState>
          </div>
        ) : (
          <ul className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((responder) => (
              <li key={responder.id} className="flex">
                <div className="flex w-full">
                  <ApplicantCard responder={responder} onDecide={(target, decision) => setPendingDecision({ responder: target, decision })} />
                </div>
              </li>
            ))}
          </ul>
        )}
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
