import Combine
import ExpoModulesCore
import GroupActivities

/// A dictionary for JS. `[String: Any]` can't cross between threads by itself, because `Any` could be anything.
/// Ours only holds strings, numbers, booleans and lists of them, so it's safe.
struct Payload: @unchecked Sendable {
  let payload: [String: Any]?
}

/// Waits for sessions, and keeps the current one. Everything happens on the main actor, so nothing can get mixed up.
@MainActor
final class SharePlayController {
  typealias Emit = @MainActor (String, [String: Any]) -> Void

  private var emit: Emit = { _, _ in }
  private var current: ActiveSession?
  private var listener: Task<Void, Never>?
  private var observer: GroupStateObserver?
  private var eligibility: AnyCancellable?

  nonisolated init() {}

  var isEligible: Bool { observer?.isEligibleForGroupSession ?? false }

  func start(emit: @escaping Emit) {
    self.emit = emit

    let observer = GroupStateObserver()
    self.observer = observer
    eligibility = observer.$isEligibleForGroupSession
      .removeDuplicates()
      .receive(on: DispatchQueue.main)
      .sink { eligible in
        MainActor.assumeIsolated { emit("onEligibilityChange", ["isEligible": eligible]) }
      }

    // This loop never ends by itself: it sleeps until iOS delivers the next session. A session arrives when this
    // person starts an activity, and also when they accept someone else's.
    listener = Task { [weak self] in
      for await session in SharedActivity.sessions() {
        self?.receive(session)
      }
    }
  }

  func stop() {
    listener?.cancel()
    eligibility?.cancel()
    current?.leave()
    current = nil
    emit = { _, _ in }
  }

  private func receive(_ session: GroupSession<SharedActivity>) {
    current?.close()  // the group moved on to another activity
    let active = ActiveSession(session, emit: emit) { [weak self] ended in
      if self?.current === ended { self?.current = nil }
    }
    current = active
    emit("onSession", active.info)
  }

  func startActivity(_ activity: SharedActivity) async throws -> String {
    #if os(iOS)
    // Not in a call: Apple's own screen lets the person pick who to invite, then starts the call and the activity.
    if !isEligible {
      let picker: GroupActivitySharingController
      do {
        picker = try GroupActivitySharingController(activity)
      } catch {
        throw ActivationFailedException(error.localizedDescription)
      }
      guard let screen = topViewController() else { throw ActivationFailedException("the app isn't on screen") }
      screen.present(picker, animated: true)
      switch await picker.result {
      case .success: return "started"
      default: return "cancelled"
      }
    }
    #endif

    // In a call: iOS asks "share with the group, or only for me?".
    switch await activity.prepareForActivation() {
    case .activationPreferred:
      do {
        return try await activity.activate() ? "started" : "cancelled"
      } catch {
        throw ActivationFailedException(error.localizedDescription)
      }
    case .activationDisabled: return "alone"
    default: return "cancelled"
    }
  }

  func sessionInfo() -> Payload { Payload(payload: current?.info) }

  func join(_ id: String) throws {
    guard let session = session(id) else { throw SessionNotFoundException() }
    session.join()
  }

  func leave(_ id: String) { session(id)?.leave() }

  func end(_ id: String) { session(id)?.end() }

  func send(_ id: String, message: String, to: [String]?, isReliable: Bool, done: @escaping (Exception?) -> Void) {
    guard let session = session(id) else { return done(SessionNotFoundException()) }
    session.send(Data(message.utf8), to: to, isReliable: isReliable, done: done)
  }

  private func session(_ id: String) -> ActiveSession? {
    current?.id == id ? current : nil
  }

  #if os(iOS)
  private func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = (scenes.first { $0.activationState == .foregroundActive } ?? scenes.first)?.keyWindow
    var top = window?.rootViewController
    while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
    return top
  }
  #endif
}
