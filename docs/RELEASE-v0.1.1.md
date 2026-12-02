WrkCord brings a development workspace into BetterDiscord: Monaco editing, a local companion for private terminals, Git, Node debugging and language servers, plus a relay for live collaboration, reviews, checkpoints, and shareable artifacts.

This desktop alpha includes the complete source, installation and operations guides, automated checks, and the new launch website and 30-second product film.

- **WrkCord.plugin.js** — copy into your BetterDiscord plugins folder.
- **wrkcord-0.1.1.tar.gz** — companion, relay, bundled interface, source, and documentation. Requires Node.js 24+; run `npm ci`, then follow the README.
- **WrkCord-Trailer.mp4** — 1920 × 1080, 60 fps.
- **WrkCord-Trailer-Vertical.mp4** — separately composed 1080 × 1920, 60 fps.
- **SHA256SUMS** — checksums for these files.

The films show the real plugin running in a labeled, local recreation of Discord. The music remains the first 30 seconds of the supplied soundtrack. See `media/README.md` for provenance and licensing.

Validation: 26 backend integration tests and TypeScript checks pass; the existing browser suite covers five product flows. Actual Discord client integration and Windows/macOS behavior remain unverified. This is an unofficial alpha, not an approved BetterDiscord store release or complete VS Code replacement.

Website: https://ll2Rawll.github.io/WrkCord/
Setup: https://github.com/ll2Rawll/WrkCord#quick-start

The new “Build where you talk” film follows a bug report to a useful result: a real code edit corrects a timer preview from 2:35 to 1:35, the timer runs, three tests pass, a second participant edits the shared code, and a project link opens four files in another browser. The shared files are independently reconstructed and tested during capture. Short titles, larger product close-ups, and separately composed portrait footage keep the actions readable. The chat surroundings and demo participants are illustrative; no external message was sent. The previous detailed walkthrough remains available on the website.

Website screenshots now retain their native aspect ratios at mobile and desktop sizes, with a full-size image link on every showcase tab. All three tabs pass layout checks at six widths from 360 to 1440 pixels.
