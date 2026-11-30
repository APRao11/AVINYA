import { ArrowRight, Info, Phone } from 'lucide-react';
import { IconTile, Stage } from '../../components/studio.jsx';
import { BottomBar } from '../../components/ui.jsx';
import StepLayout from './StepLayout.jsx';

export default function StepCall({ headingRef, onContinue }) {
  return (
    <StepLayout
      step={1}
      stepLabel="Call 108"
      title={['First,', 'call 108']}
      subtitle="The ambulance is the most important help. Come back here after you call."
      headingRef={headingRef}
      titleId="step-call-title"
    >
      <section aria-labelledby="step-call-title" className="flex flex-col items-center">
        <Stage pulse className="mt-4 w-full max-w-md pb-6">
          <a
            href="tel:108"
            aria-label="Call 108 now"
            className="relative mb-10 flex h-52 w-52 animate-float-slow items-center justify-center rounded-full text-white transition-transform active:scale-95"
          >
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_24%,#ff9a9c_0%,#f1484e_26%,#d72d34_58%,#9b141b_100%)] shadow-urgent"
            />
            <span aria-hidden="true" className="absolute inset-0 rounded-full shadow-[inset_0_-18px_36px_rgb(80_0_6/0.45),inset_0_10px_22px_rgb(255_255_255/0.22)]" />
            <span aria-hidden="true" className="absolute left-[19%] top-[9%] h-[24%] w-[38%] -rotate-[22deg] rounded-full bg-white/45 blur-[8px]" />
            <span className="relative flex flex-col items-center drop-shadow-[0_2px_6px_rgb(80_0_6/0.4)]">
              <Phone size={40} aria-hidden="true" strokeWidth={2} />
              <span className="num-display mt-1 text-6xl">108</span>
            </span>
          </a>
        </Stage>
        <p className="text-sm text-ink-3">Tap to call · free from any phone</p>

        <div className="card mt-6 flex w-full max-w-lg items-center gap-3 rounded-[1.6rem] p-3">
          <IconTile icon={Info} tone="sky" />
          <p className="text-sm text-ink-2">We can't tell whether your call connected. Keep trying 108 if it didn't go through.</p>
        </div>
      </section>

      <BottomBar>
        <button type="button" className="btn btn-dark btn-lg btn-block" onClick={onContinue}>
          Continue to alert responders
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </BottomBar>
    </StepLayout>
  );
}
