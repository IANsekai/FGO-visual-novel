# Bundled story renderer

This directory contains the AGPL-3.0-only ADV renderer adapted from
[SkyDream01/FGO_Reader](https://github.com/SkyDream01/FGO_Reader), commit
`5a8e58750885a9afb6bbbcc865258259d621333d`.

`src/engine/` is this project's integration layer. It compiles the CN scripts
that are already selected by the main application, opens the upstream
`ReaderView` in a Shadow DOM host and reports engine progress back to the
existing save system. The production bundle is written to
`src/renderer/reader/engine.js` and loaded by the original title/resource
manager renderer.

Build with `npm run build:reader` from the repository root.
