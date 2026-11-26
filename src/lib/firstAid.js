// Fixed first-aid content. Verbatim — do not edit wording without clinical review.

export const SAFETY_MESSAGE =
  'First-aid steps are temporary help while you wait for professional medical services. Always contact emergency medical services (108) — this guidance does not replace a doctor or an ambulance.';

export const FIRST_AID = {
  accident: {
    title: 'Road accident',
    steps: [
      'Call 108 for the ambulance right away.',
      'Check that you, the person, and the area are safe before you go closer.',
      'Keep the person still and check whether they are breathing normally.',
      'If trained and it is safe, press firmly on any heavy bleeding with a clean cloth.',
    ],
    doNots: ['Do not move the person unless the area is unsafe.', 'Do not give them anything to eat or drink.'],
  },
  cardiac: {
    title: 'Cardiac emergency',
    steps: [
      "Call 108 now and follow the dispatcher's instructions.",
      'Check whether the person is awake and breathing normally.',
      'If they are not breathing normally, start hands-only CPR if you know how.',
      'Ask someone to bring an AED if one is nearby, and use it if available.',
    ],
    doNots: [
      'Do not wait — start CPR immediately if the person is not breathing normally.',
      'Do not give the person water or any medicine.',
    ],
  },
  burns: {
    title: 'Fire or burn',
    steps: [
      'Call 108 for medical help.',
      'Move the person away from the heat source only if it is safe.',
      'Cool the burn with clean running water for 20 minutes.',
      'Cover the burn loosely with a clean, dry cloth.',
    ],
    doNots: [
      'Do not apply ice, creams, oils, or butter — these make the burn worse.',
      'Do not burst any blisters.',
    ],
  },
  unconscious: {
    title: 'Unconscious person',
    steps: [
      'Call 108 immediately.',
      'Check whether the person is responding and breathing normally.',
      'If they are not breathing normally, start CPR if you know how and use an AED if available.',
      'If they are breathing, turn them gently onto their side and keep watching their breathing.',
    ],
    doNots: [
      'Do not give food, drink, or medicine to an unconscious person.',
      'Do not leave the person alone.',
    ],
  },
};

export const GENERAL_FALLBACK = {
  title: 'General first aid',
  steps: [
    'Check the scene: Look for immediate danger to ensure it is safe to approach the person.',
    'Confirm responsiveness: Tap the person firmly on the shoulder to check if they are responsive.',
    'Note visible signs: Identify key signs of the emergency such as severe bleeding, difficulty breathing, or an allergic reaction to relay to emergency responders.',
    'Follow instructions: Follow this guidance precisely while waiting for nearby help to arrive.',
  ],
  doNots: [
    'Put yourself in danger: Never place yourself at risk to reach the individual.',
    'Move the person: Do not move the person unless they are in immediate danger from their physical surroundings.',
    'Administer oral substances: Do not give the person food, drink, or oral medication unless explicitly instructed to do so by a medical professional.',
  ],
};

const GUIDE_BY_TYPE = {
  Accident: 'accident',
  'Cardiac emergency': 'cardiac',
  Burns: 'burns',
  Burn: 'burns',
  'Unconscious Person': 'unconscious',
};

export function fixedGuideFor(emergencyType) {
  const key = GUIDE_BY_TYPE[emergencyType];
  return key ? FIRST_AID[key] : null;
}
