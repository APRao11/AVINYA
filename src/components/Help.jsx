import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Camera, CircleHelp, ListChecks, MapPin, Phone, Send, ShieldCheck, Stethoscope, X } from 'lucide-react';
import { Sheet } from './ui.jsx';

const HelpContext = createContext({ openHelp() {}, closeHelp() {} });

export function HelpProvider({ children }) {
  const [open, setOpen] = useState(false);
  const openHelp = useCallback(() => setOpen(true), []);
  const closeHelp = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ openHelp, closeHelp }), [openHelp, closeHelp]);
  return (
    <HelpContext.Provider value={value}>
      {children}
      <HelpSheet open={open} onClose={closeHelp} />
    </HelpContext.Provider>
  );
}

export const useHelp = () => useContext(HelpContext);

export function HelpIconButton({ className = '' }) {
  const { openHelp } = useHelp();
  return (
    <button type="button" className={`icon-btn ${className}`} onClick={openHelp} aria-haspopup="dialog" aria-label="Help">
      <CircleHelp size={22} aria-hidden="true" />
    </button>
  );
}

const SEND_STEPS = [
  { icon: ListChecks, text: 'Choose what happened.' },
  { icon: Camera, text: 'Take a live photo of the scene. It is time-stamped, and only verified responders for this alert can see it.' },
  { icon: MapPin, text: 'Allow your location so responders can find you.' },
  { icon: Send, text: 'Send. Verified responders nearby are alerted at once. No sign-up needed.' },
];

function HelpSheet({ open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} labelledBy="help-title" wide>
      <div className="px-5 pb-6 pt-5 sm:px-7 sm:pt-7">
        <div className="flex items-start justify-between gap-3">
          <h2 id="help-title" className="text-[2.4rem] font-medium leading-[0.98] tracking-[-0.05em] sm:text-5xl">
            <span className="block">How AVINYA</span>
            <span className="block">works</span>
          </h2>
          <button type="button" className="icon-btn icon-btn-float" onClick={onClose} aria-label="Close help">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="glass-dark relative mt-6 flex items-center gap-4 overflow-hidden rounded-[1.75rem] p-4">
          <span aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-urgent-500/30 blur-3xl" />
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem] bg-white text-urgent-600">
            <Phone size={22} aria-hidden="true" />
          </span>
          <div className="relative flex-1">
            <p className="font-medium">Immediate emergency? Call 108 first.</p>
            <p className="mt-0.5 text-sm text-white/65">AVINYA supports emergency services. It never replaces them.</p>
          </div>
          <a href="tel:108" className="btn btn-urgent relative shrink-0">
            Call 108
          </a>
        </div>

        <section className="mt-7" aria-labelledby="help-send">
          <h3 id="help-send" className="text-xl font-medium tracking-[-0.03em]">
            Sending an alert
          </h3>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2">
            {SEND_STEPS.map(({ icon: Icon, text }, index) => (
              <li key={text} className="rounded-[1.6rem] bg-subtle p-4">
                <div className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[0.95rem] bg-white text-urgent-600">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="num-display text-3xl text-ink-3">{index + 1}</span>
                </div>
                <p className="mt-4 text-sm text-ink-2">
                  <span className="sr-only">Step {index + 1}: </span>
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <section className="rounded-[1.6rem] bg-sand-100 p-4" aria-labelledby="help-responder">
            <span className="flex h-11 w-11 items-center justify-center rounded-[0.95rem] bg-white text-ink">
              <Stethoscope size={20} aria-hidden="true" />
            </span>
            <h3 id="help-responder" className="mt-4 font-medium">
              Becoming a responder
            </h3>
            <p className="mt-1 text-sm text-ink-2">
              Doctors, medical students and trained volunteers register with an ID and a verification document. An admin
              must approve you before you can go online.
            </p>
          </section>
          <section className="rounded-[1.6rem] bg-sky-100 p-4" aria-labelledby="help-admin">
            <span className="flex h-11 w-11 items-center justify-center rounded-[0.95rem] bg-white text-ink">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <h3 id="help-admin" className="mt-4 font-medium">
              Admin review
            </h3>
            <p className="mt-1 text-sm text-ink-2">
              Admins check each registration and document, then Verify or Reject. Decisions are final in this prototype.
            </p>
          </section>
        </div>
      </div>
    </Sheet>
  );
}
