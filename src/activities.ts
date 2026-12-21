import { CodedError, type EventSubscription } from 'expo';

import type { Activity, Json, StartResult } from './ExpoGroupActivities.types';
import NativeModule from './ExpoGroupActivitiesModule';
import { GroupSession } from './GroupSession';

type AnySession = GroupSession<any, any>;

let current: AnySession | null = null;
const listeners = new Set<(session: AnySession) => void>();

function receive(info: Parameters<typeof wrap>[0]) {
  if (current?.id === info.id) return;
  current = wrap(info);
  listeners.forEach((listener) => listener(current!));
}

const wrap = (info: ConstructorParameters<typeof GroupSession>[1]): AnySession =>
  new GroupSession(NativeModule!, info);

// Listen from the start: accepting an invitation can open the app, and then the session arrives right away.
NativeModule?.addListener('onSession', receive);
NativeModule?.getSession().then(
  (info) => info && receive(info),
  () => {}
);

/** `true` on iOS. `false` on Android and web. */
export function isAvailable(): boolean {
  return NativeModule != null;
}

/** `true` while the person is in a FaceTime call (or a Messages group that can share). `startActivity()` works either way. */
export async function isEligible(): Promise<boolean> {
  return (await NativeModule?.isEligible()) ?? false;
}

/** Calls `listener` when a FaceTime call starts or ends. */
export function addEligibilityListener(listener: (isEligible: boolean) => void): EventSubscription {
  return (
    NativeModule?.addListener('onEligibilityChange', (event) => listener(event.isEligible)) ?? {
      remove() {},
    }
  );
}

/**
 * Invites people to an activity. In a FaceTime call it goes to everyone in the call. Outside one, Apple's own
 * screen opens to pick people, and starts the call.
 */
export async function startActivity<Data = Json>(activity: Activity<Data>): Promise<StartResult> {
  if (!NativeModule) {
    throw new CodedError('ERR_UNAVAILABLE', 'expo-group-activities is only available on iOS.');
  }
  return await NativeModule.startActivity({
    type: activity.type,
    title: activity.title,
    subtitle: activity.subtitle ?? null,
    category: activity.category ?? 'generic',
    fallbackUrl: activity.fallbackUrl ?? null,
    data: JSON.stringify(activity.data ?? null),
  });
}

/**
 * Calls `listener` with every new session: when this person starts an activity, and when they accept someone else's.
 * If a session is already there, `listener` gets it right away. Then add your listeners and call `session.join()`.
 */
export function addSessionListener<Message = Json, Data = Json>(
  listener: (session: GroupSession<Message, Data>) => void
): EventSubscription {
  listeners.add(listener);
  if (current && current.state !== 'ended') listener(current);
  return { remove: () => void listeners.delete(listener) };
}
