WrkCord brings a development workspace into BetterDiscord: Monaco editing, a local companion for private terminals, Git, Node debugging and language servers, plus a relay for live collaboration, reviews, checkpoints, and shareable artifacts.

This desktop alpha includes the complete source, installation and operations guides, automated checks, and the new launch website and 90-second full feature tour.

- **WrkCord.plugin.js** — copy into your BetterDiscord plugins folder.
- **wrkcord-0.1.1.tar.gz** — companion, relay, bundled interface, source, and documentation. Requires Node.js 24+; run `npm ci`, then follow the README.
- **WrkCord-Trailer.mp4** — 1920 × 1080, 30 fps.
- **WrkCord-Trailer-Vertical.mp4** — separately composed 1080 × 1920, 30 fps.
- **SHA256SUMS** — checksums for these files.

The films show the real plugin running in a labeled, local recreation of Discord. The longer tour uses only the supplied opening 30 seconds, repeated with crossfades. See `media/README.md` for provenance and licensing.

Validation: 26 backend integration tests and TypeScript checks pass; the existing browser suite covers five product flows. Actual Discord client integration and Windows/macOS behavior remain unverified. This is an unofficial alpha, not an approved BetterDiscord store release or complete VS Code replacement.

Website: https://ll2Rawll.github.io/WrkCord/
Setup: https://github.com/ll2Rawll/WrkCord#quick-start

The new 90-second full feature tour shows the implemented workstation tools: editing, diagnostics, search, files and recovery, Git, a private terminal, configured tasks, Docker isolation, Node debugging, static preview, API requests, SQLite, notes, language-server configuration, shared editing and roles, reviews, checkpoints, handoffs, and expiring artifact links. The website includes feature chapter navigation and a separately composed portrait edition. The previous 30-second workflow demo remains linked. Capture uses the real plugin, companion, and relay; the surrounding Discord UI is a labeled local recreation.

Website screenshots now retain their native aspect ratios at mobile and desktop sizes, with a full-size image link on every showcase tab. All three tabs pass layout checks at six widths from 360 to 1440 pixels.
