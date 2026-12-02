# WrkCord full feature tour (V5)

90 seconds covering the implemented alpha. The actual built plugin runs unchanged in a labeled local recreation of Discord. Native product recordings and close-ups are edited for readability; the film is not an uncut real-time recording.

| Start | Feature group | Coverage                                                                                                                     |
| ----- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 00:00 | workspace     | Floating launcher + shortcut; Isolated editor · minimize to chat; Import code blocks from messages                           |
| 00:04 | editor        | Tabs · multicursor · folding; JS/TS completion + diagnostics; Formatting · command palette                                   |
| 00:10 | files         | Create folders/files · rename; Project search + ignore rules; Revision-checked saves · compare disk                          |
| 00:15 | recovery      | Local draft journal; Private buffer recovery; Delete + restore without overwriting                                           |
| 00:19 | git           | Status · diff · stage / unstage; Commits · branches · stash; Fetch · fast-forward pull · push                                |
| 00:25 | terminal      | Native PTY + resizing; Bounded scrollback; Terminal closes when you leave its panel                                          |
| 00:29 | tasks         | Project task configuration; Explicit commands + arguments; Cancel · time limits · result export                              |
| 00:34 | isolation     | No network · restricted resources; Read-only root · dropped capabilities; Uses an already installed image                    |
| 00:38 | debug         | Breakpoints · pause · stepping; Stack frames + scope inspection; Evaluate expressions                                        |
| 00:43 | preview       | Isolated static preview; No Discord or companion credentials; Expiring preview · network disabled                            |
| 00:48 | api           | HTTP methods · headers · body; Inspect status + response; Requests stay under your control                                   |
| 00:52 | database      | List tables; Inspect up to 100 rows; Read-only access                                                                        |
| 00:56 | notes         | Project notes; To do · doing · done; Saved by your local companion                                                           |
| 01:00 | languages     | Completion + diagnostics; Hover + formatting; External stdio LSP · open files                                                |
| 01:04 | collaboration | Shared edits + cursors · follow; Owner · editor · reviewer · viewer; Reconnect · revoke access                               |
| 01:10 | review        | Revision-anchored comments; Complete-file replacement proposals; Resolve reviews · immutable checkpoints                     |
| 01:15 | handoff       | Handoff draft with open questions; Checkpoint JSON export; Explicit local apply + conflict checks                            |
| 01:19 | sharing       | Discord code blocks · JSON export; Snippets · snapshots · patches · run results; Expiring links · revocation · secret checks |
| 01:25 | finish        | Local companion + self-hostable relay; Browser access · manual Discord calls; Open source · backup utility · desktop alpha   |

The language-server shot demonstrates connection configuration, not a running external server. Role, sharing, recovery, and apply dialogs show available controls; the film does not claim every variant is exercised in the edit. The capture verifies saved edits, TypeScript diagnostics, file restoration, a Git commit, private terminal tests, configured tasks, a real Docker snapshot run, Node stepping/evaluation, a working static preview, a local HTTP response, SQLite rows, saved notes, recovered drafts, live editing/following, a review, checkpoint, handoff draft, copied code, artifact creation, and link revocation.

Voice remains a normal manually joined Discord call. No Discord account is accessed and no external message is sent. There is no AI integration, VS Code extension host, or automatic screen sharing in this alpha. See [the implementation inventory](../docs/FEATURES.md) for precise limits.

Music uses only the supplied opening 30 seconds, repeated with short crossfades to cover this longer tour, then faded out. The original 30-second V4 workflow video remains linked from the site. Music rights remain separate from the code license; see [credits](README.md#credits-and-licensing).

Reproduce: build the plugin, run `FEATURE_PART=1 npm run tour:capture`, then parts 2 and 3; run `npm run tour:prepare`, `npm run tour:render -- /path/to/audio stills`, `vertical-stills`, `wide`, and `vertical`. Review the captures before export because native browser timing can vary. `npm run tour:sync` regenerates the site chapter index, captions, and this timeline.
