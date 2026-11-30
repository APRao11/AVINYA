import { BigStat, StackTitle } from '../../components/studio.jsx';

/**
 * Shared frame for the alert steps: a big light title, a huge thin step number and a short hint on the
 * left; the step itself on the right. Stacks on phones.
 */
export default function StepLayout({ step, total = 4, stepLabel, title, subtitle, headingRef, titleId, children, aside }) {
  return (
    <div className="grid gap-8 pt-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-14 lg:pt-8">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <StackTitle lines={title} as="h1" id={titleId} headingRef={headingRef} size="xl" />
        {subtitle && <p className="mt-4 max-w-xs text-ink-2">{subtitle}</p>}
        {step && <BigStat value={step} unit={`/${total}`} label={stepLabel} className="mt-8 hidden lg:block" />}
        {aside && <div className="mt-8 hidden lg:block">{aside}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
