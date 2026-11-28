# Security model

## Boundaries

The plugin runs the trusted WrkCord bundle in an opaque sandboxed iframe (`allow-scripts allow-downloads allow-forms`, **without** `allow-same-origin`). Its bridge permits recovery persistence, explicit clipboard writes, minimization, and user-selected code imports. It checks the exact source window. It never exposes arbitrary parent evaluation, Discord account tokens, filesystem access, or shell methods. CSP disables native form navigation and remote scripts; scripts and workers are bundled.

The companion binds loopback, validates Host/Origin, and requires a randomly generated pairing credential. Opaque-origin requests are permitted because the plugin uses an opaque frame, but they still require a secret pairing code or bearer credential. Pairing is rate-limited, single-use, and rotates its code. Tokens are in memory, expire after twelve hours, and can be revoked. URLs do not carry companion tokens.

Configured project roots are the filesystem authority. Paths are relative, traversal/drive paths and direct `.git` access are rejected, and symlinks are not followed. Saves require the expected content hash and use a temporary file plus rename. The boundary is not designed to defeat an adversary who can concurrently mutate the host filesystem itself; such an adversary already has the user's local privileges. File operations are not a replacement for OS isolation.

Local execution requires an explicit root trust grant. A trusted process can use the user's normal privileges, network, and environment. Terminal input, debugging expressions, project tools, and language servers are powerful local execution capabilities. Repo-controlled code, dependencies, and watchers must be treated as executable even when no guest has terminal input.

Relay participants receive only the selected session documents. Their credentials are unrelated to companion credentials. A viewer cannot submit document updates; a reviewer submits suggestions through a separate endpoint; only a host can apply suggestions. Membership is checked on incoming WebSocket operations and HTTP requests. Revocation disconnects affected sockets. Presence identity comes from authenticated membership rather than a client-supplied name.

The relay is **not end-to-end encrypted**. Its operator can read documents, comments, snapshots, and history. TLS protects transit when deployed with HTTPS/WSS. Database files and backups need disk protection appropriate to their content.

## Execution isolation

Docker tasks copy selected saved source into a temporary directory; they do not mount the original project or host credentials. The command uses `--pull=never`, no network, no added capabilities, no-new-privileges, a read-only container root, a limited writable `/tmp`, a bounded process count, CPU/memory limits, and a timeout. The source copy is writable for build output. Images must be reviewed and installed separately; pin a reviewed image digest for repeatable operation.

Containers share a kernel. This is not a claim of safe execution against arbitrary hostile tenants. Use stronger infrastructure and an independent security review for that threat model.

## Content and sharing

Source is displayed as editor text, not inserted as executable HTML. Static previews run in their own sandbox and cannot use WrkCord credentials. Service publication checks sensitive filenames and several credential patterns; it cannot detect every secret. Copy/export actions are explicit local actions and do not pass through the server scanner. Live edits are immediately shared with authorized participants and are not secret-scanned on every keystroke.

Deleted text may remain in CRDT history, local drafts, downloaded copies, backups, or logs. Removing a secret from current text does not revoke it. Rotate exposed credentials and start a clean session/history when necessary. Revoking an invitation or share cannot erase already downloaded information.

Artifacts expire within seven days at most. Sessions also have a maximum seven-day lifetime. A periodic janitor removes expired server records. Session deletion removes live database records but does not promise secure erasure from storage media or backups. Local deleted-file recovery is retained until the user removes the data directory; protect and back it up deliberately.

## Limits and known gaps

- HTTP bodies are bounded; WebSocket frames and document sizes are bounded; terminal/task output is bounded.
- The relay has basic session, participant, artifact, comment, and checkpoint quotas, not a complete tenant resource-management platform.
- The host application and installed BetterDiscord plugins remain trusted. A compromised host renderer can attack its own user's UI and credentials.
- The local API client can reach the user's network after explicit trust and submission. It is not a public server-side URL proxy.
- SQLite browsing is read-only, but the local process still parses the selected database. Do not treat arbitrary malformed databases as sandboxed.
- App-wide configuration migrations, signed installers, auto-update validation, and independent penetration testing remain future work.
- Real Discord, macOS, and Windows behavior has not been validated in the Linux harness.

For a suspected problem, stop the companion/relay, revoke affected access, preserve a sanitized reproduction, and inspect the relevant service logs locally. Never include pairing codes, tokens, private source, or credentials in a public bug report.
