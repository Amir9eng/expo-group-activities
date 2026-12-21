import type { EventSubscription } from 'expo';
import { useEffect, useRef, useState } from 'react';

import type { Json, ParticipantsChange } from './ExpoGroupActivities.types';
import type { GroupSession } from './GroupSession';
import {
  addEligibilityListener,
  addSessionListener,
  isEligible as getEligibility,
} from './activities';

export type GroupSessionHandlers<Message = Json, Data = Json> = {
  /** Someone else sent a message. */
  onMessage?: (message: Message, from: string, session: GroupSession<Message, Data>) => void;
  /** Someone arrived or left. Send `joined` what they missed. */
  onParticipantsChange?: (change: ParticipantsChange, session: GroupSession<Message, Data>) => void;
};

/**
 * Joins sessions by itself, and re-renders when something changes.
 * `session` is `null` until the activity has really started.
 */
export function useGroupSession<Message = Json, Data = Json>(
  handlers: GroupSessionHandlers<Message, Data> = {}
) {
  const [session, setSession] = useState<GroupSession<Message, Data> | null>(null);
  const [participants, setParticipants] = useState<string[]>([]);
  const [isEligible, setIsEligible] = useState(false);

  // Always call the newest handlers, without subscribing again on every render.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    getEligibility().then(setIsEligible, () => {});
    const eligibility = addEligibilityListener(setIsEligible);
    let subscriptions: EventSubscription[] = [];

    const sessions = addSessionListener<Message, Data>((next) => {
      subscriptions.forEach((s) => s.remove());
      const show = () => {
        setSession(next.state === 'joined' ? next : null);
        setParticipants(next.state === 'joined' ? next.participants : []);
      };
      subscriptions = [
        next.addMessageListener((message, from) => latest.current.onMessage?.(message, from, next)),
        next.addParticipantsListener((change) => {
          show();
          latest.current.onParticipantsChange?.(change, next);
        }),
        next.addStateListener(show),
      ];
      show();
      next.join().catch(() => {}); // it already ended: `state` says so
    });

    return () => {
      eligibility.remove();
      sessions.remove();
      subscriptions.forEach((s) => s.remove());
    };
  }, []);

  return { session, participants, isEligible };
}
