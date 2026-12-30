# Third-party notices

## FGO_Reader / CHRONICLE

This project's story renderer is based on and incorporates source code from
[SkyDream01/FGO_Reader](https://github.com/SkyDream01/FGO_Reader).

- Copyright: SkyDream01 and FGO_Reader contributors
- License: GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)
- Upstream commit incorporated: `5a8e58750885a9afb6bbbcc865258259d621333d`
- Upstream files are kept under `reader/src/` together with the project's
  renderer adapter. The upstream application's library, download and Android
  entry points are not used by this desktop application; the ADV compiler,
  executor, timeline, stage composition, audio channels and reader view are
  vendored as the rendering engine.

Modifications made by this project include:

- mounting the reader inside an isolated Shadow DOM host with its own stylesheet;
- bridging story selection, script loading and local resource URLs to this
  project's existing Electron shell, D-drive resource store and title/save UI;
- exposing engine progress to the existing save system;
- replacing translation/online-library entry points with this project's own
  catalog and reading flow.
- removing the Android/Capacitor runtime for the Windows desktop target and
  teaching the desktop build to resolve `/atlas-api` against the Atlas host;
- correcting upstream `[skip true]` handling: the script flag now grants skip
  permission instead of activating an automatic fast-forward that could run
  past unread dialogue;
- making the bundled SVG effect assets Vite-imported so they survive an IIFE
  desktop bundle.

The full license text is in [LICENSE](./LICENSE). The corresponding source is
distributed in this repository, including the vendored engine source under
`reader/src/`, to satisfy the AGPL's source-availability requirements.

The upstream vendor tree also contains small third-party components under
`reader/third_party/fgogotran` (Apache-2.0) and
`reader/third_party/atlasacademy-apps` (MIT). Their original license and
source-attribution files are retained alongside those components.

This project is not affiliated with TYPE-MOON, Lasengle, Aniplex, Atlas
Academy or the FGO_Reader author. Game assets are not included in the source
distribution and are downloaded from their respective public sources by the
user.

## Reader typography

The embedded reader bundles **Noto Serif SC Medium** (Noto Serif CJK SC),
provided by Google / Adobe under the SIL Open Font License 1.1. The bundled
font is used for the choice bars, dialogue text and speaker plate. Its
license text is included alongside the renderer asset at
`src/renderer/assets/fonts/OFL.txt`.
