import Combine
import ExpoModulesCore
import GroupActivities

/// One SharePlay session: who's in it, and the messages going back and forth.
@MainActor
final class ActiveSession {
  static let maxMessageSize = 256 * 1024  // Apple's limit

  let id: String
  private let session: GroupSession<SharedActivity>
  // Two channels. Reliable: always arrives, resent if needed. Unreliable: faster, but may get lost (cursors, reactions).
  private let reliable: GroupSessionMessenger
  private let unreliable: GroupSessionMessenger
  private let emit: SharePlayController.Emit
  private let onEnd: (ActiveSession) -> Void
  private var subscriptions: Set<AnyCancellable> = []
  private var receivers: [Task<Void, Never>] = []
  private var participants: Set<Participant>
  private var hasJoined = false
  private var isClosed = false

  init(
    _ session: GroupSession<SharedActivity>, emit: @escaping SharePlayController.Emit,
    onEnd: @escaping (ActiveSession) -> Void
  ) {
    self.session = session
    self.emit = emit
    self.onEnd = onEnd
    id = session.id.uuidString
    participants = session.activeParticipants
    reliable = GroupSessionMessenger(session: session, deliveryMode: .reliable)
    unreliable = GroupSessionMessenger(session: session, deliveryMode: .unreliable)

    // `sink` runs for every new value. `dropFirst` skips the current one: JS already gets that in `onSession`.
    session.$state.dropFirst().receive(on: DispatchQueue.main)
      .sink { [weak self] state in MainActor.assumeIsolated { self?.stateChanged(state) } }
      .store(in: &subscriptions)
    session.$activeParticipants.dropFirst().receive(on: DispatchQueue.main)
      .sink { [weak self] people in MainActor.assumeIsolated { self?.participantsChanged(people) } }
      .store(in: &subscriptions)
  }

  var info: [String: Any] {
    var isInitiator: Bool?
    if #available(iOS 18.0, tvOS 18.0, *) { isInitiator = session.isLocallyInitiated }
    return [
      "id": id,
      "activity": session.activity.payload,
      "state": name(of: session.state),
      "participants": ids(of: participants),
      "localParticipant": session.localParticipant.id.uuidString,
      "isInitiator": isInitiator ?? NSNull(),
    ]
  }

  func join() {
    guard !hasJoined, !isClosed else { return }
    hasJoined = true
    for messenger in [reliable, unreliable] {
      receivers.append(
        Task { [weak self] in
          for await (data, context) in messenger.messages(of: Data.self) {
            self?.received(data, from: context.source)
          }
        })
    }
    session.join()
  }

  func leave() {
    session.leave()
    close()
  }

  func end() {
    session.end()
    close()
  }

  func send(_ data: Data, to: [String]?, isReliable: Bool, done: @escaping (Exception?) -> Void) {
    guard hasJoined else { return done(NotJoinedException()) }
    guard data.count <= Self.maxMessageSize else { return done(MessageTooBigException(data.count)) }
    var receivers = Participants.all
    if let to {
      let people = session.activeParticipants.filter { to.contains($0.id.uuidString) }
      guard !people.isEmpty else { return done(ParticipantNotFoundException()) }
      receivers = .only(people)
    }
    (isReliable ? reliable : unreliable).send(data, to: receivers) { error in
      done(error.map { SendFailedException($0.localizedDescription) })
    }
  }

  /// Stops listening and tells JS it's over. Safe to call twice.
  func close(reason: String? = nil) {
    guard !isClosed else { return }
    isClosed = true
    subscriptions.removeAll()
    receivers.forEach { $0.cancel() }
    emit("onStateChange", ["sessionId": id, "state": "ended", "reason": reason ?? NSNull()])
    onEnd(self)
  }

  private func stateChanged(_ state: GroupSession<SharedActivity>.State) {
    if case .invalidated(let reason) = state {
      close(reason: reason.localizedDescription)
    } else {
      emit("onStateChange", ["sessionId": id, "state": name(of: state), "reason": NSNull()])
    }
  }

  private func participantsChanged(_ people: Set<Participant>) {
    let joined = people.subtracting(participants)
    let left = participants.subtracting(people)
    guard !joined.isEmpty || !left.isEmpty else { return }
    participants = people
    emit(
      "onParticipantsChange",
      ["sessionId": id, "participants": ids(of: people), "joined": ids(of: joined), "left": ids(of: left)])
  }

  private func received(_ data: Data, from sender: Participant) {
    guard !isClosed else { return }
    emit(
      "onMessage",
      ["sessionId": id, "message": String(decoding: data, as: UTF8.self), "from": sender.id.uuidString])
  }

  private func name(of state: GroupSession<SharedActivity>.State) -> String {
    switch state {
    case .waiting: return "waiting"
    case .joined: return "joined"
    default: return "ended"
    }
  }

  /// Sorted, so every phone lists people in the same order. A `Set` has no order.
  private func ids(of people: Set<Participant>) -> [String] {
    people.map(\.id.uuidString).sorted()
  }
}
