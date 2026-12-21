# expo-group-activities

**SharePlay** for Expo and React Native: do things together in your app during a FaceTime call. Draw on one board, play a game, plan a trip, read the same page. Apple's Group Activities framework connects the phones, so there's **no server to run**.

```tsx
import { startActivity, useGroupSession } from 'expo-group-activities';

const { session, participants } = useGroupSession<{ emoji: string }>({
  onMessage: (message, from) => showReaction(message.emoji, from),
});

<Button title="Do it together" onPress={() => startActivity({ type: 'party', title: 'Party' })} />
<Button title="🎉" onPress={() => session?.send({ emoji: '🎉' })} />
```

- **No server, no accounts, no API key.** Apple carries the messages, end-to-end encrypted.
- **Starts the call for you.** Not in a call? Apple's own screen opens to pick people.
- **Send anything JSON can hold**, to everyone or only to some people. Messages arrive in the order you sent them.
- **Late arrivals covered.** You're told exactly who just joined, so you can send them what they missed.
- Fully typed.

| Platform | Supported |
|---|---|
| iOS 16.4+ | ✅ |
| iOS Simulator | Builds, but there's no FaceTime, so sessions can't start |
| Android, web | ❌ `isAvailable()` returns `false`, `startActivity` rejects with `ERR_UNAVAILABLE` |

You need:

- a [development build](https://docs.expo.dev/develop/development-builds/introduction/); it doesn't work in Expo Go
- a **paid Apple Developer account**: free accounts can't sign apps that use SharePlay
- to test it, **two iPhones with two different Apple Accounts**

## Installation

```bash
npx expo install expo-group-activities
```

Add the config plugin to `app.json`. It adds the Group Activities entitlement:

```json
{ "expo": { "plugins": ["expo-group-activities"] } }
```

```bash
npx expo run:ios --device
```

## Usage

### 1. Start an activity

```ts
const result = await startActivity({
  type: 'drawing',               // your own name for it
  title: 'Draw together',        // shown in the invitation
  subtitle: 'A board you all draw on',
  category: 'create',            // picks the icon
  data: { boardId: 42 },         // what the others need to start
});
```

`result` is `'started'`, `'cancelled'`, or `'alone'` when the person chose to do it without the group.

### 2. Be in it

```tsx
type Message = { kind: 'move'; x: number; y: number } | { kind: 'board'; board: Board };

const { session, participants, isEligible } = useGroupSession<Message, { boardId: number }>({
  onMessage(message, from) {
    if (message.kind === 'move') move(from, message.x, message.y);
    if (message.kind === 'board') setBoard(message.board);
  },
});
```

The hook joins by itself, both when you start an activity and when you accept someone else's. `session` is `null` until it has really started.

Use the hook in a component that's always mounted (like your root layout), so an invitation is never missed.

### 3. Catch up late arrivals

Everyone is equal in SharePlay: nobody is the host. So decide who answers, for example the first person in the list. The list has the same order on every phone.

```ts
onParticipantsChange({ participants, joined }, session) {
  const newcomers = joined.filter((id) => id !== session.localParticipant);
  const veterans = participants.filter((id) => !joined.includes(id));
  // Nobody was there before? Then everyone arrived at once, and the person who started it answers.
  const isMyTurn = veterans.length ? veterans[0] === session.localParticipant : session.isInitiator;
  if (newcomers.length && isMyTurn) {
    session.send({ kind: 'board', board }, { to: newcomers });
  }
}
```

### Fast messages

Things that are only true for a moment, like where a finger is, can skip the queue. Some may get lost:

```ts
session.send({ kind: 'finger', x, y }, { reliable: false });
```

### Without React

```ts
addSessionListener<Message>((session) => {
  session.addMessageListener((message, from) => {});
  session.addParticipantsListener(({ joined, left }) => {});
  session.addStateListener((state, reason) => {});
  session.join(); // after adding the listeners, so you don't miss anything
});
```

## API

### `startActivity(activity): Promise<'started' | 'alone' | 'cancelled'>`

| Field | |
|---|---|
| `type`, `title` | Required |
| `subtitle` | Second line of the invitation |
| `category` | `generic`, `watch`, `listen`, `play`, `workout`, `shop`, `read`, `explore`, `learn`, `create`. The last six show as `generic` before iOS 17 |
| `fallbackUrl` | Opened by people who don't have your app |
| `data` | Any JSON. Everyone gets it as `session.activity.data` |

### `useGroupSession<Message, Data>(handlers?)`

Returns `{ session, participants, isEligible }`. Handlers: `onMessage(message, from, session)` and `onParticipantsChange({ participants, joined, left }, session)`.

### `GroupSession`

| | |
|---|---|
| `id`, `activity`, `state` | `state`: `waiting`, `joined` or `ended` |
| `participants`, `localParticipant` | Ids. You're in the list too |
| `isInitiator` | `true` if this person started it. `null` before iOS 18 |
| `send(message, { to?, reliable? })` | Up to 256 KB |
| `join()`, `leave()`, `end()` | `leave` is for this person, `end` is for everyone |
| `addMessageListener`, `addParticipantsListener`, `addStateListener` | Return `{ remove() }` |

### `isAvailable()`, `isEligible()`, `addEligibilityListener(listener)`

Available = iOS. Eligible = the person is in a call right now. `startActivity()` works either way.

### `addSessionListener(listener)`

Called with every new session, and right away if there's already one.

### Errors

| `code` | When |
|---|---|
| `ERR_INVALID_ACTIVITY` | Missing `type` or `title`, unknown `category`, or a `fallbackUrl` that isn't http(s) |
| `ERR_ACTIVATION_FAILED` | iOS refused to start. Usually the entitlement is missing |
| `ERR_NOT_JOINED` | `send()` before `join()` |
| `ERR_SESSION_NOT_FOUND` | The session has ended |
| `ERR_PARTICIPANT_NOT_FOUND` | Nobody in `to` is there anymore |
| `ERR_MESSAGE_TOO_BIG` | More than 256 KB |
| `ERR_INVALID_MESSAGE` | Something JSON can't hold, like `undefined` |
| `ERR_SEND_FAILED` | `message` has Apple's reason |
| `ERR_UNAVAILABLE` | Android or web |

## Good to know

- **No names.** Apple only gives a random id per person and session. Want names? Let people send theirs as a message.
- **You don't get your own messages back.** Update your own screen when you send.
- **Phones have different sizes.** Send positions from 0 to 1, not pixels.

## Example app

[`example/`](https://github.com/Amir9eng/expo-group-activities/tree/main/example) is a shared drawing board. You see the others' fingers live, and people who join late get the whole drawing.

```bash
git clone https://github.com/Amir9eng/expo-group-activities
cd expo-group-activities && npm install && npm run prepare
cd example && npm install && npx expo run:ios --device
```

## Roadmap

- Sending photos and files (`GroupSessionJournal`)
- Watching and listening in sync
- A picture in the invitation

## License

MIT
