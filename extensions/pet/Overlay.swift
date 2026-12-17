import AppKit
import CoreGraphics

private let rexBundle = "com.superlogical.rex"
private let panelSize = NSSize(width: 126, height: 118)

private struct TerminalWindow {
    let pid: pid_t
    let id: CGWindowID
    let bounds: CGRect

    static func front(for pid: pid_t) -> TerminalWindow? {
        // Only ask WindowServer for IDs and geometry, never titles or pixels.
        let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
            as? [[String: Any]] ?? []
        for window in windows {
            guard window[kCGWindowOwnerPID as String] as? pid_t == pid,
                  window[kCGWindowLayer as String] as? Int == 0,
                  let id = window[kCGWindowNumber as String] as? CGWindowID,
                  let values = window[kCGWindowBounds as String] as? [String: Any],
                  let bounds = CGRect(dictionaryRepresentation: values as CFDictionary),
                  bounds.width >= 100, bounds.height >= 80 else { continue }
            return TerminalWindow(pid: pid, id: id, bounds: bounds)
        }
        return nil
    }
}

private final class PetPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

private func send(_ line: String) {
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

private final class PetView: NSView {
    var sprite: NSImage?
    var label = ""
    var draggable = false
    private var dragStart: (mouse: NSPoint, origin: NSPoint)?
    private var didDrag = false

    // Pointer reactions and drag don't require a key window.
    override var needsPanelToBecomeKey: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        didDrag = false
        if draggable, let window { dragStart = (NSEvent.mouseLocation, window.frame.origin) }
    }

    override func mouseDragged(with event: NSEvent) {
        guard let dragStart, let window else { return }
        let mouse = NSEvent.mouseLocation
        let dx = mouse.x - dragStart.mouse.x
        let dy = mouse.y - dragStart.mouse.y
        guard didDrag || abs(dx) + abs(dy) >= 4 else { return }
        didDrag = true
        window.setFrameOrigin(NSPoint(x: dragStart.origin.x + dx, y: dragStart.origin.y + dy))
    }

    override func mouseUp(with event: NSEvent) {
        dragStart = nil
        if !didDrag && sprite != nil && bounds.contains(convert(event.locationInWindow, from: nil)) { send("pet") }
    }

    override func rightMouseDown(with event: NSEvent) { if sprite != nil { send("feed") } }

    override func draw(_ dirtyRect: NSRect) {
        guard let sprite else { return }
        let imageRect = NSRect(x: (bounds.width - 91) / 2, y: 18, width: 91, height: 99)
        sprite.draw(in: imageRect)
        let text = NSAttributedString(string: label, attributes: [
            .font: NSFont.systemFont(ofSize: 11, weight: .medium),
            .foregroundColor: NSColor.white,
        ])
        let size = text.size()
        let x = (bounds.width - size.width) / 2
        NSColor.black.withAlphaComponent(0.78).setFill()
        NSBezierPath(roundedRect: NSRect(x: x - 5, y: 0, width: size.width + 10, height: 17),
                     xRadius: 5, yRadius: 5).fill()
        text.draw(at: NSPoint(x: x, y: (17 - size.height) / 2))
    }
}

private struct Update: Decodable {
    let index: Int
    let label: String
    let frames: [String: String]?
}

private func windowPosition(_ target: TerminalWindow) -> (rect: NSRect, screen: NSScreen)? {
    guard let primary = NSScreen.screens.first else { return nil }
    // WindowServer uses top-left global coordinates; AppKit uses bottom-left.
    let rect = NSRect(x: target.bounds.minX, y: primary.frame.maxY - target.bounds.maxY,
                      width: target.bounds.width, height: target.bounds.height)
    let inside = NSPoint(x: rect.maxX - 1, y: rect.maxY - 1)
    return (rect, NSScreen.screens.first { $0.frame.contains(inside) } ?? primary)
}

private func detachedOrigin(near initialWindow: TerminalWindow?) -> NSPoint? {
    let position = initialWindow.flatMap(windowPosition)
    guard let area = (position?.screen ?? NSScreen.main)?.visibleFrame else { return nil }
    let fallback = NSPoint(x: area.maxX - panelSize.width - 8, y: area.maxY - panelSize.height - 8)
    guard let rect = position?.rect else { return fallback }
    let x = min(max(rect.maxX - panelSize.width, area.minX), area.maxX - panelSize.width)
    let y = min(max(rect.maxY - panelSize.height, area.minY), area.maxY - panelSize.height)
    return [NSPoint(x: rect.maxX + 8, y: y), NSPoint(x: x, y: rect.maxY + 8),
            NSPoint(x: rect.minX - panelSize.width - 8, y: y), NSPoint(x: x, y: rect.minY - panelSize.height - 8)]
        .first { area.contains(NSRect(origin: $0, size: panelSize)) } ?? fallback
}

private final class Companion {
    let target: TerminalWindow?
    let panel: PetPanel
    let view: PetView
    var frames: [String: NSImage] = [:]

    init(initialWindow: TerminalWindow?, detached: Bool) {
        target = detached ? nil : initialWindow
        let rect = NSRect(origin: .zero, size: panelSize)
        view = PetView(frame: rect)
        panel = PetPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        panel.becomesKeyOnlyIfNeeded = true
        panel.contentView = view
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .transient, .ignoresCycle]
        view.draggable = detached
        if detached, let origin = detachedOrigin(near: initialWindow) { panel.setFrameOrigin(origin) }
    }

    func update(_ update: Update) {
        let wasEmpty = view.sprite == nil
        if let encoded = update.frames {
            frames = encoded.compactMapValues { base64 in
                Data(base64Encoded: base64).flatMap { NSImage(data: $0) }
            }
        }
        view.sprite = frames[String(update.index)]
        view.label = update.label
        view.needsDisplay = true
        if wasEmpty || view.sprite == nil { follow() }
    }

    func follow() {
        guard view.sprite != nil else {
            if panel.isVisible { panel.orderOut(nil) }
            return
        }
        if let target {
            guard NSWorkspace.shared.frontmostApplication?.processIdentifier == target.pid,
                  let front = TerminalWindow.front(for: target.pid), front.id == target.id,
                  let (rect, screen) = windowPosition(front) else {
                if panel.isVisible { panel.orderOut(nil) }
                return
            }
            let area = screen.visibleFrame
            let x = min(max(rect.maxX - panelSize.width / 2 - 12, area.minX), area.maxX - panelSize.width)
            let y = min(max(rect.maxY - panelSize.height * 0.62, area.minY), area.maxY - panelSize.height)
            let origin = NSPoint(x: x.rounded(), y: y.rounded())
            if panel.frame.origin != origin { panel.setFrameOrigin(origin) }
        }
        if !panel.isVisible { panel.orderFrontRegardless() }
    }
}

private func run() {
    let app = NSApplication.shared
    let option = CommandLine.arguments.dropFirst().first
    let detached = option == "--detached"
    let front = NSWorkspace.shared.frontmostApplication
    let target = front.flatMap { $0.bundleIdentifier == rexBundle ? TerminalWindow.front(for: $0.processIdentifier) : nil }
    if !detached && target == nil {
        FileHandle.standardError.write(Data("Run /pets overlay from the frontmost Rex window so Pi can pin it.\n".utf8))
        exit(1)
    }
    if option == "--probe" {
        send("A frontmost Rex window is available without a permission request.")
        return
    }
    app.setActivationPolicy(.accessory)
    let companion = Companion(initialWindow: target, detached: detached)
    if !detached {
        let timer = Timer(timeInterval: 0.10, repeats: true) { _ in companion.follow() }
        RunLoop.main.add(timer, forMode: .common)
    }
    DispatchQueue.global(qos: .userInitiated).async {
        while let line = readLine() {
            guard let update = try? JSONDecoder().decode(Update.self, from: Data(line.utf8)) else { continue }
            DispatchQueue.main.async { companion.update(update) }
        }
        // Pi was closed or killed. Do not leave a desktop overlay behind.
        DispatchQueue.main.async { app.terminate(nil) }
    }
    send("ready")
    app.run()
}

run()
