const express = require("express");
const cors = require("cors");
const { Group, verifyProof } = require("@semaphore-protocol/core");
const { encodeBytes32String, toBigInt } = require("ethers");
const { db, initDb } = require("./db");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) {
                reject(err);
                return;
            }

            resolve(rows);
        });
    });
}

function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) {
                reject(err);
                return;
            }

            resolve(row);
        });
    });
}

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) {
                reject(err);
                return;
            }

            resolve(this);
        });
    });
}

function toScopeBigInt(value) {
    try {
        return toBigInt(value);
    } catch (err) {
        return toBigInt(encodeBytes32String(String(value)));
    }
}

async function buildGroupFromDb() {
    const rows = await dbAll("SELECT commitment FROM members ORDER BY id ASC");
    const members = rows.map((row) => row.commitment);
    const group = new Group(members);

    return { group, members };
}

app.get("/api/group", async (_req, res) => {
    try {
        const rows = await dbAll("SELECT commitment FROM members ORDER BY id ASC");
        res.json({ members: rows.map((row) => row.commitment) });
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch group" });
    }
});

app.post("/api/register", async (req, res) => {
    const { commitment } = req.body || {};

    if (!commitment || typeof commitment !== "string") {
        res.status(400).json({ error: "Invalid commitment" });
        return;
    }

    try {
        await dbRun("INSERT INTO members (commitment) VALUES (?)", [commitment]);
        res.status(201).json({ message: "Registered" });
    } catch (err) {
        if (String(err.message || "").includes("UNIQUE")) {
            res.status(409).json({ error: "Commitment already registered" });
            return;
        }

        res.status(500).json({ error: "Failed to register commitment" });
    }
});

app.post("/api/claim", async (req, res) => {
    const { proof, externalNullifier, itemType, period } = req.body || {};

    if (!proof || typeof proof !== "object") {
        res.status(400).json({ error: "Missing proof" });
        return;
    }

    if (!externalNullifier || typeof externalNullifier !== "string") {
        res.status(400).json({ error: "Missing external nullifier" });
        return;
    }

    if (!itemType || typeof itemType !== "string" || !period || typeof period !== "string") {
        res.status(400).json({ error: "Missing item type or period" });
        return;
    }

    try {
        const { group, members } = await buildGroupFromDb();

        if (members.length === 0) {
            res.status(400).json({ error: "No registered members" });
            return;
        }

        const expectedScope = toScopeBigInt(externalNullifier).toString();
        const expectedRoot = group.root.toString();

        if (proof.scope !== expectedScope) {
            res.status(400).json({ error: "Invalid external nullifier" });
            return;
        }

        if (proof.merkleTreeRoot !== expectedRoot) {
            res.status(400).json({ error: "Invalid group root" });
            return;
        }

        const isValid = await verifyProof(proof);

        if (!isValid) {
            res.status(400).json({ error: "Invalid proof" });
            return;
        }

        const existing = await dbGet(
            "SELECT id FROM ration_claims WHERE nullifier_hash = ?",
            [proof.nullifier]
        );

        if (existing) {
            res.status(400).json({ error: "Quota already claimed" });
            return;
        }

        await dbRun(
            "INSERT INTO ration_claims (item_type, period, nullifier_hash) VALUES (?, ?, ?)",
            [itemType, period, proof.nullifier]
        );

        res.json({ message: "Success" });
    } catch (err) {
        console.error("Claim processing failed", err);
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to process claim"
        });
    }
});

initDb()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Ration-ZK server listening on port ${PORT}`);
        });
    })
    .catch((err) => {
        console.error("Failed to initialize database", err);
        process.exit(1);
    });
