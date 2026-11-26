import { Bandage, CarFront, CircleHelp, Droplets, Flame, HeartPulse, PersonStanding, Wind } from 'lucide-react';

/** Options shown to bystanders (label → stored value). Each has its own tint for quick recognition. */
export const EMERGENCY_OPTIONS = [
  { value: 'Accident', label: 'Road Accident', hint: 'Crash or fall on the road', Icon: CarFront, tint: 'bg-amber-100 text-amber-800' },
  { value: 'Cardiac emergency', label: 'Cardiac Emergency', hint: 'Chest pain or collapse', Icon: HeartPulse, tint: 'bg-rose-100 text-rose-700' },
  { value: 'Burns', label: 'Fire / Burn', hint: 'Fire, heat or chemicals', Icon: Flame, tint: 'bg-orange-100 text-orange-800' },
  { value: 'Unconscious Person', label: 'Unconscious Person', hint: 'Not responding, fainted', Icon: PersonStanding, tint: 'bg-sky-100 text-sky-800' },
  { value: 'Other', label: 'Other', hint: "You'll describe it after sending", Icon: CircleHelp, tint: 'bg-slate-100 text-slate-700' },
];

const EXTRA_TYPES = {
  'Breathing problem': { label: 'Breathing Problem', Icon: Wind, tint: 'bg-sky-100 text-sky-800' },
  Injury: { label: 'Injury', Icon: Bandage, tint: 'bg-amber-100 text-amber-800' },
  Bleeding: { label: 'Bleeding', Icon: Droplets, tint: 'bg-rose-100 text-rose-700' },
};

const find = (value) => EMERGENCY_OPTIONS.find((option) => option.value === value) ?? EXTRA_TYPES[value];

export function emergencyTypeLabel(value) {
  return find(value)?.label ?? value ?? 'Emergency';
}

export function emergencyTypeIcon(value) {
  return find(value)?.Icon ?? CircleHelp;
}

export function emergencyTypeTint(value) {
  return find(value)?.tint ?? 'bg-slate-100 text-slate-700';
}
