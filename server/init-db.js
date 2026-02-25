const { db, initDb, dbPath } = require("./db");

initDb()
    .then(() => {
        console.log(`Database initialized at ${dbPath}`);
        db.close();
    })
    .catch((err) => {
        console.error("Failed to initialize database", err);
        db.close();
        process.exit(1);
    });
