import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Camera, CircleHelp, ListChecks, MapPin, Phone, Send, ShieldCheck, Stethoscope } from 'lucide-react';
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
      <div className="px-5 pb-6 pt-4 sm:px-7 sm:pt-7">
        <div className="flex items-center justify-between gap-3">
          <h2 id="help-title" className="text-2xl">
            Help
          </h2>
          <button type="button" className="btn btn-soft btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="mt-4 flex items-center gap-4 rounded-2xl bg-urgent-50 p-4">
          <div className="flex-1">
            <p className="font-extrabold text-urgent-700">Immediate emergency? Call 108 first.</p>
            <p className="mt-0.5 text-sm text-ink-2">AVINYA supports emergency services. It never replaces them.</p>
          </div>
          <a href="tel:108" className="btn btn-urgent shrink-0">
            <Phone size={18} aria-hidden="true" />
            Call 108
          </a>
        </div>

        <section className="mt-6" aria-labelledby="help-send">
          <h3 id="help-send" className="section-title">
            How it works
          </h3>
          <ol className="mt-3 space-y-3">
            {SEND_STEPS.map(({ icon: Icon, text }, index) => (
              <li key={text} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-50 text-navy-800">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <p className="pt-1.5 text-ink-2">
                  <span className="sr-only">Step {index + 1}: </span>
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <section className="rounded-2xl bg-subtle p-4" aria-labelledby="help-responder">
            <Stethoscope size={22} aria-hidden="true" className="text-mint-700" />
            <h3 id="help-responder" className="mt-2 font-extrabold">
              Becoming a responder
            </h3>
            <p className="mt-1 text-sm text-ink-2">
              Doctors, medical students and trained volunteers register with an ID and a verification document. An admin
              must approve you before you can go online.
            </p>
          </section>
          <section className="rounded-2xl bg-subtle p-4" aria-labelledby="help-admin">
            <ShieldCheck size={22} aria-hidden="true" className="text-mint-700" />
            <h3 id="help-admin" className="mt-2 font-extrabold">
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
