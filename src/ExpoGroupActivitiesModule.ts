import { NativeModule, requireOptionalNativeModule } from 'expo';

import type { ParticipantsChange, SessionState, StartResult } from './ExpoGroupActivities.types';

// The shapes Swift sends. `data` and messages travel as JSON text.
export type NativeActivity = {
  type: string;
  title: string;
  subtitle: string | null;
  category: string;
  fallbackUrl: string | null;
  data: string;
};

export type NativeSession = {
  id: string;
  activity: NativeActivity;
  state: SessionState;
  participants: string[];
  localParticipant: string;
  isInitiator: boolean | null;
};

export type NativeEvents = {
  onSession(session: NativeSession): void;
  onStateChange(event: { sessionId: string; state: SessionState; reason: string | null }): void;
  onParticipantsChange(event: { sessionId: string } & ParticipantsChange): void;
  onMessage(event: { sessionId: string; message: string; from: string }): void;
  onEligibilityChange(event: { isEligible: boolean }): void;
};

export declare class ExpoGroupActivitiesNativeModule extends NativeModule<NativeEvents> {
  isEligible(): Promise<boolean>;
  startActivity(activity: NativeActivity): Promise<StartResult>;
  getSession(): Promise<NativeSession | null>;
  join(id: string): Promise<void>;
  leave(id: string): Promise<void>;
  end(id: string): Promise<void>;
  send(
    id: string,
    message: string,
    options: { to: string[] | null; reliable: boolean }
  ): Promise<void>;
}

// `null` on Android and web, so importing the package never crashes there.
export default requireOptionalNativeModule<ExpoGroupActivitiesNativeModule>('ExpoGroupActivities');
