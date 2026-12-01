import SwiftUI
import WebKit

@main
struct QuestFitApp: App {
    var body: some Scene {
        WindowGroup { TrainingScreen().preferredColorScheme(.dark) }
    }
}

struct TrainingScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> TrainingController { TrainingController() }
    func updateUIViewController(_ controller: TrainingController, context: Context) {}
}

final class TrainingController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let home = URL(string: "https://questfit-life-leveler.vercel.app/")!
    private let browser = WKWebView()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.04, green: 0.06, blue: 0.1, alpha: 1)
        browser.isOpaque = false
        browser.backgroundColor = view.backgroundColor
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.allowsBackForwardNavigationGestures = true
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        let area = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.leadingAnchor.constraint(equalTo: area.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: area.trailingAnchor),
            browser.topAnchor.constraint(equalTo: area.topAnchor),
            browser.bottomAnchor.constraint(equalTo: area.bottomAnchor)
        ])
        browser.load(URLRequest(url: home))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == "https", url.host == home.host {
            decisionHandler(.allow)
            if action.targetFrame == nil { webView.load(action.request) }
        } else if action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated && url.scheme == "https" {
                UIApplication.shared.open(url)
            }
        }
    }

    private func showRetry(_ error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled, presentedViewController == nil else { return }
        let alert = UIAlertController(title: "QuestFit couldn’t load",
                                      message: "Check your connection and try again.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Retry", style: .default) { [weak self] _ in
            guard let self = self else { return }
            self.browser.load(URLRequest(url: self.browser.url ?? self.home))
        })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showRetry(error)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showRetry(error)
    }
}
