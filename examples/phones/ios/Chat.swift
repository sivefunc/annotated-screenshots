// The chat of examples/compare, as an iPhone app. `-D FIXED` builds the version
// where a finger scrolls the list.
import UIKit

let says = [
  "Did you book the cabin?", "Yes, two nights by the lake.", "Perfect. Who drives?",
  "I can take four people.", "Then we need one more car.", "Ana said she can bring hers.",
  "Great, that makes eight of us.", "What about food?", "I will do the shopping on Friday.",
  "Can you get coffee too?", "Of course. The good one.", "Is there a grill at the cabin?",
  "There is, but bring charcoal.", "Noted. What time do we leave?", "Early. The road gets busy.",
  "Seven?", "Let us say six.", "That is very early…", "You can sleep in the car.",
  "Fine. I will bring a pillow.",
]

final class ChatController: UIViewController {
  private let list = UIScrollView()
  private let field = UITextField()
  private let count: Int
  private var end: CGFloat = 12

  init(count: Int) {
    self.count = count
    super.init(nibName: nil, bundle: nil)
    title = "Weekend trip"
  }

  required init?(coder: NSCoder) { fatalError("not used") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor(white: 0.95, alpha: 1)
    list.accessibilityIdentifier = "messages"
    #if !FIXED
      // The bug: the list doesn't listen to a finger.
      list.isScrollEnabled = false
    #endif

    field.accessibilityIdentifier = "field"
    field.placeholder = "Type a message…"
    field.borderStyle = .roundedRect
    // A long text scrolls inside the field, and doesn't push the button out.
    field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let send = UIButton(type: .system, primaryAction: UIAction(title: "Send") { [weak self] _ in self?.send() })
    send.accessibilityIdentifier = "send"
    send.setContentHuggingPriority(.required, for: .horizontal)
    let footer = UIStackView(arrangedSubviews: [field, send])
    footer.spacing = 12

    for part in [list, footer] {
      part.translatesAutoresizingMaskIntoConstraints = false
      view.addSubview(part)
    }
    NSLayoutConstraint.activate([
      list.topAnchor.constraint(equalTo: view.topAnchor),
      list.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      list.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      list.bottomAnchor.constraint(equalTo: footer.topAnchor, constant: -8),
      footer.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
      footer.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
      footer.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -8),
    ])
    for left in stride(from: count - 1, through: 0, by: -1) {
      let text = left == 0 ? "See you at six!" : says[(count - 1 - left) % says.count]
      add(text, isMine: left % 3 == 1)
    }
  }

  private func add(_ text: String, isMine: Bool) {
    let label = UILabel()
    label.text = text
    label.font = .systemFont(ofSize: 16)
    label.textColor = isMine ? .white : .black
    label.sizeToFit()
    let width = label.bounds.width + 28
    let x = isMine ? view.bounds.width - width - 12 : 12
    let bubble = UIView(frame: CGRect(x: x, y: end, width: width, height: 40))
    bubble.accessibilityIdentifier = "message"
    bubble.backgroundColor = isMine ? .systemBlue : .white
    bubble.layer.cornerRadius = 18
    label.frame.origin = CGPoint(x: 14, y: 10)
    bubble.addSubview(label)
    list.addSubview(bubble)
    end += 48
    list.contentSize = CGSize(width: view.bounds.width, height: end)
  }

  private func send() {
    add(field.text ?? "", isMine: true)
    field.text = ""
    view.endEditing(true)
    view.setNeedsLayout()
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    let inset = list.adjustedContentInset
    list.contentOffset.y = max(-inset.top, list.contentSize.height - list.bounds.height + inset.bottom)
  }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) {
    guard let scene = scene as? UIWindowScene else { return }
    window = UIWindow(windowScene: scene)
    window?.overrideUserInterfaceStyle = .light
    show(options.urlContexts.first?.url)
    window?.makeKeyAndVisible()
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    show(contexts.first?.url)
  }

  // example://chat?messages=60
  private func show(_ url: URL?) {
    let items = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems }
    let count = Int(items?.first { $0.name == "messages" }?.value ?? "") ?? 20
    let bar = UINavigationController(rootViewController: ChatController(count: count))
    let look = UINavigationBarAppearance()
    look.configureWithOpaqueBackground()
    bar.navigationBar.standardAppearance = look
    bar.navigationBar.scrollEdgeAppearance = look
    window?.rootViewController = bar
  }
}

@main
final class App: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
    configuration.delegateClass = Scene.self
    return configuration
  }
}
