import { Check } from 'lucide-react';
import { EMERGENCY_OPTIONS } from '../../lib/emergencyTypes.js';

export default function StepType({ headingRef, selected, onSelect }) {
  const main = EMERGENCY_OPTIONS.filter((option) => option.value !== 'Other');
  const other = EMERGENCY_OPTIONS.find((option) => option.value === 'Other');

  const tile = ({ value, label, hint, Icon, tint }, wide = false) => {
    const isSelected = selected === value;
    return (
      <button
        type="button"
        onClick={() => onSelect(value)}
        aria-pressed={isSelected}
        className={`relative flex h-full w-full rounded-[1.25rem] bg-surface p-4 text-left shadow-card ring-2 transition active:scale-[0.98] ${
          isSelected ? 'ring-navy-800' : 'ring-transparent hover:ring-line-strong'
        } ${wide ? 'flex-row items-center gap-4' : 'min-h-40 flex-col'}`}
      >
        <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${tint}`}>
          <Icon size={28} aria-hidden="true" />
        </span>
        <span className={wide ? 'flex-1' : 'mt-4 block'}>
          <span className="block text-base font-extrabold leading-tight">{label}</span>
          <span className="mt-1 block text-xs font-medium text-ink-3">{hint}</span>
        </span>
        {isSelected && (
          <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-navy-800 text-white" aria-hidden="true">
            <Check size={15} strokeWidth={3} />
          </span>
        )}
      </button>
    );
  };

  return (
    <section aria-labelledby="step-type-title" className="pt-4">
      <h1 id="step-type-title" ref={headingRef} tabIndex={-1} className="text-3xl outline-none">
        What happened?
      </h1>
      <p className="mt-1.5 text-ink-3">Tap one. You can add details later.</p>

      <ul className="mt-6 grid grid-cols-2 gap-3">
        {main.map((option) => (
          <li key={option.value}>{tile(option)}</li>
        ))}
        <li className="col-span-2">{tile(other, true)}</li>
      </ul>
    </section>
  );
}
