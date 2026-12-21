# Changelog

## 0.1.0

First release.

- `startActivity()` shares into a FaceTime call, or opens Apple's people picker when there's no call.
- `useGroupSession()` hook, and `addSessionListener()` for use outside React.
- `GroupSession`: `join()`, `leave()`, `end()`, `send()` to everyone or to some people, reliable or fast.
- `isEligible()` and `addEligibilityListener()`.
- Config plugin that adds the Group Activities entitlement.
