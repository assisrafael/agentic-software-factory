# Factory control app

A Rust workspace, separate from the JavaScript workspace in `packages/`.

- `core/` (`factory-control-core`): the logic library. It has no UI
  dependencies, so it builds and tests on Linux.
- `app/` (`factory-control`): the app program. It only prints a placeholder
  for now; the window code, which needs macOS, comes later.

## Build and test

Run from this folder with the toolchain pinned in `rust-toolchain.toml`:

```sh
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo run -p factory-control
```
