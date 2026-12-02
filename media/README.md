# WrkCord — The full feature tour

The primary film is now a **90-second tour of the implemented alpha**. It gives the editor, files, recovery, Git, terminal, tasks, Docker isolation, debugger, preview, API client, SQLite viewer, notebook, language-server connection, collaboration, reviews, checkpoints, handoffs, and sharing their own chapters.

[Feature coverage and exact timeline](FEATURE-TOUR.md) · [Previous 30-second workflow demo](WORKFLOW-DEMO.md) · [V2 detailed walkthrough](DETAILED-WALKTHROUGH.md)

Both 1920 × 1080 and 1080 × 1920 editions export at 30 fps. The portrait cut has its own composition. Product footage comes from the actual built plugin inside a labeled Discord UI recreation, with local companion and relay services. Crops use uniform scaling; no screenshot is stretched. The film includes shortened actions and held product frames for reading. It does not claim that native Discord integration has been validated.

The site has captions, a chapter index that opens the video at the selected feature, an implementation-inventory link, and a separate link to the 30-second workflow demo. The release downloads use the latest full tour. Existing video URLs remain available.

## Production and verification

The capture verifies actual disk saves, TypeScript diagnostics, deleted-file restoration, a Git commit, private terminal tests, configured tasks, a real Docker snapshot run, Node stepping and evaluation, an interactive static preview, a local API response, SQLite rows, saved notes, recovered buffers, live shared edits and follow mode, comments, checkpoints, a handoff draft, copied code blocks, artifact creation, and revocation. Connection/options screens explain features whose every variation is not executed in the film. The language-server shot shows configuration for an installed server. See the precise [implementation boundaries](../docs/FEATURES.md).

The original opening 30 seconds of the supplied audio is the only music source. This longer edit repeats that segment with short crossfades and fades out at the end. No later part of the source recording is used. The previous workflow cut preserves the original uninterrupted first 30 seconds.

Requires Node.js 24+, Git, Chromium, FFmpeg/libx264, node-pty, and a running Docker daemon with `node:22-alpine` already installed:

```sh
npm ci
npm run build
FEATURE_PART=1 npm run tour:capture
FEATURE_PART=2 npm run tour:capture
FEATURE_PART=3 npm run tour:capture
npm run tour:prepare
npm run tour:render -- /absolute/path/to/original-audio stills
npm run tour:render -- /absolute/path/to/original-audio vertical-stills
npm run tour:render -- /absolute/path/to/original-audio wide
npm run tour:render -- /absolute/path/to/original-audio vertical
npm run tour:sync
npm run test:site
npm run test:site:layout
npm run test:site:tour -- --full
```

Set `CHROMIUM_PATH` if needed. Capture uses temporary projects and local services, then closes them. Native host recordings are 2880 × 1800 with 2× display magnification. The renderer composes these at 30 fps. Capture timings can vary, so inspect storyboards before export. Raw footage, frames, and verification metadata stay in ignored `media/work/features/`. No Discord account is used and no external message is sent.

The original music attachment must be supplied separately. `film:*` still reproduces V4; `media:*` still reproduces V2. GitHub Pages publishes `website/dist/`, and the release workflow uploads the full tour under stable trailer filenames.

## Credits and licensing

- Product, website, and motion-graphics source: WrkCord contributors, MIT.
- Space Grotesk and Inter: SIL Open Font License; license texts are in `media/assets/` and `website/dist/assets/`.
- Soundtrack: the opening **00:00–00:30** of the supplied attachment, `ssstik.io_@Ryan_Celsius_Sounds_&_slow__reverb_6962842499312257025.mp3`. The filename is supplied provenance, not a verified track title or authorship credit. The soundtrack retains its original rights and is **not** covered by the repository's MIT license. No third-party music reuse rights are granted.

The opening audio segment is encoded to AAC without time stretching, replacement, or volume adjustment. The remainder of the original attachment is not published, and no separate audio track is distributed.
