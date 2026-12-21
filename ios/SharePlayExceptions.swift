import ExpoModulesCore

// JS `error.code` comes from the class name: NotInSessionException → "ERR_NOT_IN_SESSION".

final class InvalidActivityException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

final class ActivationFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "iOS couldn't start the activity: \(param). Is the config plugin in app.json, and is the app signed with a paid Apple Developer account?"
  }
}

final class SessionNotFoundException: Exception, @unchecked Sendable {
  override var reason: String { "This session has ended." }
}

final class NotJoinedException: Exception, @unchecked Sendable {
  override var reason: String { "Call join() before sending messages." }
}

final class MessageTooBigException: GenericException<Int>, @unchecked Sendable {
  override var reason: String { "The message is \(param / 1024) KB. SharePlay messages can be up to 256 KB." }
}

final class ParticipantNotFoundException: Exception, @unchecked Sendable {
  override var reason: String { "None of the people in `to` are in the session anymore." }
}

final class SendFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String { "The message wasn't sent: \(param)" }
}
