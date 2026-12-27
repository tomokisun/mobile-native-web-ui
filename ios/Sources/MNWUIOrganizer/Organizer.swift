import ContactsUI
import EventKitUI
import MNWUI

/// Contact picker and calendar editor: `configuration.extensions = { organizerExtensions($0) }`.
/// Both run in a process of the system, so the user is not asked for access.
@MainActor
public func organizerExtensions(_ shell: Shell) -> [any NativeExtension] {
    [ShellContacts(shell: shell), ShellCalendar(shell: shell)]
}

final class ShellContacts: ContactsModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func pick(_ params: PickContactParams, from screen: ScreenHandle) async -> PickContactResult {
        let key = params.field == .phone ? CNContactPhoneNumbersKey : CNContactEmailAddressesKey
        return PickContactResult(contact: await shell.present(otherwise: nil) { answer in
            let picker = CNContactPickerViewController()
            picker.displayedPropertyKeys = [key]
            picker.predicateForEnablingContact = NSPredicate(format: "\(key).@count > 0")
            // A contact with several opens, so the user can choose one of them.
            picker.predicateForSelectionOfContact = NSPredicate(format: "\(key).@count == 1")
            let delegate = ContactDelegate(field: params.field, answer: answer)
            picker.delegate = delegate
            return (picker, delegate)
        })
    }
}

private final class ContactDelegate: NSObject, CNContactPickerDelegate {
    private let field: ContactField
    private let answer: Answer<PickedContact?>

    init(field: ContactField, answer: Answer<PickedContact?>) {
        self.field = field
        self.answer = answer
    }

    func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        send(contact, field == .phone ? contact.phoneNumbers.first?.value.stringValue : contact.emailAddresses.first.map { $0.value as String })
    }

    func contactPicker(_ picker: CNContactPickerViewController, didSelect property: CNContactProperty) {
        send(property.contact, (property.value as? CNPhoneNumber)?.stringValue ?? property.value as? String)
    }

    func contactPickerDidCancel(_ picker: CNContactPickerViewController) { answer.send(nil) }

    private func send(_ contact: CNContact, _ value: String?) {
        answer.send(value.map { PickedContact(name: CNContactFormatter.string(from: contact, style: .fullName) ?? "", value: $0) })
    }
}

final class ShellCalendar: CalendarModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func addEvent(_ params: CalendarEvent, from screen: ScreenHandle) async throws -> AddEventResult {
        let end = params.end ?? params.start + 3_600_000
        guard end >= params.start else { throw BridgeError(code: "bad_params", message: "end is before start") }
        return AddEventResult(saved: await shell.present(otherwise: false) { answer in
            let store = EKEventStore()
            let event = EKEvent(eventStore: store)
            event.title = params.title
            event.startDate = Date(timeIntervalSince1970: params.start / 1000)
            event.endDate = Date(timeIntervalSince1970: end / 1000)
            event.isAllDay = params.allDay ?? false
            event.location = params.location
            event.notes = params.notes
            let editor = EKEventEditViewController()
            editor.eventStore = store
            editor.event = event
            let delegate = EventDelegate(answer: answer)
            editor.editViewDelegate = delegate
            return (editor, delegate)
        })
    }
}

private final class EventDelegate: NSObject, EKEventEditViewDelegate {
    private let answer: Answer<Bool>
    init(answer: Answer<Bool>) { self.answer = answer }

    func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true)
        answer.send(action == .saved)
    }
}
