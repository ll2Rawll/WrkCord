import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";

export class Store {
  constructor(file) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    chmodSync(file, 0o600);
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(kind,id));",
    );
    this.read = this.db.prepare(
      "SELECT value FROM records WHERE kind=? AND id=?",
    );
    this.write = this.db.prepare(
      "INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value",
    );
  }
  get(kind, id) {
    const row = this.read.get(kind, id);
    return row ? JSON.parse(row.value) : undefined;
  }
  set(kind, id, value) {
    this.write.run(kind, id, JSON.stringify(value));
    return value;
  }
  delete(kind, id) {
    this.db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
  }
  list(kind) {
    return this.db
      .prepare("SELECT id,value FROM records WHERE kind=?")
      .all(kind)
      .map((x) => ({ id: x.id, ...JSON.parse(x.value) }));
  }
  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  close() {
    this.db.close();
  }
}
