# Architecture

## Components

- `apps/plugin/plugin.template.cjs`: BetterDiscord lifecycle and narrow iframe bridge. Optional code-block context-menu action. No process launch or network self-botting.
- `packages/ui`: React application, Monaco models/workers, Yjs bindings, terminal view, local LSP client, project and sharing flows.
- `apps/companion`: loopback HTTP/WebSocket service, scoped files, Git/process operations, PTY, Node inspector, language-server framing, preview and productivity tools.
- `apps/relay`: authenticated collaboration rooms, per-file Yjs documents, membership/invitations, review suggestions, checkpoints, and bearer artifacts.
- `packages/shared`: bounded HTTP utilities, crypto identifiers, serialization locks, and SQLite storage.

The browser and plugin run the same UI bundle. The plugin embeds the HTML and all worker sources inside one readable generated `.plugin.js` file. Workers are created from local Blob URLs. The plugin loads the editor only when opened. Scratchpads require no companion or relay.

## Data and protocols

HTTP requests use JSON and `Authorization: Bearer …`. WebSocket credentials are sent in the first message and must arrive within five seconds; they are not put in the URL. Health and handshake responses expose protocol version `1`. This alpha requires matching release versions rather than implementing cross-major-version translation.

The local service authorizes roots at startup. Text-file revision hashes are SHA-256 over UTF-8 bytes. Writes require the expected hash, and null means the file must not already exist. Root operations are not provided to relay guests. Multi-file application preflights every base, rechecks each actual write, and reports partial results when an external writer races it.

Each session file has an immutable session ID and path. A Yjs document contains one `Y.Text` named `text`. Structural file operations are not yet collaborative. Incoming updates are checked against a candidate document, persisted to SQLite, then applied/broadcast and acknowledged. This prevents a success acknowledgment before persistence. The client tracks pending acknowledgment state per document. Offline in-memory edits merge after an authorized reconnect; reloading recovers a private copy instead of retaining access credentials.

Presence is ephemeral and attributed by the server. Comments contain a source revision and line. Suggestions are full-file replacements that the owner can apply only against the original content revision. Checkpoints are immutable file manifests with content hashes. Git history remains independent from collaboration checkpoints.

SQLite stores typed JSON records with primary keys `(kind,id)` and WAL enabled. A single service process owns each database. This is intentionally a simple small-group deployment, not a sharded multi-region architecture. Migration tooling beyond the initial schema is not implemented.

## Lifecycle

Disabling the plugin removes its launcher, iframe, styles, listeners, and context patch. Destroying the frame disconnects its sockets. PTYs and LSP processes are scoped to their socket and terminate on close. Local tasks have independent bounded lifetimes; the companion shutdown stops them. Node debugging sessions also have an independent five-minute cap.

The relay can outlive the host companion. Shared text remains available while local execution is disconnected. Session permissions, local project trust, Git state, and voice participation are independent concepts.

## Build and development

`npm run build` uses esbuild, bundles Monaco's editor/TypeScript/JSON/CSS/HTML workers, emits `dist/index.html`, then embeds it in the plugin template. Production scripts are not minified. Dependency notices remain in bundles and the source release contains a license inventory.

Most correctness tests operate on real local HTTP/WebSocket services and temporary repositories. Browser tests use real Chromium and exercise the compiled artifact, including the actual plugin class in a minimal BetterDiscord API host harness. Container tests use a real Docker daemon and installed Node image.
