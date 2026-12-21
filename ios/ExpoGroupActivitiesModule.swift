import ExpoModulesCore

public class ExpoGroupActivitiesModule: Module {
  private let controller = SharePlayController()

  public func definition() -> ModuleDefinition {
    Name("ExpoGroupActivities")

    Events("onSession", "onStateChange", "onParticipantsChange", "onMessage", "onEligibilityChange")

    OnCreate {
      let controller = self.controller
      let emit = EventEmitterRef(module: self)
      Task { @MainActor in controller.start(emit: { name, body in emit.send(name, body) }) }
    }

    OnDestroy {
      // A reload in development destroys the module. Leave the session, or this phone would stay in it as a ghost.
      let controller = self.controller
      Task { @MainActor in controller.stop() }
    }

    AsyncFunction("isEligible") { () async -> Bool in
      await self.controller.isEligible
    }

    AsyncFunction("startActivity") { (record: ActivityRecord) async throws -> String in
      let activity = try SharedActivity(record)
      return try await self.controller.startActivity(activity)
    }

    AsyncFunction("getSession") { () async -> [String: Any]? in
      await self.controller.sessionInfo().payload
    }

    // `runOnQueue(.main)` instead of `async`: async functions run side by side, so two quick messages could swap
    // places. The main queue is a line: first in, first out.

    AsyncFunction("join") { (id: String) in
      try MainActor.assumeIsolated { try self.controller.join(id) }
    }
    .runOnQueue(.main)

    AsyncFunction("leave") { (id: String) in
      MainActor.assumeIsolated { self.controller.leave(id) }
    }
    .runOnQueue(.main)

    AsyncFunction("end") { (id: String) in
      MainActor.assumeIsolated { self.controller.end(id) }
    }
    .runOnQueue(.main)

    AsyncFunction("send") { (id: String, message: String, options: SendOptions, promise: Promise) in
      let to = options.to
      let isReliable = options.reliable
      MainActor.assumeIsolated {
        self.controller.send(id, message: message, to: to, isReliable: isReliable) { error in
          if let error { promise.reject(error) } else { promise.resolve() }
        }
      }
    }
    .runOnQueue(.main)
  }
}

/// Lets the controller send events without keeping the module alive (`weak`).
private final class EventEmitterRef: @unchecked Sendable {
  private weak var module: ExpoGroupActivitiesModule?

  init(module: ExpoGroupActivitiesModule) {
    self.module = module
  }

  func send(_ name: String, _ body: [String: Any]) {
    module?.sendEvent(name, body)
  }
}
