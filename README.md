# WrkCord

[Website & launch film](https://ll2Rawll.github.io/WrkCord/) · [Download v0.1.1](https://github.com/ll2Rawll/WrkCord/releases/tag/v0.1.1) · [Feature inventory](docs/FEATURES.md)

Previously named Discord Workbench. This release updates the name to **WrkCord**.

A working BetterDiscord development-workstation **alpha**: a bundled Monaco editor, a local Node.js companion, and a separately hosted collaboration relay. The services also expose the same interface in a browser.

This repository implements a substantial, tested portion of the product blueprint. It is **not a complete VS Code replacement**, an approved BetterDiscord listing, or a finished implementation of every roadmap feature. See [the feature inventory](docs/FEATURES.md) for precise boundaries.

## Quick start

Requirements: **Node.js 24 or newer**, npm, and Git for source-control operations. Docker is optional for isolated tasks. Terminals use the optional `node-pty` package; a supported prebuilt binary or your platform's native build tools are required.

```sh
npm ci
npm run build
npm run companion -- --root /absolute/path/to/your/project
```

The release archive already contains `dist/`, so rebuilding is optional when using that archive. Start the companion from the extracted repository directory. Quote paths containing spaces. Authorize more folders by repeating `--root`.

The companion prints a **one-time pairing code** and listens at `http://127.0.0.1:38473`. It does not expose your machine to other devices. You can test the interface at that address before installing the plugin.

1. Copy `dist/WrkCord.plugin.js` into the folder opened by **Discord → Settings → BetterDiscord → Plugins → Open Plugins Folder**.
2. Enable **WrkCord**.
3. Click the floating **WrkCord** button, or press **Ctrl+Shift+W** while focus is in Discord.
4. Choose **Connect**, enter the companion URL and its current pairing code.
5. Open a file from Explorer. Use **Save** or **Ctrl/Cmd+S**.
6. Explicitly trust the selected project before running local terminals, Git, a debugger, language servers, previews, or API/database tools.

The generated plugin is approximately 25 MiB because Monaco, its workers, React, and terminal dependencies are bundled rather than loaded from a CDN. It contains no process-spawning code; development processes run in the companion.

**Upgrading from DiscordWorkbench:** disable and remove the old `DiscordWorkbench.plugin.js` before enabling `WrkCord.plugin.js`; do not run both together. Keep its recovery configuration. WrkCord intentionally retains the `DiscordWorkbench` recovery namespace, browser storage keys, service identifiers, environment variables, and `.discord-workbench` data directories so existing drafts and projects remain accessible.

BetterDiscord is an unofficial Discord modification. Its published submission rules currently exclude automatically generated plugins and impose additional packaging restrictions. This build is a local/manual distribution, **not an approved store submission**. Real Discord integration still needs validation on your installed client version.

## Collaboration

In another terminal:

```sh
npm run relay
```

The relay listens on `http://127.0.0.1:38474` and prints an administrator credential. In WrkCord, open **Sessions → Create session**, enter that URL and credential, and inspect the list of open buffers being uploaded.

- Create a viewer, reviewer, or editor invitation. Invitations expire after one hour and are single-use.
- Invitations and artifact access credentials are placed in URL fragments, not HTTP query strings. The app removes the fragment after reading it.
- A browser user can open an invitation without BetterDiscord.
- A relay running on `127.0.0.1` is reachable only on that computer. For teammates on other machines, deploy the relay behind HTTPS/WSS and use its real hostname. See [operations](docs/OPERATIONS.md).
- Discord voice remains Discord's normal voice call. Session membership does not depend on voice membership. Open the session layout for participants, follow mode, review comments, suggestions, and checkpoints.
- Session edits do not write into your local repository. The host can explicitly review and apply the current session snapshot to a paired local project. Expected original file revisions prevent silent overwrites; multi-file operations report any partial result.
- Use **Share** for an immutable artifact, a copyable Discord code block, or a local JSON export. Links grant read access to anyone who possesses them. You can revoke links created in the current window; relay administrators can revoke by artifact ID through the API.
- **Leave session** preserves open shared documents as private scratchpads. **End and delete session** removes relay documents, checkpoints, memberships, and comments; it cannot erase downloaded copies.

Credential lifetime: companion pairing credentials are in memory and expire after twelve hours; session credentials expire with their session. Refreshing the UI requires pairing or joining again. Editor recovery does **not** store these credentials.

## Development tools

- **Terminal:** a private PTY on the selected trusted root. Leaving the terminal panel or closing its connection terminates that terminal. It is never shared with guests.
- **Run:** executable and JSON argument array, without shell interpolation. Local runs use a mutable local working tree and are labeled accordingly. Tasks have a five-minute maximum and bounded output.
- **Isolated run:** copies open, saved files into a temporary snapshot, then uses an already installed Docker image with no network, no inherited secrets, dropped capabilities, a read-only root filesystem, and resource limits. Only the copied snapshot is mounted. This is not a hostile multi-tenant execution service.
- **Debugger:** private Node inspector for saved `.js`, `.mjs`, and `.cjs` files. Supports pause/resume, stepping, breakpoints, scope inspection, and expression evaluation. Debug sessions end after five minutes.
- **Language server:** start an already installed stdio LSP server from Tools. Supports diagnostics, completion, hover, and formatting for open local files. Example: language `python`, executable `pylsp`, arguments `[]`; or `rust` / `rust-analyzer`. No server is installed automatically.
- **Git:** status, diff, stage/unstage, commits, new branches, fetch, fast-forward pull, push, and stash. Repository mutations are serialized. Git uses your machine's configured credentials; interactive credential prompts and repository hooks are disabled.
- **Preview:** saved static HTML/CSS/JS in an isolated, expiring frame. It cannot read Discord state or use companion authentication. Network fetches are disabled.
- **API client:** explicitly sends HTTP requests from the trusted companion. Review the target and method; it can reach services accessible to your machine.
- **SQLite viewer:** read-only table listing and at most 100 rows; no arbitrary SQL execution or extension loading.
- **Notebook:** project notes and task statuses persisted in the companion.

Optional task configuration:

```json
{
  "tasks": [
    { "label": "Tests", "executable": "node", "argv": ["--test"] },
    { "label": "Build", "executable": "npm", "argv": ["run", "build"] }
  ]
}
```

Save as `.workbench/tasks.json`; tasks run only when selected. On Windows, npm's command shim may require choosing a compatible executable explicitly; Windows execution is not validated by this Linux test run.

## Recovery and storage

- Local metadata, notes, deleted text files, task results, and drafts: `~/.discord-workbench/local.sqlite`.
- Relay documents and metadata: `~/.discord-workbench-relay/relay.sqlite`.
- Override either service's data directory with `--data /path`.
- Browser recovery uses local storage. The plugin's opaque frame uses a narrow message bridge to `BdApi.Data` instead.
- Draft updates are debounced by 650 ms. A sudden crash can lose edits newer than the last journal update. Recovery is not a backup.
- Open shared buffers are recovered as **private scratchpads**, not automatically rejoined sessions.
- Saves use content revisions and atomic replacement. External changes are flagged by scoped file watchers. Use **Compare disk** to reconcile.
- WrkCord deletion moves text into its recovery database. Restore refuses to overwrite an existing file.
- Files are UTF-8 text, at most 2 MiB. Initial shared snapshots are limited to 200 files / 1 MiB.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:ui

# Optional real-container test, after installing Docker and the image:
docker pull node:22-alpine
npm run test:docker

# Package the plugin and full source/services release:
npm run package
```

Browser tests use `/usr/bin/chromium`; set `CHROMIUM_PATH` to another Chromium executable as needed. They run a real companion and relay, and load the built plugin in a sandboxed BetterDiscord API harness. **They do not run the actual Discord desktop client.** The browser fixture binds local ports 38740–38742 and is test-only.

See [verification results](docs/VERIFICATION.md), [security boundaries](docs/SECURITY.md), [architecture](docs/ARCHITECTURE.md), and [remaining work](docs/FEATURES.md).

## Website and launch film

The responsive GitHub Pages site lives in `website/dist/`. The Pages workflow publishes it from `main`. The 90-second feature tour covers the editor, files, recovery, Git, terminal, tasks, Docker isolation, Node debugging, previews, API requests, SQLite, notes, language servers, collaboration, reviews, checkpoints, handoffs, and sharing. The site includes chapter navigation and the previous 30-second workflow demo; see [media production and credits](media/README.md). A separately composed vertical cut is included in the release and plays automatically when the film is opened on a phone.

Website code and motion-graphics code are MIT licensed. The bundled fonts have their own OFL licenses. The user-supplied soundtrack is excluded from the code license; no third-party music rights are granted by this repository.
