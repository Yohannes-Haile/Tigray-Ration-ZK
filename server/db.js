const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const dbPath = path.join(__dirname, "..", "ration_zk.db");
const db = new sqlite3.Database(dbPath);

function initDb() {
    const schemaSql = `
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY,
      commitment TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ration_claims (
      id INTEGER PRIMARY KEY,
      item_type TEXT,
      period TEXT,
      nullifier_hash TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_ration_claims_item_period
      ON ration_claims(item_type, period);
  `;

    return new Promise((resolve, reject) => {
        db.exec(schemaSql, (err) => {
            if (err) {
                reject(err);
                return;
            }

            resolve();
        });
    });
}

module.exports = { db, initDb, dbPath };
