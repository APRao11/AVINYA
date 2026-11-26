// Matching and lifecycle rules. These values are part of the product contract; do not tune casually.
export const INITIAL_RADIUS_KM = 1.0;
export const EXPANDED_RADIUS_KM = 2.0;
export const RADIUS_EXPANSION_MS = 30 * 1000;
export const LOCATION_FRESHNESS_MS = 15 * 60 * 1000;
export const PRIMARY_REPLACEMENT_THRESHOLD_MINUTES = 1;
export const ETA_METHOD = 'straight_line_distance_estimate';
export const UNRESOLVED_TTL_MS = 30 * 60 * 1000;
export const RESOLVED_TTL_MS = 15 * 60 * 1000;
export const RESOLVED_VISIBLE_MS = 2 * 60 * 1000;
export const EARTH_RADIUS_KM = 6371;

export const MAX_DESCRIPTION_LENGTH = 240;
export const MIN_OTHER_DESCRIPTION_LENGTH = 3;
export const MAX_SCENE_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const JSON_BODY_LIMIT = '20mb';
export const MAX_AI_DESCRIPTION_LENGTH = 1000;
export const AI_TIMEOUT_MS = 30 * 1000;

export const EMERGENCY_TYPES = [
  'Accident',
  'Cardiac emergency',
  'Burns',
  'Unconscious Person',
  'Other',
  'Breathing problem',
  'Injury',
  'Bleeding',
];

export const STATUS = {
  ALERT_CREATED: 'Alert created',
  SEARCHING: 'Searching for nearby responders',
  EXPANDING: 'Expanding search to 2 km',
  RESPONDER_FOUND: 'Responder found',
  PRIMARY_SELECTED: 'Primary responder selected',
  HELP_ON_THE_WAY: 'Help on the way',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  RESOLVED: 'resolved',
};

export const ALLOWED_STATUSES = Object.values(STATUS);

// Radius expansion never applies once an emergency reaches one of these states.
export const NON_EXPANDABLE_STATUSES = [STATUS.ACCEPTED, STATUS.HELP_ON_THE_WAY, STATUS.REJECTED, STATUS.RESOLVED];

export const RESPONDER_ROLES = ['Doctor', 'Medical Student', 'Trained Volunteer'];

export const VERIFICATION = {
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
};

export const AMBULANCE_STATUS = {
  ARRIVED: 'arrived',
  NOT_YET: 'not_yet',
};

export const HANDLED_BY = {
  BYSTANDER: 'Bystander',
  PRIMARY: 'Primary responder',
  SECONDARY: 'Secondary responder',
};

export const SEARCH_STAGE_LABELS = {
  1: 'Stage 1 (1.0 km initial)',
  2: 'Stage 2 (2.0 km expanded)',
};
