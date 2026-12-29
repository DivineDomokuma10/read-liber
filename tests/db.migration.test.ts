import { Database as BunSQLite } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";

import { migrateDatabase, DATABASE_VERSION } from "@/db/schema";

/**
 * HOST-SIDE SIMULATION (not native expo-sqlite).
 *
 * These tests exercise real SQLite SQL/migration behavior using bun:sqlite as
 * the engine behind a small adapter that matches the expo-sqlite async surface
 * used by our code. This validates schema/migration logic, but it does NOT
 * prove expo-sqlite native binding behavior on Android. Native confirmation is
 * still required on a real device/dev build (see TEST-4 in the QA plan).
 */

type SqlParams = unknown[] | unknown;

function normalizeParams(params: SqlParams[]): unknown[] {
  if (params.length === 0) return [];
  if (params.length === 1 && Array.isArray(params[0])) return params[0];
  return params;
}

function makeExpoSqliteShim(db: BunSQLite) {
  const shim = {
    async execAsync(source: string): Promise<void> {
      db.exec(source);
    },

    async getFirstAsync<T>(source: string, ...params: SqlParams[]): Promise<T | null> {
      const stmt = db.query(source);
      const row = stmt.get(...(normalizeParams(params) as any[])) as T | null;
      return row ?? null;
    },

    async getAllAsync<T>(source: string, ...params: SqlParams[]): Promise<T[]> {
      const stmt = db.query(source);
      return stmt.all(...(normalizeParams(params) as any[])) as T[];
    },

    async runAsync(source: string, ...params: SqlParams[]): Promise<{ changes: number }> {
      const stmt = db.query(source);
      stmt.run(...(normalizeParams(params) as any[]));
      const changes = (db.query("SELECT changes() AS changes").get() as { changes: number }).changes;
      return { changes };
    },

    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore rollback errors so original error surfaces
        }
        throw error;
      }
    },
  };

  return shim as unknown as Parameters<typeof migrateDatabase>[0];
}

function openMemoryDb() {
  const bunDb = new BunSQLite(":memory:");
  return { bunDb, db: makeExpoSqliteShim(bunDb) };
}

const openDbs: BunSQLite[] = [];

afterEach(() => {
  for (const db of openDbs.splice(0)) {
    try {
      db.close();
    } catch {
      // already closed
    }
  }
});

function tracked() {
  const handle = openMemoryDb();
  openDbs.push(handle.bunDb);
  return handle;
}

function getUserVersion(bunDb: BunSQLite): number {
  return (bunDb.query("PRAGMA user_version").get() as { user_version: number }).user_version;
}

function getColumns(bunDb: BunSQLite, table: string): string[] {
  const rows = bunDb.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return rows.map((r) => r.name);
}

describe("migrateDatabase (host-side simulation)", () => {
  test("fresh install creates v2 schema and sets user_version", async () => {
    const { bunDb, db } = tracked();

    await migrateDatabase(db);

    expect(getUserVersion(bunDb)).toBe(DATABASE_VERSION);
    expect(getUserVersion(bunDb)).toBe(2);

    const columns = getColumns(bunDb, "documents");
    expect(columns).toContain("id");
    expect(columns).toContain("uri");
    expect(columns).toContain("local_uri");
    expect(columns).toContain("content_hash");
    expect(columns).toContain("favorite");
    expect(columns).toContain("last_opened");
  });

  test("fresh install creates expected indexes", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);

    const indexes = bunDb
      .query(
        `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'documents' ORDER BY name`,
      )
      .all() as { name: string }[];
    const names = indexes.map((i) => i.name);

    expect(names).toContain("idx_documents_last_opened");
    expect(names).toContain("idx_documents_content_fingerprint");
  });

  test("idempotent: running migration twice keeps schema and version stable", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);
    await migrateDatabase(db);

    expect(getUserVersion(bunDb)).toBe(2);
    const columns = getColumns(bunDb, "documents");
    expect(columns.filter((c) => c === "content_hash").length).toBe(1);
  });

  test("upgrades a legacy v0 database that already has the documents table", async () => {
    const { bunDb, db } = tracked();

    // Simulate a pre-migration install: documents table exists, user_version is 0.
    bunDb.exec(`
      CREATE TABLE documents (
        id TEXT PRIMARY KEY NOT NULL,
        uri TEXT NOT NULL,
        local_uri TEXT,
        name TEXT NOT NULL,
        mime_type TEXT,
        size INTEGER,
        type TEXT,
        last_opened INTEGER,
        page INTEGER DEFAULT 1,
        percent REAL DEFAULT 0,
        favorite INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    bunDb.exec(`
      INSERT INTO documents (id, uri, local_uri, name, mime_type, size, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES ('doc-1', 'file:///old.pdf', NULL, 'Old.pdf', 'application/pdf', 123, 'pdf', 1000, 3, 42.5, 1, 1000, 1000);
    `);

    await migrateDatabase(db);

    expect(getUserVersion(bunDb)).toBe(2);
    const columns = getColumns(bunDb, "documents");
    expect(columns).toContain("content_hash");

    // Existing row preserved.
    const row = bunDb
      .query(
        `SELECT id, name, page, percent, favorite, content_hash FROM documents WHERE id = 'doc-1'`,
      )
      .get() as any;
    expect(row.id).toBe("doc-1");
    expect(row.name).toBe("Old.pdf");
    expect(row.page).toBe(3);
    expect(row.percent).toBe(42.5);
    expect(row.favorite).toBe(1);
    expect(row.content_hash).toBeNull();
  });

  test("upgrades a v1 database to v2 by adding content_hash", async () => {
    const { bunDb, db } = tracked();

    // v1 schema (no content_hash) with user_version set to 1.
    bunDb.exec(`
      CREATE TABLE documents (
        id TEXT PRIMARY KEY NOT NULL,
        uri TEXT NOT NULL,
        local_uri TEXT,
        name TEXT NOT NULL,
        mime_type TEXT,
        size INTEGER,
        type TEXT,
        last_opened INTEGER,
        page INTEGER DEFAULT 1,
        percent REAL DEFAULT 0,
        favorite INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_documents_last_opened ON documents(last_opened DESC);
      PRAGMA user_version = 1;
    `);
    bunDb.exec(`
      INSERT INTO documents (id, uri, local_uri, name, mime_type, size, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES ('doc-v1', 'file:///v1.pdf', NULL, 'V1.pdf', 'application/pdf', 456, 'pdf', 2000, 1, 0, 0, 2000, 2000);
    `);

    await migrateDatabase(db);

    expect(getUserVersion(bunDb)).toBe(2);
    const columns = getColumns(bunDb, "documents");
    expect(columns).toContain("content_hash");
    const row = bunDb
      .query(`SELECT id, content_hash FROM documents WHERE id = 'doc-v1'`)
      .get() as any;
    expect(row.id).toBe("doc-v1");
    expect(row.content_hash).toBeNull();
  });

  test("fails clearly when database version is newer than app supports", async () => {
    const { bunDb, db } = tracked();
    bunDb.exec("PRAGMA user_version = 999;");

    await expect(migrateDatabase(db)).rejects.toThrow(
      "Database version 999 is newer than supported version 2.",
    );
  });

  test("failed migration rolls back schema change and version bump", async () => {
    const { bunDb, db } = tracked();

    // Start at v1 so the next migration step is v2 (ALTER TABLE ... ADD COLUMN).
    // Force that step to fail and confirm the transaction rolls back fully.
    bunDb.exec("PRAGMA user_version = 1;");
    bunDb.exec(`
      CREATE TABLE documents (
        id TEXT PRIMARY KEY NOT NULL,
        uri TEXT NOT NULL,
        local_uri TEXT,
        name TEXT NOT NULL,
        mime_type TEXT,
        size INTEGER,
        type TEXT,
        last_opened INTEGER,
        page INTEGER DEFAULT 1,
        percent REAL DEFAULT 0,
        favorite INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    const failingDb = {
      ...(db as any),
      execAsync: async (source: string) => {
        if (source.includes("ADD COLUMN content_hash")) {
          throw new Error("simulated migration failure");
        }
        bunDb.exec(source);
      },
      getFirstAsync: (db as any).getFirstAsync.bind(db),
      withTransactionAsync: (db as any).withTransactionAsync.bind(db),
    } as Parameters<typeof migrateDatabase>[0];

    await expect(migrateDatabase(failingDb)).rejects.toThrow(
      "simulated migration failure",
    );

    expect(getUserVersion(bunDb)).toBe(1);
    const columns = getColumns(bunDb, "documents");
    expect(columns).not.toContain("content_hash");
  });
});

describe("database operations contract (host-side simulation)", () => {
  test("favorite mutation is idempotent and does not touch reading position/recency", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);

    bunDb.exec(`
      INSERT INTO documents (id, uri, local_uri, name, mime_type, size, content_hash, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES ('fav-1', 'file:///a.pdf', NULL, 'A.pdf', 'application/pdf', 10, NULL, 'pdf', 100, 7, 55.5, 0, 100, 100);
    `);

    // Same SQL shape as Database.setFavorite(id, 1), applied twice.
    await (db as any).runAsync(
      `UPDATE documents SET favorite = ?, updated_at = ? WHERE id = ?`,
      [1, 200, "fav-1"],
    );
    await (db as any).runAsync(
      `UPDATE documents SET favorite = ?, updated_at = ? WHERE id = ?`,
      [1, 300, "fav-1"],
    );

    const row = bunDb
      .query(
        `SELECT favorite, page, percent, last_opened, updated_at FROM documents WHERE id = 'fav-1'`,
      )
      .get() as any;
    expect(row.favorite).toBe(1);
    expect(row.page).toBe(7);
    expect(row.percent).toBe(55.5);
    expect(row.last_opened).toBe(100); // unchanged
    expect(row.updated_at).toBe(300);
  });

  test("reading position update bumps recency and position only", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);

    bunDb.exec(`
      INSERT INTO documents (id, uri, local_uri, name, mime_type, size, content_hash, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES ('pos-1', 'file:///b.pdf', NULL, 'B.pdf', 'application/pdf', 10, NULL, 'pdf', 100, 1, 0, 1, 100, 100);
    `);

    // Same SQL shape as Database.updateReadingPosition.
    await (db as any).runAsync(
      `UPDATE documents
       SET page = ?, percent = ?, last_opened = ?, updated_at = ?
       WHERE id = ?`,
      [12, 80, 999, 999, "pos-1"],
    );

    const row = bunDb
      .query(
        `SELECT page, percent, last_opened, favorite, updated_at FROM documents WHERE id = 'pos-1'`,
      )
      .get() as any;
    expect(row.page).toBe(12);
    expect(row.percent).toBe(80);
    expect(row.last_opened).toBe(999);
    expect(row.updated_at).toBe(999);
    expect(row.favorite).toBe(1); // unchanged
  });

  test("fingerprint dedupe lookup returns most recent matching row", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);

    bunDb.exec(`
      INSERT INTO documents (id, uri, local_uri, name, mime_type, size, content_hash, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES
        ('old', 'file:///old.pdf', NULL, 'Old.pdf', 'application/pdf', 500, 'hash-abc', 'pdf', 100, 1, 0, 0, 100, 100),
        ('new', 'file:///new.pdf', NULL, 'New.pdf', 'application/pdf', 500, 'hash-abc', 'pdf', 200, 2, 10, 0, 200, 200),
        ('other', 'file:///other.pdf', NULL, 'Other.pdf', 'application/pdf', 999, 'hash-abc', 'pdf', 300, 1, 0, 0, 300, 300);
    `);

    // Same SQL shape as Database.findByFingerprint.
    const match = await (db as any).getFirstAsync(
      `SELECT * FROM documents
       WHERE content_hash = ? AND size = ?
       ORDER BY last_opened DESC
       LIMIT 1`,
      ["hash-abc", 500],
    );

    expect((match as any).id).toBe("new");
  });

  test("save + getDocuments returns rows ordered by last_opened desc", async () => {
    const { bunDb, db } = tracked();
    await migrateDatabase(db);

    const insert = `INSERT INTO documents (id, uri, local_uri, name, mime_type, size, content_hash, type, last_opened, page, percent, favorite, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    await (db as any).runAsync(insert, ["a", "file:///a.pdf", null, "A", "application/pdf", 1, null, "pdf", 100, 1, 0, 0, 1, 1]);
    await (db as any).runAsync(insert, ["b", "file:///b.pdf", null, "B", "application/pdf", 2, null, "pdf", 300, 1, 0, 0, 2, 2]);
    await (db as any).runAsync(insert, ["c", "file:///c.pdf", null, "C", "application/pdf", 3, null, "pdf", 200, 1, 0, 0, 3, 3]);

    const rows = await (db as any).getAllAsync(
      `SELECT id FROM documents ORDER BY last_opened DESC`,
    );
    expect((rows as any[]).map((r: any) => r.id)).toEqual(["b", "c", "a"]);
  });
});

describe("initializeDatabase dedupe contract (pure simulation)", () => {
  test("concurrent callers share one in-flight initialization (same pattern as client.ts)", async () => {
    // This mirrors the promise-dedupe guard in src/db/client.ts.
    // We can't import client.ts in Bun (it imports expo-sqlite), so we verify
    // the pattern directly.
    let openCount = 0;
    let initPromise: Promise<string> | null = null;

    async function initialize(): Promise<string> {
      if (!initPromise) {
        initPromise = (async () => {
          openCount += 1;
          // simulate async open+migrate
          await new Promise((r) => setTimeout(r, 10));
          return "db";
        })().catch((err) => {
          initPromise = null;
          throw err;
        });
      }
      return initPromise;
    }

    const [a, b, c] = await Promise.all([initialize(), initialize(), initialize()]);
    expect(a).toBe("db");
    expect(b).toBe("db");
    expect(c).toBe("db");
    expect(openCount).toBe(1);
  });

  test("failed initialization clears the guard so a retry can succeed", async () => {
    let attempts = 0;
    let initPromise: Promise<string> | null = null;

    async function initialize(): Promise<string> {
      if (!initPromise) {
        initPromise = (async () => {
          attempts += 1;
          if (attempts === 1) throw new Error("boom");
          return "db";
        })().catch((err) => {
          initPromise = null;
          throw err;
        });
      }
      return initPromise;
    }

    await expect(initialize()).rejects.toThrow("boom");
    await expect(initialize()).resolves.toBe("db");
    expect(attempts).toBe(2);
  });
});
