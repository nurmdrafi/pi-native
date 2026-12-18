# Pi pets on macOS

Use `/pets` for all companion controls. The singular `/pet` command is not registered. Use `/pets pet` or `/pets feed` for reactions.

Interactive Pi processes on macOS share one desktop pet. It reflects the most active connected session, showing unanswered prompts before ready or running work, and using the most recent change to break ties. If the Pi process hosting the window exits, another connected session reopens it. Drag the detached pet where you want; it stays put when you move Rex or switch apps. The helper uses existing Swift command-line tools and needs no Accessibility or Screen Recording permission. See the [root README controls](../../README.md#desktop-pet-controls) for the full manual.

`/pets overlay` pins the pet to the frontmost Rex window's top-right corner. It follows that window's bounds, and hides when the window is no longer in front or Rex loses focus. It never silently switches to another window. Pinning is available from the Pi process hosting the pet. To pin a different Rex window, hide the pet first and run `/pets overlay` from that window. `/pets detach` switches back to the independent desktop pet. `/pets widget` opens the in-terminal version.

`/pets choose` previews the highlighted sprite above the list. Rex normally shows a larger Kitty image; terminals without Kitty graphics use the compact half-block preview. Use the arrow keys or pointer to browse, Enter to select, and Escape to cancel. Choosing does not change the display mode. `/pets hide` closes the shared window for all connected sessions. Use `/pets show` to reopen it or rejoin it from a session that was hidden. `/pets toggle` shows or hides it without holding the prompt while the desktop pet starts. Like [Codex's terminal controls](https://learn.chatgpt.com/docs/pets#choose-a-terminal-pet), `/pets` opens the picker, `/pets NAME` selects directly, and `/pets off` hides the pet.

Pi processes started before shared ownership was added do not join the hub. To remove a legacy pet without ending a Pi session, try `/pets hide` in the session that owns it. If that fails, verify which `Overlay.swift` helper belongs to that older Pi process and stop only that helper, not Pi.

Manual check: start two fresh Pi processes and verify there is one desktop pet. Start a turn in each process in turn and verify the pet shows activity from both. Exit the process that launched the pet first and verify the remaining process reopens it. Then try `/pets choose` in Rex and verify the preview follows the highlighted row before you confirm. In pinned mode, verify the pet follows the Rex window as you move and resize it.

Focus check: run `/pets toggle` and immediately type in Pi without clicking the terminal. Clicking or dragging the pet must not make its panel the key window.
