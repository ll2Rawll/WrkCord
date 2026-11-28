import { DatabaseSync, backup } from "node:sqlite";
import * as fs from "node:fs/promises";
import path from "node:path";
const [source, destination] = process.argv.slice(2);
if (!source || !destination) {
  console.error(
    "Usage: npm run backup -- /path/to/local.sqlite /path/to/backup.sqlite",
  );
  process.exit(1);
}
await fs.access(source);
await fs.mkdir(path.dirname(path.resolve(destination)), { recursive: true });
try {
  await fs.access(destination);
  throw new Error("Destination exists; choose a new backup filename");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, destination);
  await fs.chmod(destination, 0o600);
  console.log(`Consistent SQLite backup written to ${destination}`);
} finally {
  db.close();
}
