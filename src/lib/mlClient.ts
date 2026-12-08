'use client';

import {
  AdaptiveUserProfile,
  createInitialProfile,
  InteractionEvent,
  updateAdaptiveProfile,
} from '@/lib/adaptiveMlEngine';

const PROFILE_STORAGE_KEY = 'secondlife_ml_profile';
const SESSION_STORAGE_KEY = 'secondlife_ml_session';

export function getMlSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let sessionId = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (!sessionId) {
    sessionId = `ml_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`;
    window.localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  }
  return sessionId;
}

export function getClientMlProfile(): AdaptiveUserProfile {
  if (typeof window === 'undefined') return createInitialProfile();
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialProfile();
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return JSON.parse(raw) as AdaptiveUserProfile;
  } catch {
    return createInitialProfile();
  }
}

export function recordMlSignal(
  event: Omit<InteractionEvent, 'timestamp'>
): AdaptiveUserProfile {
  const current = getClientMlProfile();
  const fullEvent: InteractionEvent = {
    ...event,
    timestamp: Date.now(),
  };
  const updated = updateAdaptiveProfile(current, fullEvent);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage quota errors
    }

    fetch('/api/ml/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: getMlSessionId(),
        ...fullEvent,
      }),
    }).catch(() => {});
  }

  return updated;
}

export function resetClientMlProfile(): AdaptiveUserProfile {
  const fresh = createInitialProfile();
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
  }
  return fresh;
}
