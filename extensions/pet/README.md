# Pi pet on macOS

On interactive Pi startup on macOS, a detached desktop pet opens once the sprite loads. Drag it where you want; it stays put when you move Rex or switch apps. Run `/pet show` to reopen it after hiding it. The helper uses existing Swift command-line tools and needs no Accessibility or Screen Recording permission. See the [root README controls](../../README.md#desktop-pet-controls) for the full manual.

`/pet overlay` pins the pet to the frontmost Rex window's top-right corner. It follows that window's bounds, and hides when the window is no longer in front or Rex loses focus. It never silently switches to another window. To pin a different Rex window, hide the pet first and run `/pet overlay` from that window. `/pet detach` switches back to the independent desktop pet. `/pet widget` opens the in-terminal version.

`/pet choose` changes the sprite without changing the mode. `/pet hide` closes the pet. Closing or reloading Pi also closes it.

Manual check: drag the detached pet and verify it stays put as you move Rex. Click both ways and type in Pi without clicking Rex again. Start a Pi turn that uses a tool and verify the activity label changes. In pinned mode, leave space above and to the right of Rex, then verify the pet follows its corner as you move and resize the window.
