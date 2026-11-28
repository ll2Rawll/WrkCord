# WrkCord detailed walkthrough (V2)

The optional 30-second detailed walkthrough follows **one real project through six workflows**. It replaces the original launch montage with specific actions and visible results. The 1920 × 1080 and 1080 × 1920 editions have separate layouts and crops. Both export at 30 fps with stereo AAC audio; the website plays the vertical edition on narrow screens.

## What is demonstrated

| Time              | Action                                                | Verified result                                                                                   |
| ----------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 00:00–00:03.37    | Pair the local companion                              | The project connects using its one-time pairing code.                                             |
| 00:03.37–00:07.80 | Change `Math.round` to `Math.floor` in `src/timer.js` | Ctrl+S writes the corrected function to the actual file.                                          |
| 00:07.80–00:11.73 | Run `npm test` in the private terminal                | Three assertions on that function pass; the original function failed one of them.                 |
| 00:11.73–00:16.20 | Inspect the diff, stage the file, and commit          | A real Git commit named `Fix timer rounding` exists.                                              |
| 00:16.20–00:22.17 | Join from a second browser and change the team limit  | Maya's edit appears in the host's shared document. Both views are recorded from the same session. |
| 00:22.17–00:27.10 | Copy a Discord code block and open a shared artifact  | The clipboard contains the edited code; the snapshot opens in another browser.                    |
| 00:27.10–00:30.00 | Installation call to action                           | Plugin, companion, and project URL.                                                               |

The footage comes from the **working WrkCord browser interface**, which shares its application code with the BetterDiscord plugin. It is not a recording of the Discord desktop client. Orbit Timer and Maya are demo content. The three visible tests exercise the demo's actual timer function; they are separate from the plugin's own test suite. Code is copied for the user to paste into a chosen conversation; no message is sent to another person during capture.

The capture script checks the disk write, test results, Git commit, document convergence, copied code block, and opened artifact. It also records an invitation and checkpoint. Only the six workflows listed above appear in the final edit. The app is unchanged for filming.

Crops use timestamped browser screenshots at three times the CSS pixel density (4320 × 2700), keeping small code and controls legible. The edit compresses the workflow and holds some details for reading; it is not an uncut real-time recording. Pointer indicators correspond to recorded click coordinates. On-screen result labels describe outcomes verified by the capture script. No generated screenshot substitutes for an app operation.

## Credits and licensing

- Product, website, and motion-graphics source: WrkCord contributors, MIT.
- Space Grotesk and Inter: SIL Open Font License; license texts are in `media/assets/` and `website/dist/assets/`.
- Soundtrack: the opening **00:00–00:30** of the supplied attachment, `ssstik.io_@Ryan_Celsius_Sounds_&_slow__reverb_6962842499312257025.mp3`. The filename is supplied provenance, not a verified track title or authorship credit. The soundtrack retains its original rights and is **not** covered by the repository's MIT license. No third-party music reuse rights are granted.

The opening audio segment is encoded to AAC without time stretching, replacement, or volume adjustment. The remainder of the original attachment is not published, and no separate audio track is distributed.

## Reproduce

Use Node.js 24+, FFmpeg with libx264, and Chromium:

```sh
npm ci
npm run build
# Set CHROMIUM_PATH if Chromium is not at /usr/bin/chromium.
npm run media:capture
npm run media:prepare
npm run media:render -- /absolute/path/to/original-audio stills
npm run media:render -- /absolute/path/to/original-audio wide
npm run media:render -- /absolute/path/to/original-audio vertical
```

Capture requires Git and the optional node-pty dependency. It creates a temporary sample project, companion, relay, and separate browser contexts, then cleans them up. Timestamped frames and proof metadata stay in ignored `media/work/demo/`. The original soundtrack must be provided separately.

The static website is in `website/dist/`. `npm run test:site` checks its references and required assets. The Pages workflow publishes that folder; the release workflow packages the latest film assets under the stable `WrkCord-Trailer.mp4` and `WrkCord-Trailer-Vertical.mp4` download names.
