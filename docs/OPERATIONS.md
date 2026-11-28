# Operations

## Local service

```sh
npm run companion -- --root /work/project-a --root /work/project-b --port 38473 --data /private/workbench-data
```

The companion always binds loopback and rejects non-loopback Host values. Do not expose it through an unauthenticated reverse proxy. Root authorization is a startup operation; changing it requires restarting with the intended arguments. Trust grants reset at restart.

## Relay

```sh
WORKBENCH_RELAY_ADMIN='a-long-random-secret' npm run relay -- --port 38474 --data /private/relay-data
```

Use a process manager under a dedicated unprivileged account. Keep the administrator credential private: it can create sessions and publish/revoke artifacts. Without an environment credential, startup creates a new one. Existing session credentials persist until expiration.

For remote collaboration, terminate TLS at a reverse proxy and forward WebSocket upgrades. Example Nginx location inside an already configured HTTPS server:

```nginx
location / {
    proxy_pass http://127.0.0.1:38474;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 90s;
    client_max_body_size 2m;
}
```

The browser requires HTTPS for non-loopback servers. Use the public HTTPS URL in WrkCord. Configure TLS certificates, request rate limits, database backups, disk monitoring, and operator access before sharing externally. Do not log Authorization headers or browser URL fragments. The service supports a single process/database and trusted small groups; public hostile multi-tenant hosting has not been validated.

Default quotas: 50 sessions, 20 members/session, 250 artifacts, 500 comments/session, 100 checkpoints/session. Expiry cleanup runs once per minute. These are baseline resource bounds, not billing or a production availability guarantee.

## Backups and restore

```sh
npm run backup -- /private/relay-data/relay.sqlite /private/backups/relay-2026-11-28.sqlite
```

The backup utility uses SQLite's online backup API, including committed WAL content. It refuses to overwrite an existing destination. Protect backups as source code and credentials.

To restore: stop the service, preserve its current data directory, remove/move the current database and its associated `-wal`/`-shm` files together, place the chosen consistent backup at the configured database path, then restart and test access with a noncritical session. The repository tests verify backup consistency and relay restart durability; operators should perform their own restoration drill with their deployment.

## Troubleshooting

- **Incorrect pairing code:** every successful pairing rotates the code. Use the newest code printed by the companion.
- **Native PTY unavailable:** run `npm rebuild node-pty`. Install the platform's native build prerequisites if a prebuilt binary is unavailable. Other features still work.
- **Local operation forbidden:** choose the intended root, then review its trust grant.
- **File changed on disk:** use Compare disk. Do not force an old revision over a newer file.
- **Docker image missing:** pull a reviewed image explicitly. Runtime tasks do not auto-pull images.
- **Language server not found:** install the chosen server outside WrkCord and provide its executable path and argument array. The bridge does not install software automatically.
- **Collaboration disconnect:** in-memory edits reconnect with backoff. A revoked/expired credential stops reconnection. Export the private buffer if access cannot be restored.
- **Plugin fails after a Discord update:** disable it, preserve recovery data, and use the standalone interface while adapting the optional Discord integration. Real client compatibility is not guaranteed by harness tests.
