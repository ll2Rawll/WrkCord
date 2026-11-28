# WrkCord launch film

A 30-second product film, with a 1920 × 1080 master and a separately composed 1080 × 1920 vertical edition. Both are 30 fps H.264 with stereo AAC audio. The website includes captions for the on-screen titles, a poster, and a social preview image.

## What is shown

The footage is captured from the **running WrkCord browser interface**, which shares its application code with the BetterDiscord plugin. It is not a recording of Discord itself. The local companion executes the terminal and Git actions; two browser clients connect to a real relay for the live session. Orbit Studio, Alex, and the source files are demonstration content. The three tests visible in the terminal belong to that small demo project, not the plugin's verification suite. The film does not imply a native Discord voice integration or a full VS Code extension host.

The edit moves through writing code, running tools, live collaboration, and checkpoint creation. Typography, lighting, motion, the audio-reactive bars, and the ending are rendered in code. No generated screenshot stands in for the functioning app.

## Credits and licensing

- Product, website, and motion-graphics source: WrkCord contributors, MIT.
- Space Grotesk and Inter: SIL Open Font License; license texts are in `media/assets/` and `website/dist/assets/`.
- Soundtrack: the opening **00:00–00:30** of the audio supplied for this project, attached as `ssstik.io_@Ryan_Celsius_Sounds_&_slow__reverb_6962842499312257025.mp3`. The filename is supplied provenance, not a verified track title or authorship credit. No separate audio track is distributed. The music retains its original rights and is **not** covered by this repository's MIT license. This repository grants no third-party music reuse rights.

The sound is trimmed from the start and encoded to AAC without a time stretch, replacement, or soundtrack volume change. The remainder of the 60-second source attachment is not published.

## Reproduce

Use Node.js 24+, FFmpeg (with libx264), and Chromium. Install dependencies and build the app first:

```sh
npm ci
npm run build
npx playwright install ffmpeg
# On machines without system Chromium, install it and set CHROMIUM_PATH.
npm run media:capture
npm run media:prepare -- /absolute/path/to/original-audio
npm run media:render -- /absolute/path/to/original-audio stills
npm run media:render -- /absolute/path/to/original-audio wide
npm run media:render -- /absolute/path/to/original-audio vertical
cp website/dist/assets/wrkcord-trailer.mp4 release/WrkCord-Trailer.mp4
```

Capture requires working Git and the optional node-pty dependency. It creates a temporary sample repository, a local companion, a relay, and two browser clients, and removes the temporary project afterward. Raw recordings, extracted video frames, and the audio analysis live in ignored `media/work/`; they are not published. The original soundtrack must be provided separately and is not stored in this repository.

The readable static website is in `website/dist/`; `.github/workflows/pages.yml` publishes that folder to GitHub Pages. `npm run test:site` checks its local references and required assets. Configure GitHub Pages to deploy through GitHub Actions.
