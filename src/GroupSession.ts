import { CodedError, type EventSubscription } from 'expo';

import type {
  Activity,
  Json,
  ParticipantsChange,
  SendOptions,
  SessionState,
} from './ExpoGroupActivities.types';
import type { ExpoGroupActivitiesNativeModule, NativeSession } from './ExpoGroupActivitiesModule';

type Listeners<Message> = {
  message: (message: Message, from: string) => void;
  participants: (change: ParticipantsChange) => void;
  state: (state: SessionState, reason: string | null) => void;
};

/** One shared activity, with everyone in it. Get it from `addSessionListener()` or `useGroupSession()`. */
export class GroupSession<Message = Json, Data = Json> {
  readonly id: string;
  readonly activity: Activity<Data>;
  /** Your own id in this session. Others see it as `from` on your messages. */
  readonly localParticipant: string;
  /** `true` if this person started the activity. `null` before iOS 18. */
  readonly isInitiator: boolean | null;

  /** Everyone in the session, you included. Apple gives random ids, never names. */
  participants: string[];
  state: SessionState;

  private native: ExpoGroupActivitiesNativeModule;
  private subscriptions: EventSubscription[];
  private listeners: { [K in keyof Listeners<Message>]: Set<Listeners<Message>[K]> } = {
    message: new Set(),
    participants: new Set(),
    state: new Set(),
  };

  /** @hidden */
  constructor(native: ExpoGroupActivitiesNativeModule, info: NativeSession) {
    this.native = native;
    this.id = info.id;
    this.activity = {
      type: info.activity.type,
      title: info.activity.title,
      subtitle: info.activity.subtitle ?? undefined,
      category: info.activity.category as Activity['category'],
      fallbackUrl: info.activity.fallbackUrl ?? undefined,
      data: JSON.parse(info.activity.data),
    };
    this.localParticipant = info.localParticipant;
    this.isInitiator = info.isInitiator;
    this.participants = info.participants;
    this.state = info.state;

    const mine = (event: { sessionId: string }) => event.sessionId === this.id;
    this.subscriptions = [
      native.addListener('onMessage', (event) => {
        if (!mine(event)) return;
        const message = JSON.parse(event.message);
        this.listeners.message.forEach((listener) => listener(message, event.from));
      }),
      native.addListener('onParticipantsChange', (event) => {
        if (!mine(event)) return;
        const { participants, joined, left } = event;
        this.participants = participants;
        this.listeners.participants.forEach((listener) => listener({ participants, joined, left }));
      }),
      native.addListener('onStateChange', (event) => {
        if (!mine(event) || this.state === 'ended') return;
        this.state = event.state;
        if (event.state === 'ended') this.subscriptions.forEach((s) => s.remove());
        this.listeners.state.forEach((listener) => listener(event.state, event.reason));
      }),
    ];
  }

  /** Starts taking part. Add your listeners first, so you don't miss the first messages. */
  join(): Promise<void> {
    return this.native.join(this.id);
  }

  /** Stops for this person. The others carry on. */
  leave(): Promise<void> {
    return this.native.leave(this.id);
  }

  /** Stops for everyone. Make that clear on your button. */
  end(): Promise<void> {
    return this.native.end(this.id);
  }

  /** Sends anything JSON can hold, up to 256 KB. You don't receive your own messages. */
  async send(message: Message, { to, reliable = true }: SendOptions = {}): Promise<void> {
    const json = JSON.stringify(message);
    if (json === undefined) {
      throw new CodedError('ERR_INVALID_MESSAGE', 'Only values that JSON can hold can be sent.');
    }
    await this.native.send(this.id, json, { to: to ?? null, reliable });
  }

  addMessageListener(listener: Listeners<Message>['message']): EventSubscription {
    return this.listen('message', listener);
  }

  addParticipantsListener(listener: Listeners<Message>['participants']): EventSubscription {
    return this.listen('participants', listener);
  }

  addStateListener(listener: Listeners<Message>['state']): EventSubscription {
    return this.listen('state', listener);
  }

  private listen<K extends keyof Listeners<Message>>(kind: K, listener: Listeners<Message>[K]) {
    const listeners = this.listeners[kind] as Set<Listeners<Message>[K]>;
    listeners.add(listener);
    return { remove: () => void listeners.delete(listener) };
  }
}
