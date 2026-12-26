/// `alert()`, `confirm()` and `prompt()` of a page.
struct PageDialog {
    enum Kind { case alert, confirm, prompt(String) }
    struct Reply {
        let isConfirmed: Bool
        let text: String
    }

    let message: String
    let kind: Kind
}
