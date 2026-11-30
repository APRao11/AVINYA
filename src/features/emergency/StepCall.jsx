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
        className="relative mt-14 flex h-48 w-48 animate-float-slow items-center justify-center rounded-full text-white transition-transform active:scale-95"
      >
        <span className="absolute -inset-6 rounded-full bg-white/40 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.9)]" aria-hidden="true" />
        <span className="absolute -inset-12 rounded-full border border-white/80" aria-hidden="true" />
        <span className="absolute inset-0 animate-ping-slow rounded-full bg-urgent-500/20" aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_24%,#ff9a9c_0%,#f1484e_26%,#d72d34_58%,#9b141b_100%)] shadow-urgent"
        />
        <span aria-hidden="true" className="absolute inset-0 rounded-full shadow-[inset_0_-18px_36px_rgb(80_0_6/0.45),inset_0_10px_22px_rgb(255_255_255/0.22)]" />
        <span aria-hidden="true" className="absolute left-[19%] top-[9%] h-[24%] w-[38%] -rotate-[22deg] rounded-full bg-white/45 blur-[8px]" />
        <span className="relative flex flex-col items-center drop-shadow-[0_2px_6px_rgb(80_0_6/0.4)]">
          <Phone size={40} aria-hidden="true" strokeWidth={2} />
          <span className="num-display mt-1 text-5xl">108</span>
        </span>
      </a>
      <p className="mt-16 text-sm font-medium text-ink-3">Tap to call · free from any phone</p>

      <div className="card mt-6 flex w-full items-center gap-3 p-3 text-left">
        <span className="tile text-info-700">
          <Info size={20} aria-hidden="true" />
        </span>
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
