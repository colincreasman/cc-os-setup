# fuckOff mode

One key (`alt+shift+p` in [`../keybindings.json`](../keybindings.json)) strips VS Code down
to the text and you: no squiggles, problems, hovers, lightbulbs, inlay hints, code lens,
suggestions, Copilot ghost text, line numbers, rulers, breadcrumbs, status bar or file
decorations. Syntax colors stay. Press it again and everything comes back as it was.

- **Fast:** every setting is written to your profile's `settings.json` in one edit, so
  VS Code reloads its configuration once (about 1 s). Toggling 30+ settings one at a time,
  as the old `rebornix.toggle` bindings did, took a minute or more.
- **Exact restore:** when it turns on, it saves your current value of each setting it
  changes and puts those back when it turns off. There's no second list of "normal"
  values to keep in sync.
- **Lightweight:** rust-analyzer is stopped while it's on (`fuckOff.stopServers`).
  [rust-analyzer lazy start](../rust-analyzer-lazy-start/) won't restart it until fuckOff
  mode is switched off.
- **Navigation without a language server:** while it's on, go to definition,
  references, hover and rename are answered by ripgrep, so your usual keys
  (`ctrl+d`, `ctrl+r`, `alt+x`, `ctrl+cmd+r`) keep working. Nothing pops up on its own.
  Results come from text search: definitions are found with per-language patterns
  (Rust, Kotlin, Python, TS/JS, Go), local bindings in the current function win, and
  Rust searches the Cargo workspace plus its `path` dependencies. Rename always opens
  the Refactor Preview so you can untick matches that aren't the same symbol.
  Turn it off with `fuckOff.grepNavigation: false`.

## Changing what it hides

The list lives in [`../keybindings.json`](../keybindings.json), in the `alt+shift+p` entry
under `"settings"` (open it from VS Code with **Preferences: Open Keyboard Shortcuts
(JSON)**). Each line is one setting and the value it gets while fuckOff mode is on:

```jsonc
"editor.lineNumbers": "off",           // hides line numbers
"workbench.statusBar.visible": false,  // hides the status bar
```

- To keep something visible in fuckOff mode, delete its line.
- To hide something extra, add a line, e.g. `"editor.minimap.enabled": false,`.
- Never write the "normal" values anywhere: it saves whatever you had when it turns on
  and puts that back when it turns off.
- The change takes effect the next time you turn fuckOff mode on (toggle off and on if
  it's already on).

The **fuckOff mode** output channel logs each toggle and how long it took.

`install.sh` installs it (`npm install` + `vsce package`) into every VS Code profile.
