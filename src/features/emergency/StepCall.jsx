import { ArrowRight, Info, Phone } from 'lucide-react';
import { BottomBar } from '../../components/ui.jsx';

export default function StepCall({ headingRef, onContinue }) {
  return (
    <section aria-labelledby="step-call-title" className="flex flex-col items-center pt-6 text-center">
      <h1 id="step-call-title" ref={headingRef} tabIndex={-1} className="text-3xl outline-none">
        First, call 108
      </h1>
      <p className="mt-2 max-w-sm text-ink-3">The ambulance is the most important help. Come back here after you call.</p>

      <a
        href="tel:108"
        aria-label="Call 108 now"
        className="relative mt-12 flex h-44 w-44 items-center justify-center rounded-full bg-urgent-600 text-white shadow-urgent transition-transform active:scale-95"
      >
        <span className="absolute inset-0 animate-ping-slow rounded-full bg-urgent-500/30" aria-hidden="true" />
        <span className="absolute -inset-5 rounded-full border-2 border-urgent-100" aria-hidden="true" />
        <span className="absolute -inset-10 rounded-full border border-urgent-50" aria-hidden="true" />
        <span className="relative flex flex-col items-center">
          <Phone size={44} aria-hidden="true" strokeWidth={2.2} />
          <span className="mt-1.5 text-3xl font-extrabold tracking-wide tnum">108</span>
        </span>
      </a>
      <p className="mt-12 text-sm font-semibold text-ink-3">Tap to call · free from any phone</p>

      <div className="card mt-6 flex w-full gap-3 p-4 text-left">
        <Info size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-info-700" />
        <p className="text-sm text-ink-2">We can't tell whether your call connected. Keep trying 108 if it didn't go through.</p>
      </div>

      <BottomBar>
        <button type="button" className="btn btn-dark btn-lg btn-block" onClick={onContinue}>
          Continue to alert responders
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </BottomBar>
    </section>
  );
}
