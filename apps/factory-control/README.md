# Factory control app

A Rust workspace, separate from the JavaScript workspace in `packages/`.

- `core/` (`factory-control-core`): the logic library. It has no UI
  dependencies, so it builds and tests on Linux.
- `app/` (`factory-control`): the app program: first screen: choose the factory folder (native picker, recent folders), the app pairs by itself from `.dispatcher/connection.json` and keeps the token per folder in the Keychain; manual connection screen (host, port, token; the
  token in the macOS Keychain, host and port in a small config file), then a window with a
  sidebar over placeholder pages. The UI is thin; the logic is in `core/src/connection.rs`.
  The pages read the factory folder's files and never call the server. The server client is
  used only for the dispatcher state and buttons, task and project writes, and Claude sessions;
  the app pairs when a folder opens and tries again every few seconds while control is not connected.

Page specs and the shared design choices: [docs/page-specs.md](docs/page-specs.md).

## Component library

- gpui-kit `=0.12.0`, pinned exactly in `app/Cargo.toml`; `Cargo.lock` is committed.
- It brings GPUI as `gpui-pre` 0.3.15 (the only GPUI source; none is added directly).
- It needs Rust 1.100.1 or newer in practice: its dependencies fail on 1.85
  (MSRV up to 1.92), and gpui-pre uses `slice::as_array` (1.93) and
  `trim_prefix` (stabilised after 1.97). `rust-toolchain.toml` pins 1.100.1.

## Linux status

Verified on Linux (aarch64, Debian 12), with the Rust 1.100.1 toolchain:

- `cargo check -p factory-control` and `cargo clippy --workspace --all-targets -- -D warnings` pass,
  so the library and the app compile, but only after installing the system packages:
  `pkg-config libfontconfig-dev libxkbcommon-dev libxkbcommon-x11-dev libwayland-dev
  libxcb1-dev libx11-xcb-dev libvulkan-dev libssl-dev`. Without `pkg-config` and
  fontconfig the build fails in `yeslogic-fontconfig-sys`.
- `cargo test` (default member: `core` only) builds and passes without the library
  or any system package.

Not verified: running the app (no display or GPU here), so the empty window has
not been seen on Linux or macOS. The macOS check is by hand in a later task. Other
Linux distributions and x86_64 were not tried.

## Build and test

Run from this folder with the toolchain pinned in `rust-toolchain.toml`:

```sh
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace   # also builds the app: needs the Linux packages above
cargo test               # logic library only
cargo run -p factory-control
```

## Opening the downloaded app on macOS

The release workflow produces `factory-control-macos.zip`. The app is signed ad hoc and not
notarized, so macOS blocks it after a browser download ("Apple could not verify ... is free of
malware"). The zip also holds `open-app.sh`: unzip, then in Terminal run

```sh
bash open-app.sh
```

from the unzipped folder. It removes the quarantine mark from `Factory Control.app` and opens it.
Run it with `bash`: double-clicking the script gets the same warning.
