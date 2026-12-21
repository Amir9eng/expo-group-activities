# How expo-group-activities works

Read the notes of the first modules first (`expo-apple-weatherkit`, then `expo-now-playing`). This file covers only what's **new** here.

```
example/App.tsx                    the drawing board: what to send, and when
example/board.ts                   how two boards become one
src/activities.ts                  start an activity, wait for sessions
src/GroupSession.ts                one session, as JS sees it
src/useGroupSession.ts             the React hook: joins by itself
ios/ExpoGroupActivitiesModule.swift  what JS can call
ios/SharedActivity.swift           the thing you share: sent to every phone
ios/SharePlayController.swift      waits for sessions, keeps the current one
ios/ActiveSession.swift            one session: people and messages
app.plugin.js                      adds the SharePlay entitlement
```

## 1. The life of a session

```
startActivity()  →  iOS invites everyone  →  each phone gets a GroupSession  →  join()  →  send() / onMessage  →  leave()
```

The surprise: **`startActivity()` doesn't give you a session.** It only says "started". The session arrives separately, through a listener.
That's because the friend who accepts never called `startActivity()`, but needs a session too. So there's one door for everybody:

```swift
for await session in SharedActivity.sessions() {
  self?.receive(session)
}
```

This looks like an endless loop, but it costs nothing: at `await` it sleeps until iOS has something. In JS that's `for await (const x of stream)`.
It runs inside a `Task` that we keep, so `stop()` can cancel it.

## 2. One Swift type for every activity

Apple wants one Swift type per kind of activity: `struct WatchMovie: GroupActivity`, `struct DrawTogether: GroupActivity`. JS can't create Swift types.
So there's a single one, `SharedActivity`, with a `type` field that says which kind it is, and `data` with your own JSON inside.

It has to be `Codable`, because iOS turns it into bytes, sends it to the other phones and builds it again there.
And `activityIdentifier` must be the same on every phone: it's how iOS knows which app to open. It's made from the bundle id, so two apps
that use this module never get each other's sessions.

## 3. Combine: values that change

`GroupSession` has `@Published` properties. The `$` gives you the *stream of changes* instead of the current value:

```swift
session.$state.dropFirst().receive(on: DispatchQueue.main)
  .sink { [weak self] state in ... }
  .store(in: &subscriptions)
```

| Piece | In JS terms |
|---|---|
| `sink` | `subscribe(callback)` |
| `dropFirst()` | skip the value it already has now, only tell me about changes |
| `store(in:)` | keep the unsubscribe function. Throw it away, and the subscription stops immediately |

That last one is the classic Combine trap: forget `store`, and nothing ever arrives, without any error.

## 4. The main actor, and keeping messages in order

An **actor** lets only one piece of code touch its data at a time. `@MainActor` is the one that runs on the main thread. Both classes with
state here live on it, so a person leaving and a message arriving can never change things at the same moment.

But "one at a time" doesn't mean "in order". Expo starts every `async` function in its own `Task`, and Swift doesn't promise which goes first.
Send "1" and "2" quickly, and "2" could overtake. A drawing would have jumps in it. So `send` isn't `async`:

```swift
AsyncFunction("send") { ... }.runOnQueue(.main)     // a queue is a line: first in, first out
```

`MainActor.assumeIsolated { }` then tells the compiler: "we're already on the main thread, trust me". If that's wrong, the app crashes on
the spot, which is better than a rare bug nobody can find.

## 5. Two ways to send

| | Reliable (default) | Unreliable |
|---|---|---|
| Arrives? | Always, resent if lost | Maybe |
| Use it for | Anything that must stay: a line, a move, a chat message | Anything that's old a moment later: where a finger is |

It's the difference between TCP and UDP. If a finger position gets lost, the next one comes 40 ms later anyway. Waiting for the old one would only
make everything slower.

## 6. Nobody is in charge

With a server, the server has the truth. Here every phone has its own copy, and they must end up the same. Three rules make that work:

1. **Decide without asking.** Someone joins late: who sends them the state? If each waits for the others, nobody does. For a game with one shared
   state, use a rule everyone can apply alone: *the first in the list does it*. That only works if the list has the same order on every phone, and a Swift
   `Set` has no order. That's why `ids(of:)` sorts. The drawing board does something even simpler: *everyone* sends what they have. That's fine because of rule 2.
2. **Make repeats harmless.** `merge()` gives the same board whether it gets a drawing once or three times. This is called *idempotent*.
   Then sending too much is only a waste, never a bug.
3. **Make order unimportant.** Two people draw at the same time, and each phone sees another order. Each stroke has its own id and only ever grows, so
   "keep the longest" gives the same strokes everywhere.

Rules 2 and 3 are the idea behind CRDTs, which shared editors like Figma borrow from. **Clear** breaks rule 3: if you clear while I draw, a bit of my line may survive.
For a demo that's fine. A real app would give every board a version number.

## 7. Entitlements and paid accounts

An **entitlement** is a permission written into the app's signature: here `com.apple.developer.group-session`. Changing it breaks the signature, so an app
can't give itself more rights. Apple decides which ones each account may use, and free accounts don't get this one.

## 8. What went wrong

- **iOS 17 names on iOS 16.** `.learnTogether` and five others didn't compile, because the module supports iOS 16.4. Now older iOS shows them as `generic`.
- **Require cycle.** `index.ts` imported the hook, and the hook imported `index.ts`. JS then gives one of them a half-empty module. The functions moved to
  `activities.ts`, which both import.
- **Two boards that stayed different.** At first only the first person *who was already there* sent the drawing. If two people joined at the same moment, nobody
  was already there, so nobody sent anything. And what you drew before joining, only you could see. A small script with pretend phones showed that even the
  fix failed when a third person joined while boards were still on their way. Now everyone sends. Lesson: with several phones, always ask *what if this
  happens at the same time?*, and test it with pretend phones, because you'll never get the timing right by hand.
- **The Simulator proves very little.** It has no FaceTime, so a session can never start. It only shows that the app draws and that nothing crashes.
