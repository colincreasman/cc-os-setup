# rust-analyzer lazy start

rust-analyzer starts as soon as a folder contains a `Cargo.toml`, even when no
Rust file is open, and then keeps rebuilding build scripts and proc macros in
the background. This extension waits for you to need it instead:

- With `"rust-analyzer.initializeStopped": true`, rust-analyzer's server stays
  off when VS Code opens.
- This extension starts it the first time a `.rs` file is opened.
- Once no Rust tabs have been open for `rustAnalyzerLazyStart.idleStopMinutes`
  (default 10, `0` turns auto-stop off), it stops the server and frees its RAM.

Without `initializeStopped` set, the extension does nothing.

`install.sh` packages and installs it. By hand:

```sh
cd vscode/rust-analyzer-lazy-start
npx --yes @vscode/vsce package --allow-missing-repository --skip-license -o /tmp/ra-lazy.vsix
code --install-extension /tmp/ra-lazy.vsix --force
```
