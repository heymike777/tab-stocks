import FirebaseMessaging
import OSLog
import React
import UIKit

@objc(TabStocksPushRegistration)
final class TabStocksPushRegistration: NSObject {
  private struct Request {
    let id = UUID()
    let resolve: RCTPromiseResolveBlock
    let reject: RCTPromiseRejectBlock
  }

  // Both the React Native entry point and the UIApplication delegate callbacks run on main.
  private static var pending: [Request] = []
  private static let log = Logger(subsystem: "app.tabstocks", category: "APNs")

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(register:rejecter:)
  func register(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if targetEnvironment(simulator)
    reject("apns-simulator", "APNs registration requires an iPhone.", nil)
    #else
    DispatchQueue.main.async {
      let application = UIApplication.shared
      if application.isRegisteredForRemoteNotifications && Messaging.messaging().apnsToken != nil {
        resolve(nil)
        return
      }

      let request = Request(resolve: resolve, reject: reject)
      let shouldRegister = Self.pending.isEmpty
      Self.pending.append(request)
      if shouldRegister {
        // UIKit can report a past registration before Firebase has this launch's token.
        application.registerForRemoteNotifications()
      }

      DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
        guard let index = Self.pending.firstIndex(where: { $0.id == request.id }) else { return }
        let expired = Self.pending.remove(at: index)
        Self.log.error("APNs registration timed out")
        expired.reject("apns-timeout", "APNs did not return a device token.", nil)
      }
    }
    #endif
  }

  static func didRegister(_ token: Data) {
    let messaging = Messaging.messaging()
    if messaging.apnsToken != token {
      messaging.apnsToken = token
    }
    log.info("Received an APNs device token")
    finish { $0.resolve(nil) }
  }

  static func didFail(_ error: Error) {
    let failure = error as NSError
    log.error("APNs registration failed: \(failure.domain, privacy: .public) \(failure.code, privacy: .public)")
    finish { $0.reject("apns:\(failure.domain):\(failure.code)", "APNs registration failed.", nil) }
  }

  private static func finish(_ settle: (Request) -> Void) {
    let requests = pending
    pending.removeAll()
    requests.forEach(settle)
  }
}
