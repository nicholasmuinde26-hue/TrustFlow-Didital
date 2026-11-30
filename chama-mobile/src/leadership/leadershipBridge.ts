// Leadership Desk second-factor bridge — mirrors the web's
// leadershipSessionBridge. The axios client is a plain module, so the
// desk token and the step-up PIN prompt live here; React UI registers
// itself via subscribeStepUpRequest.

export const LEADERSHIP_CODES = {
  PIN_REQUIRED: 'LEADERSHIP_PIN_REQUIRED',
  SESSION_EXPIRED: 'LEADERSHIP_SESSION_EXPIRED',
  PIN_ROTATED: 'LEADERSHIP_PIN_ROTATED',
  ROLE_CHANGED: 'LEADERSHIP_ROLE_CHANGED',
  STEP_UP_REQUIRED: 'LEADERSHIP_STEP_UP_REQUIRED',
  STEP_UP_EXPIRED: 'LEADERSHIP_STEP_UP_EXPIRED',
} as const;

export const DESK_SESSION_DEAD_CODES: string[] = [
  LEADERSHIP_CODES.PIN_REQUIRED,
  LEADERSHIP_CODES.SESSION_EXPIRED,
  LEADERSHIP_CODES.PIN_ROTATED,
  LEADERSHIP_CODES.ROLE_CHANGED,
];

export const STEP_UP_CODES: string[] = [
  LEADERSHIP_CODES.STEP_UP_REQUIRED,
  LEADERSHIP_CODES.STEP_UP_EXPIRED,
];

// ── Desk token (memory only — never persisted) ──────────────────────
let deskToken: string | null = null;

export function setDeskToken(token: string | null) {
  deskToken = token;
}

export function readDeskToken() {
  return deskToken;
}

export function clearDeskToken() {
  deskToken = null;
}

// ── Step-up prompt ──────────────────────────────────────────────────
type StepUpRequest = { action?: string; chamaId?: string; message?: string };
type StepUpResolver = { resolve: (token: string) => void; reject: (err: any) => void };

let stepUpSubscriber: ((req: StepUpRequest) => void) | null = null;
let pendingStepUp: StepUpResolver | null = null;

export function subscribeStepUpRequest(cb: (req: StepUpRequest) => void) {
  stepUpSubscriber = cb;
  return () => {
    if (stepUpSubscriber === cb) stepUpSubscriber = null;
  };
}

// Called by the axios interceptor when the server demands a fresh PIN.
// Resolves with a step-up token, rejects if the user cancels.
export function requestStepUpToken(req: StepUpRequest): Promise<string> {
  if (pendingStepUp) {
    pendingStepUp.reject(Object.assign(new Error('Superseded'), { leadershipCancelled: true }));
    pendingStepUp = null;
  }
  return new Promise((resolve, reject) => {
    pendingStepUp = { resolve, reject };
    if (!stepUpSubscriber) {
      pendingStepUp.reject(new Error('No step-up handler mounted'));
      pendingStepUp = null;
      return;
    }
    stepUpSubscriber(req);
  });
}

export function resolveStepUp(token: string) {
  pendingStepUp?.resolve(token);
  pendingStepUp = null;
}

export function rejectStepUp(err?: any) {
  const e = err || Object.assign(new Error('Cancelled'), { leadershipCancelled: true });
  pendingStepUp?.reject(e);
  pendingStepUp = null;
}
