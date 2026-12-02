# WrkCord — Build where you talk

The main film follows one useful result: **a bug in chat → a working timer → a tested, shared project**. Large code and preview close-ups show the effect of the edit, then two real browser sessions show collaboration. Short titles explain each benefit. Both editions are 30 seconds long: 1920 × 1080 and 1080 × 1920, with 60 fps motion graphics over native browser recordings. Portrait is composed separately; screenshots always retain their proportions.

## What is real, and what is staged

The actual built `WrkCord.plugin.js` runs unchanged inside its real sandboxed iframe. The surrounding Discord-style UI is a **local recreation**, labeled throughout the film; a Discord desktop client was not available. `scripts/media/discord-workflow-stage.html` is a filming fixture, not a new product interface. Chat, names, and server are fictional. The plugin opens as an overlay and returns to chat using its existing control. No docking or voice integration is invented.

The companion and relay really run. The capture begins with a failing timer test and a real preview showing **2:35** for 95 seconds. The edit changes `Math.round` to `Math.floor`, saves the source file, and refreshes the isolated static preview to show **1:35**. Clicking Start focus runs the timer, which counts down to **1:34**. All three tests then pass in the actual terminal.

A second browser participant changes the shared team limit and adds a comment; the host receives both edits. The film aligns recordings at the same edit and omits setup time. Code/preview and host/guest panels are editorial compositions of real footage, not native split-pane features. This is an edited demonstration, not an uncut real-time recording.

The plugin copies a real artifact URL through its clipboard bridge. That exact URL is pasted into the local chat fixture as a labeled link. A recipient browser opens its four-file, read-only snapshot. The capture independently fetches the shared files, reconstructs the project in a temporary directory, and verifies that the same tests pass. Opening a snapshot does not automatically execute its code. **No Discord account is accessed and no external message is sent.** Pairing, session setup, and artifact creation happen off camera.

| Time              | Visual                                                                     |
| ----------------- | -------------------------------------------------------------------------- |
| 00:00–00:03.37    | A chat bug report includes the actual incorrect timer preview.             |
| 00:03.37–00:05.50 | The real WrkCord launcher opens the project over the conversation.         |
| 00:05.50–00:09.80 | The code fix changes the preview to 1:35; the timer counts down.           |
| 00:09.80–00:12.80 | Three real project tests pass in the terminal.                             |
| 00:12.80–00:19.80 | Maya edits in a second browser and the host receives her changes.          |
| 00:19.80–00:22.17 | The plugin returns to chat and its copied project URL is pasted.           |
| 00:22.17–00:27.10 | The shared link and recipient browser show the four-file project snapshot. |
| 00:27.10–00:30.00 | WrkCord identity and project address.                                      |

The [V2 detailed walkthrough](DETAILED-WALKTHROUGH.md) remains available as a secondary website link. It explains setup, Git, and sharing in more detail. Its capture and render scripts remain the `media:*` npm commands. V3 sources and public video URLs are retained for existing links.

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
npm run test:site:layout
```

Set `CHROMIUM_PATH` if necessary. Capture creates temporary local services and a sample project, then cleans them up. Native video records the host at 2880 × 1800 with 2× display magnification and the guest at 1440 × 900. The film is composed from decoded video frames. The renderer interpolates camera motion at 60 fps; this does not claim 60 distinct source video frames per second. Click indicators use captured control positions. Footage, review frames, and proof metadata stay in ignored `media/work/workflow/`. Recording timing can vary between machines, so review the generated storyboards before exporting.

The original soundtrack must be supplied separately. The site uses cache-distinct V4 assets and selects portrait on narrow screens. GitHub Pages publishes `website/dist/`; the release workflow uploads the main films under the stable `WrkCord-Trailer.mp4` and `WrkCord-Trailer-Vertical.mp4` names. The layout check verifies all three website screenshots at six widths, including their aspect ratios and full-size links.
