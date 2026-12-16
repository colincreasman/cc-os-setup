# cc-os-setup

My complete macOS shell setup: zsh + [Powerlevel10k](https://github.com/romkatv/powerlevel10k),
fzf-driven completion and history, an `eza`-based `ls`, and the `chaf-dynamic`
Terminal.app profile.

> On Windows? The PowerShell equivalent of all of this lives in [`windows/`](windows/README.md).
> Using WSL? The Linux setup in [`wsl/`](wsl/README.md) shares the Mac zsh prompt,
> aliases and widgets, with Windows clipboard and Terminal integration.

## Fresh Mac, from zero

```sh
git clone https://github.com/colincreasman/cc-os-setup.git ~/Personal/Repos/cc-os-setup
cd ~/Personal/Repos/cc-os-setup && ./install.sh
```

Then **quit Terminal.app entirely (⌘Q) and reopen it.** That's it.

The repo can be cloned anywhere — `.zshrc` resolves its own location through
the symlink, so no paths need editing.

## What `install.sh` does

1. Installs Homebrew if missing, then everything in `Brewfile`
   (including the Nerd Fonts the prompt and Terminal profile need).
2. Clones `powerlevel10k`, `zsh-z` and `fzf-tab` into `plugins/` (gitignored).
3. Pre-fetches **`gitstatusd`**, the daemon behind Powerlevel10k's git segment.
   It isn't bundled with the p10k repo, so without this the first prompt either
   stalls downloading it or errors with *"gitstatus failed to initialize"*.
4. Symlinks every file in `home/` into `$HOME`. Existing real files are moved to
   `<file>.bak-<timestamp>` first — nothing is ever deleted.
5. Imports `terminal/chaf-dynamic.terminal` and makes it the default profile.
6. Links `~/.config/karabiner` to `mac/karabiner/` (Karabiner-Elements remaps).
7. Best-effort extras: a baseline pyenv Python, rustup, the ipython `custom`
   profile used by the `ipy` alias.
8. VS Code: installs the [rust-analyzer lazy start](vscode/rust-analyzer-lazy-start/)
   and [fuckOff mode](vscode/fuckoff-mode/) extensions into every profile, links
   `vscode/keybindings.json`, and merges `vscode/user-settings.jsonc` into the user settings (see
   [VS Code](#vs-code)).
9. **Verifies every runtime dependency** and prints a pass/fail list, so you find
   out immediately instead of via a broken prompt.

It is idempotent — re-run it any time to pick up changes or update plugins.
Flags: `--no-brew`, `--no-terminal`, `--no-extras`, `--no-vscode`.

## Why it works out of the box

The prompt has three dependencies that aren't just "clone a repo", and each is
handled automatically:

| Requirement | Why | Handled by |
| --- | --- | --- |
| `gitstatusd` binary | Powers the `vcs` (git) prompt segment; not shipped in the p10k clone | Pre-fetched in step 3 |
| A Nerd Font | `.p10k.zsh` sets `POWERLEVEL9K_MODE=nerdfont-v3`, and the Terminal profile requests `JetBrainsMonoNLNFM-Light` by name — without it icons render as tofu boxes | `font-jetbrains-mono-nerd-font` + `font-meslo-lg-nerd-font` in the `Brewfile` |
| `zsh-autosuggestions`, `zsh-syntax-highlighting`, `fzf`, `eza` | Sourced/called directly by `.zshrc` and the aliases | `Brewfile` |

`zsh-z`, `fzf-tab` and `powerlevel10k` are plain git clones (step 2).
`compinit` runs with `-i` so a fresh Mac's group-writable Homebrew directories
can't block your first shell on an interactive prompt.

## Layout

| Path | What it is |
| --- | --- |
| `home/` | Dotfiles symlinked into `$HOME` (`.zshrc`, `.zshenv`, `.zprofile`, `.p10k.zsh`, `.vimrc`, `.bashrc`, `.tmux.conf`) |
| `zsh/aliases.zsh` | All aliases — git, eza/ls, navigation |
| `zsh/functions.zsh` | Functions and ZLE widgets — ghost-text history, `pyinit`, `fzfinit`, `setkeybindings` |
| `zsh/local.zsh` | **Not tracked.** Machine-specific config, sourced last |
| `terminal/` | Exported Terminal.app profile |
| `mac/` | Exported Shortcuts — double-click a `.shortcut` to import it |
| `mac/karabiner/` | Karabiner-Elements config; `~/.config/karabiner` is a symlink to it |
| `vscode/user-settings.jsonc` | VS Code user settings that keep big repos responsive; merged in by `install.sh` |
| `vscode/settings-overlay.py` | Layers VS Code settings files (`merge`/`diff`) |
| `vscode/*.local.jsonc` | **Not tracked.** Machine-specific settings overlays |
| `vscode/keybindings.json` | VS Code keybindings; symlinked into the default profile and every profile with its own keybindings |
| `vscode/fuckoff-mode/` | VS Code extension behind the one-key distraction-free toggle (see its README) |
| `vscode/rust-analyzer-lazy-start/` | VS Code extension that starts rust-analyzer only when a Rust file is open (see its README); installed by `install.sh` |
| `plugins/` | **Not tracked.** Cloned by `install.sh` |
| `Brewfile` | Curated package list |
| `install.sh` / `capture.sh` | Apply the repo to a Mac / pull live state back into the repo |

## Machine-specific config

Anything that shouldn't be public — work paths, corporate proxies, private SDK
locations — goes in `zsh/local.zsh`, which is gitignored and sourced at the end
of `.zshrc`. `zsh/local.zsh.example` shows the pattern; `install.sh` seeds a copy
if you don't already have one. Edit it with `l,`.

## VS Code

`install.sh` merges [`vscode/user-settings.jsonc`](vscode/user-settings.jsonc) into
VS Code's user settings: those keys win and everything else you have set is kept.
They stop language servers from indexing whole workspaces, keep build output
(`target/`, `bazel-*`, `node_modules`, caches) out of the file watcher and search,
and start rust-analyzer only when a Rust file is open, through the
[rust-analyzer lazy start](vscode/rust-analyzer-lazy-start/) extension.

`alt+shift+p` toggles [fuckOff mode](vscode/fuckoff-mode/): no squiggles, hovers,
suggestions, AI ghost text, line numbers or status bar, and rust-analyzer stopped, while
go to definition/references/rename keep working through ripgrep. The keybindings live
in [`vscode/keybindings.json`](vscode/keybindings.json), so editing them in VS Code edits
the repo.

Some checkouts re-create `.vscode/settings.json` from a shared file on every sync
(e.g. a `repo` manifest `<linkfile>`), which wipes local edits. Keep yours in a
gitignored `vscode/<name>.local.jsonc` and rebuild the real file after each sync:

```sh
vscode/settings-overlay.py merge <shared settings.json> vscode/<name>.local.jsonc -o <checkout>/.vscode/settings.json
```

Overlay keys replace the shared ones, objects such as `search.exclude` merge key
by key, and `null` deletes a key. To start an overlay from edits you already made
to the shared file, diff it against the committed version:

```sh
git -C <repo> show HEAD:<path>/settings.json | vscode/settings-overlay.py diff - <path>/settings.json -o vscode/<name>.local.jsonc
```

Put the `merge` line in a function in `zsh/local.zsh` and call it after your sync command.

Day to day, that means:

- To change one of that checkout's settings **permanently**, edit your
  `vscode/<name>.local.jsonc`, then re-run the `merge` (or just your next sync).
- A change made in VS Code's Settings screen on the **Workspace** tab works until the
  next sync, then it's gone.
- Settings on the **User** tab live outside the checkout and aren't affected.

## Keeping the repo in sync

The dotfiles are symlinks, so editing `~/.zshrc` *is* editing the repo — just
commit. Two things live outside the filesystem and need `./capture.sh`:

```sh
./capture.sh   # re-exports the Terminal profile + writes Brewfile.generated
```

Diff `Brewfile.generated` against `Brewfile` when you've installed new packages.

## Key bindings

Set by `setkeybindings` in `zsh/functions.zsh`:

| Keys | Action |
| --- | --- |
| `Up` / `Down` | Browse history as dim ghost text, filtered by what's typed — the real buffer is never touched |
| `Ctrl+R` | Search history with fzf; the pick is inserted for editing or running with Enter |
| `Ctrl+Space` | Accept the whole suggestion |
| `Opt+Space` | Accept one word |
| `Ctrl+X` | Expand the alias under the cursor |
| `Opt+-` | Redo |
| `Shift+Left/Right` | Extend or shrink the command-line selection by character |
| `Opt+Shift+Left/Right` | Extend or shrink the command-line selection by word |
| `Opt+C` | Copy the shell selection, or the text from the cursor onward if nothing is selected |

Use `Opt+C` for these shell selections, then `Cmd+V` to paste. `Cmd+C` copies
Terminal's native mouse selection, not the highlighted region managed by zsh.
Typing or pasting replaces the shell selection.

`setkeybindings classic` restores plain fzf-history behavior live, no reload needed.

tmux mouse reporting is disabled so Terminal.app can make native text selections
when the application does not handle the mouse itself. Mouse-driven tmux pane
controls are disabled; keyboard copy mode is still available with the prefix
followed by `[`.

Applications such as Copilot still handle their own selections, so Terminal's
**Copy** menu may remain disabled. Both OSC 52 clipboard requests and
`tmux load-buffer` copies (used by Copilot) are copied through macOS `pbcopy`,
so `Cmd+V` pastes the selected text instead of stale clipboard contents.

From the Terminal profile:

| Keys | Action |
| --- | --- |
| `Ctrl+Up/Down` | Send Page Up/Down to terminal applications (e.g. scroll the Copilot CLI timeline) |
| `Ctrl+Shift+Up/Down` | Page up/down in Terminal scrollback |
| `Ctrl+Opt+Cmd+Up/Down` | Line up/down |
| `Ctrl+Shift+Opt+Up/Down` | Line up/down |
| `Ctrl+Shift+Opt+Cmd+Up/Down` | Top / bottom of scrollback |

macOS claims `Ctrl+Up` (Mission Control) and `Ctrl+Down` (Application Windows)
system-wide. If they don't scroll, clear or remap them in **System Settings >
Keyboard > Keyboard Shortcuts > Mission Control**.

`install.sh` re-syncs `keyMapBoundKeys` from `terminal/chaf-dynamic.terminal`
into the live profile on every run. Terminal.app rewrites its own settings on
quit, so if the bindings ever revert, re-run `./install.sh --no-brew --no-extras`.

## Keyboard remaps (Karabiner-Elements)

I bounce between Windows and Mac, so a few Mac shortcuts kept biting me. Terminal.app
and macOS can't remap these on their own (a terminal suspends a job off a single
control byte, and ⌘Q is wired into every app), so
[Karabiner-Elements](https://karabiner-elements.pqrs.org) rewrites the keys before any
app sees them. The rules live in [`mac/karabiner/karabiner.json`](mac/karabiner/karabiner.json):

| Keys | Where | What it does now |
|------|-------|------------------|
| `Ctrl+Z` | Terminal | **undo** at the zsh prompt (sends `Ctrl+-`, zsh's built-in undo) — no more accidental suspends |
| `Ctrl+Shift+Z` | Terminal | **redo** (sends `Option+-`, bound to `redo` in `functions.zsh`) |
| `Option+Z` | Terminal | **suspend** the running job, i.e. the old `Ctrl+Z` (`fg` brings it back) |
| `Ctrl+H/W/U/K/S`, `⌘S` | Terminal | **do nothing** — Copilot CLI's delete-char/word/line keys can't fire on a home-row-mod misfire (Backspace still works; the zsh `Ctrl+U`/`Ctrl+K` cursor moves go too) |
| `Ctrl+C` | Terminal | **interrupts only on a double-tap** (second press within 0.5 s) — a single fat-fingered press does nothing |
| `⌘Q` | Everywhere | **quits only on a double-tap** (second press within 0.5 s) — a single press does nothing |
| `⌘H` / `⌘M` | Everywhere | **do nothing** — no more accidental hide/minimize (the app and Window menus still work) |
| `⌥⇧S` | Everywhere | runs the **Screenshot + Text to Clipboard** shortcut (see [Shortcuts](#shortcuts)) |
| `⌘⇧S` | Windows App | goes to the remote PC as **`Win+Shift+S`** (Windows Snipping Tool) instead of taking a Mac screenshot; every other app keeps the macOS screenshot. Karabiner re-sends it with the `fn` flag, which macOS's ⌘⇧S hotkey ignores and Windows drops |
| `🌐 Globe` (`fn`) | All keyboards | acts as **Control** |
| `Caps Lock` | All keyboards | acts as **Escape** |
| `F1`–`F12` | Non-Apple keyboards | *(rule saved but switched off)* when on, they stay real F-keys instead of brightness/volume keys |

The Terminal rules rely on the `chaf-dynamic` profile's **Use Option as Meta key**
setting, which is already saved in the profile. The config also pins Karabiner's virtual
keyboard type to ANSI (U.S. layout), so it doesn't ask you to pick one on first launch.

**macOS's Modifier Keys setting does nothing while Karabiner runs.** Karabiner takes
over every keyboard, so **System Settings → Keyboard → Keyboard Shortcuts → Modifier
Keys** no longer reaches them. The Globe → Control and Caps Lock → Escape remaps are
Karabiner *simple modifications* (Simple Modifications tab, "For all devices") —
change them there, not in System Settings.

**One-time approval on a new Mac** (macOS won't let a script do this):
`install.sh` opens Karabiner-Elements; follow its prompts. In **System Settings →
General → Login Items & Extensions**, allow Karabiner's background items and turn on its
driver extension. In **Privacy & Security → Input Monitoring** (and **Accessibility** if
it asks), turn on **Karabiner-Core-Service**.

**Changing a rule:** edit it in Karabiner's settings window (Complex Modifications) or
in `mac/karabiner/karabiner.json` directly — Karabiner reloads it automatically either
way, and the change shows up in `git status`.

## Shortcuts

`mac/Screenshot + Text to Clipboard.shortcut`: drag-select part of the screen, and
the image goes to the clipboard, then any text recognized in it (two clipboard
history entries). Double-click it to import, then bind a key to
`shortcuts run 'Screenshot + Text to Clipboard'` — mine is `Opt+Shift+S`, through
a Karabiner-Elements rule.

## Handy aliases

`z,` `a,` `f,` `l,` open `.zshrc` / aliases / functions / local config in the
editor; `zc` cds to this repo; `src` reloads the shell.
