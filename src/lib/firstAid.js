// Fixed first-aid content for Accident / Cardiac / Burns / Unconscious: verbatim, do not edit wording
// without clinical review.
//
// GENERAL_FALLBACK and KEYWORD_GUIDES (below) are shown when AI guidance is not configured or could not be
// generated. They were rewritten on request and follow widely published first-aid practice, but they have
// NOT yet had clinical review. A doctor should sign them off before real-world use.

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
  title: 'Until help arrives',
  steps: [
    'Call 108: Say where you are and what happened, and stay on the line if you can.',
    'Stay safe: Do not go closer if there is traffic, fire, smoke, wires or a crowd that could hurt you.',
    'Check them: Tap their shoulder and ask loudly, "Can you hear me?" Look for normal breathing.',
    'Not breathing normally: Push hard and fast in the centre of the chest, about twice a second, until help arrives.',
    'Heavy bleeding: Press firmly on the wound with a clean cloth and keep pressing. Add more cloth if it soaks through.',
    'Stay with them: Keep them calm and still, and tell the responders what you saw.',
  ],
  doNots: [
    'Do not move them unless they are in immediate danger, such as fire or traffic.',
    'Do not give food, drink or medicine.',
    'Do not leave them alone.',
  ],
};

// Used for "Other" emergencies when AI guidance is unavailable. The first matching pattern wins.
export const KEYWORD_GUIDES = [
  {
    match: /chok|swallow|stuck in (the )?(throat|windpipe)|food stuck/i,
    title: 'Choking',
    steps: [
      'Call 108: Ask someone else to call while you help.',
      'Can they cough or speak? Encourage them to keep coughing. Stay beside them.',
      "Can't cough, speak or breathe: Lean them forward and give 5 firm back blows between the shoulder blades.",
      'Still blocked: Give 5 quick inward-and-upward thrusts just above the belly button. Repeat blows and thrusts.',
      'If they stop responding: Lay them down and start chest compressions.',
    ],
    doNots: ['Do not put your fingers into their mouth to search for the object.', 'Do not hit their back if they can cough.'],
  },
  {
    match: /seiz|fit|fits|convuls|epilep/i,
    title: 'Seizure',
    steps: [
      'Call 108: Especially if it lasts over 5 minutes, repeats, or they are hurt, pregnant or not waking up.',
      'Make space: Move hard or sharp things away. Put something soft under their head.',
      'Time it: Note when it started. Let it run its course.',
      'When it stops: Roll them onto their side and check their breathing.',
      'Stay with them: Speak calmly until they are fully awake.',
    ],
    doNots: ['Do not hold them down.', 'Do not put anything in their mouth.', 'Do not give food or drink until fully awake.'],
  },
  {
    match: /allerg|anaphyla|swell|hives|sting|stung/i,
    title: 'Severe allergic reaction',
    steps: [
      'Call 108: Swelling of the face or throat, or trouble breathing is an emergency.',
      'Auto-injector: If they carry one, help them use it on the outer thigh as the label shows.',
      'Position: Lay them flat with legs raised. If breathing is hard, let them sit up.',
      'Remove the trigger: Scrape off a visible sting. Take them away from the cause.',
      'Stay with them: Watch their breathing until help arrives.',
    ],
    doNots: ['Do not make them stand or walk.', 'Do not give food or drink.'],
  },
  {
    match: /bleed|blood|cut|gash|stab|wound|bullet|haemorrh|hemorrh/i,
    title: 'Heavy bleeding',
    steps: [
      'Call 108: Say that there is heavy bleeding.',
      'Press hard: Press directly on the wound with a clean cloth or clothing. Use your hand if you have nothing else.',
      'Keep pressing: Do not lift the cloth to look. Add more on top if it soaks through.',
      'Raise it: If it is an arm or leg and there is no obvious broken bone, raise the injured part.',
      'Keep them lying down and warm until help arrives.',
    ],
    doNots: ['Do not remove an object stuck in the wound.', 'Do not give food or drink.'],
  },
  {
    match: /breath|asthma|wheez|gasp|suffocat|can'?t breathe|cannot breathe/i,
    title: 'Difficulty breathing',
    steps: [
      'Call 108: Say that they are struggling to breathe.',
      'Sit them up: Let them lean forward in the position that feels easiest.',
      'Loosen tight clothing and get fresh air. Keep the crowd back.',
      'Inhaler: If they have their own, help them use it as the label shows.',
      'Keep them calm: Speak slowly and stay with them.',
    ],
    doNots: ['Do not lay them flat.', 'Do not give food or drink.'],
  },
  {
    match: /snake/i,
    title: 'Snake bite',
    steps: [
      'Call 108: Say that it is a snake bite. Do not wait for symptoms.',
      'Keep them calm and still: Moving makes venom spread faster.',
      'Keep the bitten limb still and level with the heart. Remove rings and tight items before it swells.',
      'Note the time of the bite and what the snake looked like if safe. Do not chase it.',
    ],
    doNots: ['Do not cut the bite, suck it, or tie it tightly.', 'Do not apply ice or herbs.', 'Do not let them walk.'],
  },
  {
    match: /dog|monkey|animal|rabies|bitten|\bbite\b/i,
    title: 'Animal bite',
    steps: [
      'Stay safe: Keep away from the animal.',
      'Wash the wound with soap and clean running water for 15 minutes.',
      'If it is bleeding, press on it with a clean cloth. Then cover it loosely.',
      'Get medical care soon. Animal bites need checking for rabies and tetanus.',
      'Call 108 if bleeding is heavy or the bite is on the face, neck or hands.',
    ],
    doNots: ['Do not close the wound tightly or apply chilli, oil or herbs.'],
  },
  {
    match: /fall|fell|height|roof|ladder|terrace|tree|collapse|head injur|neck|spine|back injur/i,
    title: 'Fall or serious injury',
    steps: [
      'Call 108: Say they fell and where they are hurt.',
      "Keep them still: Don't let them get up. Support their head and neck in the position found.",
      'Check breathing: If they stop breathing normally, lay them flat and begin chest compressions.',
      'Heavy bleeding: Press firmly with a clean cloth.',
      'Stay with them and keep them warm.',
    ],
    doNots: ['Do not move them unless there is fire, traffic or other danger.', 'Do not sit them up or give food or drink.'],
  },
  {
    match: /pregnan|labou?r|delivery|contraction|baby/i,
    title: 'Pregnancy emergency',
    steps: [
      'Call 108: Say that she is pregnant and how many weeks if you know.',
      'Let her lie on her left side, or sit in the position most comfortable for her.',
      'Note how often the pains come and if there is bleeding or her water has broken.',
      'If the baby is coming: Stay with her, keep her calm, and support the baby as it comes.',
    ],
    doNots: ['Do not pull on the baby.', 'Do not give food or drink.', 'Do not leave her alone.'],
  },
  {
    match: /poison|overdose|swallowed|drank|pesticide|chemical|gas|fumes/i,
    title: 'Poisoning or fumes',
    steps: [
      'Call 108: Say what they swallowed or breathed, if you know.',
      'Fumes or gas: Move them into fresh air if it is safe for you.',
      'Keep the container or packet to show the responders.',
      'If they are drowsy, lay them on their side and watch their breathing.',
    ],
    doNots: ['Do not make them vomit.', 'Do not give food, drink or any antidote.'],
  },
];

/** Offline fallback for an "Other" emergency, chosen by keywords in the bystander's description. */
export function fallbackGuideFor(description) {
  const text = typeof description === 'string' ? description : '';
  return KEYWORD_GUIDES.find((guide) => guide.match.test(text)) ?? GENERAL_FALLBACK;
}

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
