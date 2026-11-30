import { Check } from 'lucide-react';
import { EMERGENCY_OPTIONS } from '../../lib/emergencyTypes.js';
import StepLayout from './StepLayout.jsx';

export default function StepType({ headingRef, selected, onSelect }) {
  return (
    <StepLayout
      step={2}
      stepLabel="What happened"
      title={['What', 'happened?']}
      subtitle="Tap one. You can add details later."
      headingRef={headingRef}
      titleId="step-type-title"
    >
      <ul aria-labelledby="step-type-title" className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {EMERGENCY_OPTIONS.map(({ value, label, hint, Icon, tint }) => {
          const isSelected = selected === value;
          return (
            <li key={value}>
              <button
                type="button"
                onClick={() => onSelect(value)}
                aria-pressed={isSelected}
                className={`card group relative flex h-full min-h-[12.5rem] w-full flex-col rounded-[1.9rem] p-4 text-left transition duration-200 hover:-translate-y-1 hover:shadow-float active:scale-[0.98] ${
                  isSelected ? 'ring-2 ring-ink' : ''
                }`}
              >
                <span className="flex items-start justify-between">
                  <span className={`flex h-14 w-14 items-center justify-center rounded-[1.15rem] ${tint}`}>
                    <Icon size={26} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  {isSelected ? (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sand-200 text-ink" aria-hidden="true">
                      <Check size={16} strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="h-8 w-8 rounded-full border border-line-strong transition group-hover:border-ink-3" aria-hidden="true" />
                  )}
                </span>
                <span className="mt-auto block pt-6 text-xl font-medium leading-[1.1] tracking-[-0.03em] text-ink">{label}</span>
                <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </StepLayout>
  );
}
