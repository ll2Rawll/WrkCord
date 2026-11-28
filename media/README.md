# WrkCord — Right here

The main film is a quieter, visual introduction: **conversation → code → collaboration → conversation**. Three short headlines replace the previous explanatory panels. Continuous product footage, gentle camera moves, short dissolves, and generous spacing keep the actions in focus. Both editions are 30 seconds long: 1920 × 1080 and 1080 × 1920, with 60 fps motion graphics over native browser video. Portrait uses its own camera framing.

## What is real, and what is staged

The actual built `WrkCord.plugin.js` runs unchanged inside its real sandboxed iframe. The surrounding Discord-style UI is a **local recreation**, labeled throughout the film; a Discord desktop client was not available. `scripts/media/discord-stage.html` is a filming fixture, not a new product interface. Its chat, names, reaction, and server are fictional. The plugin opens as an overlay and returns to chat using its existing control. There is no invented docking or voice integration.

The companion and relay really run. The capture verifies a saved file edit, three passing timer tests after the fix, a second browser participant’s edits arriving in the session, and the real plugin clipboard bridge. The copied text is pasted into the local stage and compared byte for byte. **No Discord account is accessed and no external message is sent.** Pairing and session setup happen off camera. Timing is compressed for the edit; this is not an uncut real-time recording.

| Time              | Visual                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| 00:00–00:05.60    | A conversation; the real WrkCord launcher opens the workspace.                                     |
| 00:05.60–00:13.20 | The timer is edited and saved; its actual tests run.                                               |
| 00:13.20–00:20.90 | Maya joins from a second browser and edits the shared code.                                        |
| 00:20.90–00:27.30 | A macro of the real copy control; the plugin closes and the copied code appears in the local chat. |
| 00:27.30–00:30.00 | WrkCord identity and project address.                                                              |

The [V2 detailed walkthrough](DETAILED-WALKTHROUGH.md) remains available as a secondary website link. It explains setup, Git, and sharing in more detail. Its capture and render scripts are retained as `media:*` npm commands.

## Credits and licensing

- Product, website, and motion-graphics source: WrkCord contributors, MIT.
- Space Grotesk and Inter: SIL Open Font License; license texts are in `media/assets/` and `website/dist/assets/`.
- Soundtrack: the opening **00:00–00:30** of the supplied attachment, `ssstik.io_@Ryan_Celsius_Sounds_&_slow__reverb_6962842499312257025.mp3`. The filename is supplied provenance, not a verified track title or authorship credit. The soundtrack retains its original rights and is **not** covered by the repository's MIT license. No third-party music reuse rights are granted.

The opening audio segment is encoded to AAC without time stretching, replacement, or volume adjustment. The remainder of the original attachment is not published, and no separate audio track is distributed.

## Reproduce the main film

Requires Node.js 24+, Git, Chromium, FFmpeg/libx264, and the optional node-pty dependency:

```sh
npm ci
npm run build
npm run film:capture
npm run film:prepare
npm run film:render -- /absolute/path/to/original-audio stills
npm run film:render -- /absolute/path/to/original-audio vertical-stills
npm run film:render -- /absolute/path/to/original-audio wide
npm run film:render -- /absolute/path/to/original-audio vertical
npm run test:site
```

Set `CHROMIUM_PATH` if necessary. Capture creates temporary local services and a sample project, then cleans them up. Native browser video records at 2880 × 1800 with 2× display magnification; the film is composed from decoded video frames. The renderer interpolates camera motion at 60 fps. This does not claim 60 distinct source video frames per second. Click indicators use captured control positions. Footage, review frames, and proof metadata stay in ignored `media/work/film/`.

The original soundtrack must be supplied separately. The site uses cache-distinct V3 assets and selects portrait on narrow screens. GitHub Pages publishes `website/dist/`; the release workflow uploads the main films under the stable `WrkCord-Trailer.mp4` and `WrkCord-Trailer-Vertical.mp4` names.
