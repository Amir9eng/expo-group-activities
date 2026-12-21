/** Anything `JSON.stringify` can handle. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };

/** Chooses the icon and wording of the invitation. */
export type ActivityCategory =
  | 'generic'
  | 'watch'
  | 'listen'
  | 'play'
  | 'workout'
  | 'shop'
  | 'read'
  | 'explore'
  | 'learn'
  | 'create';

/** The thing people do together. */
export type Activity<Data = Json> = {
  /** Your own name for this kind of activity, like `'drawing'`. Useful if your app has several. */
  type: string;
  /** Shown in the invitation. */
  title: string;
  subtitle?: string;
  /** @default 'generic' */
  category?: ActivityCategory;
  /** Opened by people who don't have your app. */
  fallbackUrl?: string;
  /** What others need to start, like the id of a film. Keep it small: send the rest as messages. */
  data?: Data;
};

/**
 * - `started`: the activity is starting. Your session arrives through `addSessionListener()`.
 * - `alone`: the person chose to do it without the group. Start it locally.
 * - `cancelled`: they changed their mind.
 */
export type StartResult = 'started' | 'alone' | 'cancelled';

/** `waiting`: not joined yet, or still connecting. `joined`: messages flow. `ended`: over for this person. */
export type SessionState = 'waiting' | 'joined' | 'ended';

export type SendOptions = {
  /** Ids of the people to send to. Everyone if left out. */
  to?: string[];
  /** `false` is faster, but messages may get lost: good for cursors and reactions. @default true */
  reliable?: boolean;
};

export type ParticipantsChange = {
  participants: string[];
  /** People who just arrived. Send them what they missed: `session.send(state, { to: joined })`. */
  joined: string[];
  left: string[];
};
