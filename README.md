# Tigray Ration-ZK

Privacy-preserving, offline-first ration distribution prototype using Semaphore zero-knowledge proofs. The system prevents double-dipping without storing real names or IDs.

## Overview
- Frontend: React (Vite) + Tailwind CSS
- Backend: Node.js + Express
- Database: SQLite
- ZK: Semaphore (identity, group, proof, nullifier)

Core idea: each IDP has a local Semaphore identity. The server stores only the identity commitment (a hash), and stores claim nullifiers to prevent a second claim for the same item and month.

## Context and Motivation: The Tigray Crisis
This project was developed to address the humanitarian and infrastructure challenges following the conflict in Tigray (2020-2022).

| Challenge | Tigray Ration-ZK solution |
| --- | --- |
| Infrastructure blackout | Local-first architecture: operates on local LANs and SQLite, ensuring aid continues during total internet shutdowns. |
| Surveillance risks | Zero-knowledge privacy: replaces name-based hitlists with mathematical hashes. No personal data is stored on the server. |
| Lost identification | Self-sovereign identity: IDPs hold their own private keys via QR codes, allowing claims even if physical IDs are lost. |
| Resource scarcity | Cryptographic nullifiers: prevents corruption and double-dipping by ensuring each identity can only claim a specific ration once per period. |

"In a post-conflict zone, a list of names is a liability. This ledger proves that code can be a tool for human dignity, ensuring fair distribution without compromising safety."

## Architecture
- **Client** (Distribution/Admin UI)
  - Generates/loads a local identity.
  - Admin registers a commitment with the server.
  - Distribution desk generates a proof for an item + month and submits it.
  - Optional QR workflow: Admin displays `identity.export()` as QR; Distribution scans QR to load identity.
- **Server**
  - Keeps a group of commitments.
  - Verifies proofs and stores nullifiers.
  - Rejects duplicate nullifiers for the same item/month.

## Database Schema
SQLite file: `ration_zk.db`

### members
- `id` INTEGER PRIMARY KEY
- `commitment` TEXT UNIQUE
- `created_at` DATETIME

### ration_claims
- `id` INTEGER PRIMARY KEY
- `item_type` TEXT
- `period` TEXT
- `nullifier_hash` TEXT UNIQUE
- `created_at` DATETIME

## API Endpoints
Base URL: `http://localhost:4000`

### GET /api/group
Returns all identity commitments used to reconstruct the Semaphore group.

**Response**
```json
{ "members": ["commitment1", "commitment2"] }
```

### POST /api/register
Registers a commitment in the group.

**Body**
```json
{ "commitment": "<string>" }
```

### POST /api/claim
Verifies a proof and stores a nullifier if not already claimed.

**Body**
```json
{
  "proof": { "merkleTreeDepth": 20, "merkleTreeRoot": "...", "nullifier": "...", "message": "...", "scope": "...", "points": "..." },
  "externalNullifier": "WHEAT_FEB_2026",
  "itemType": "WHEAT",
  "period": "FEB_2026"
}
```

**Responses**
- `200 OK` -> `{ "message": "Success" }`
- `400` -> `{ "error": "Quota already claimed" }`

## Semaphore Logic
- **Identity**: created locally on device (`new Identity()`)
- **Commitment**: `identity.commitment`, stored on server in `members`
- **External nullifier**: `ITEM_PERIOD` (e.g., `WHEAT_FEB_2026`)
- **Proof**: generated client-side with `generateProof(identity, group, item, externalNullifier)`
- **Nullifier**: stored server-side to block second claim for same item + period

## QR Workflow (Optional)
- Admin generates identity and registers commitment.
- Admin shows QR of `identity.export()`.
- Distribution desk scans QR to restore identity and claim ration.

## Running the Project

### 1) Backend
From the workspace root:
```powershell
npm run init-db
npm run server
```

### 2) Frontend
From the client folder:
```powershell
cd client
npm install
npm run dev
```

Visit: `http://localhost:5173`

## Test Flow
1. Admin tab -> Register New IDP (commitment sent to server)
2. Distribution tab -> Scan QR or use stored identity
3. Claim an item (WHEAT/PEAS/OIL)
4. Claim same item again for the same month -> rejected

## Screenshots
Add screenshots to illustrate the UI:

1. Admin console with generated QR
  - File: `docs/screenshots/admin-qr.png`
2. Distribution desk with QR scanner active
  - File: `docs/screenshots/distribution-scan.png`
3. Successful claim status
  - File: `docs/screenshots/claim-success.png`
4. Duplicate claim rejected
  - File: `docs/screenshots/claim-duplicate.png`

## QR Workflow (Step-by-Step)
Add these screenshots in order:

1. **Register Identity**
  - Action: Click "Register New IDP" in the Admin Console.
  - Screenshot: `docs/screenshots/qr-step-1-register.png`
2. **Display QR Code**
  - Action: Show the QR code containing `identity.export()`.
  - Screenshot: `docs/screenshots/qr-step-2-display.png`
3. **Scan QR Code**
  - Action: On Distribution Desk, click "Start Scanner" and scan the QR.
  - Screenshot: `docs/screenshots/qr-step-3-scan.png`
4. **Identity Loaded**
  - Action: Confirm the status shows identity loaded.
  - Screenshot: `docs/screenshots/qr-step-4-loaded.png`
5. **Claim Item**
  - Action: Select item and claim (proof generated + submitted).
  - Screenshot: `docs/screenshots/qr-step-5-claim.png`

## Notes
- The system is privacy-preserving: the server never sees real names or IDs.
- Identities should be persistent. Do not re-register monthly.
- Camera scanning requires HTTPS or localhost.

## Troubleshooting

### CORS errors
- Symptom: Browser console shows CORS blocked or `Failed to fetch`.
- Fix: Ensure the backend is running at `http://localhost:4000` and that the frontend uses the same URL in `VITE_API_BASE`.
- Check: Server should log "Ration-ZK server listening on port 4000".

### Camera access denied
- Symptom: QR scanner fails to start or shows "Unable to access camera".
- Fix: Use `http://localhost:5173` or HTTPS. Browsers block camera on insecure non-localhost origins.
- Check: Grant camera permission in the browser site settings.

### Missing node_modules
- Symptom: Vite or Node reports missing packages (e.g., `Failed to resolve import`).
- Fix: Run `npm install` in the missing folder (`client/` or root).
- Check: Ensure `node_modules/` exists for the folder you are running.

## Folder Structure
```
server/         Express API + SQLite
client/         React UI
ration_zk.db    Local SQLite database
```
