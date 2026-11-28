# Verification report

Validated in the Linux workspace on **2026-11-28**, using Node.js **24.22.3**, system Chromium, and Docker **29.9.2**.

## Results

| Check                                          | Result                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `npm run typecheck`                            | Passed                                                           |
| `npm test`                                     | **26 passed**, 0 failed, 0 skipped                               |
| `npm run build`                                | Passed; standalone HTML and single-file plugin produced          |
| `npm run test:ui`                              | **5 passed**, 0 failed                                           |
| `npm run test:docker`                          | **1 passed**, 0 failed, 0 skipped                                |
| `node --check dist/WrkCord.plugin.js` | Passed                                                           |
| `npm audit --omit=dev`                         | 0 known dependency vulnerabilities reported at verification time |

**32 automated tests passed in total.** Dependency audit results are not an independent security audit.

WrkCord 0.1.1 rebrand verification: type checking, rebuilding, and all five browser workflows passed again. The plugin workflow additionally verifies the WrkCord label and loading a draft from the legacy `DiscordWorkbench` recovery namespace. Persistent identifiers and data locations remain compatible with 0.1.0.

## Exercised behavior

Service tests use real HTTP/WebSocket connections, temporary repositories, native PTYs, actual Node debugging, and SQLite databases. They cover one-time pairing, origin/host rejection, token revocation, traversal and symlink rejection, concurrent save conflicts, file creation/rename/recovery, UTF-8 and size boundaries, ignore rules, secret publication checks, process argument boundaries, cancellation, Git stage/commit, notes/drafts, sandboxed preview headers, applying snapshots against expected revisions, Node breakpoints/evaluation, scoped filesystem watches, LSP framing and socket isolation, online database backup/rollback, relay restart persistence, invitation consumption, concurrent CRDT editing, role enforcement, revoked live access, revision-checked suggestions, artifact revocation, shared-document schema restrictions, and session deletion.

Browser tests exercise the compiled release:

1. Pair a companion, open/edit/save/search a project file, then recover an unsaved buffer after reload.
2. Grant project trust, send real PTY input, and run a passing Node task.
3. Create and join a two-browser session, synchronize edits, force disconnection, edit offline, reconnect and merge, save a checkpoint, and revoke the guest.
4. Execute the actual plugin class in a BetterDiscord API harness, pair through its opaque iframe, invoke its code-block context-menu action, verify real TypeScript diagnostics from bundled workers, and repeat disable/enable cleanup.
5. Create an artifact link, open it in another browser without the plugin, revoke it, and verify that reopening the link is denied.

The Docker test uses the real `node:22-alpine` image, downloaded explicitly for testing. It verifies a frozen snapshot's content hash, absence of a host test secret, loopback-only networking, zero effective Linux capabilities, a nonwritable container root, and writable temporary storage. The tested image resolved to:

```text
sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
```

## Revisions made during verification

- Pinned a compatible Monaco version after the newest package changed export paths.
- Removed artifact-management metadata from reader responses.
- Corrected iframe form permissions while keeping an opaque origin and CSP restrictions.
- Improved accessible names and reliable control targeting.
- Fixed disk-conflict reload to retain the latest expected revision.
- Tracked collaboration acknowledgments per document rather than clearing all pending edits indiscriminately.
- Preserved old session buffers privately when changing rooms.
- Handled artifact/invitation hash changes in an already-open window.
- Added scoped external-file watches and tested reconnect/offline convergence.
- Included runtime dependency license texts in the generated plugin and source release.

## Not verified / not claimed

- No actual Discord desktop installation was available; the host harness does not prove compatibility with any particular Discord/BetterDiscord build.
- macOS and Windows installations, PTY binaries, filesystem behavior, and Git workflows were not tested.
- External language-server transport was tested with a protocol fixture; each real Python/Go/Rust/Java server still needs its own compatibility validation.
- No real voice call, screen sharing, Discord Activity, bot/OAuth integration, or VS Code extension host was tested or implemented.
- No large-repository performance, memory budget, multi-region deployment, hostile-tenant execution, load/SLA, or independent penetration-test claim is made.
- Native signing, installers, store approval, and automatic updating are not included.

The tested artifact is an implementation alpha. See [FEATURES.md](FEATURES.md) before treating any part of the original blueprint as delivered.
