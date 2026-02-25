import { useEffect, useMemo, useRef, useState } from "react";
import { Group, Identity, generateProof } from "@semaphore-protocol/core";
import { QRCodeCanvas } from "qrcode.react";
import { Html5Qrcode } from "html5-qrcode";

const PERIODS = ["FEB_2026", "MAR_2026", "APR_2026"];
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4000";
const IDENTITY_STORAGE_KEY = "ration_zk_identity_v1";
const SCANNER_ELEMENT_ID = "qr-reader";

const CLAIMS = [
  { key: "WHEAT", label: "Claim 15kg Wheat", accent: "#E0B06A" },
  { key: "PEAS", label: "Claim 5kg Yellow Peas", accent: "#B7D66A" },
  { key: "OIL", label: "Claim 1L Cooking Oil", accent: "#F1C85B" }
];

function App() {
  const [activeTab, setActiveTab] = useState("admin");
  const [period, setPeriod] = useState(PERIODS[0]);
  const [status, setStatus] = useState({ tone: "idle", message: "Awaiting claim." });
  const [identity, setIdentity] = useState(null);
  const [identityCommitment, setIdentityCommitment] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [lastProof, setLastProof] = useState(null);
  const [lastClaimMeta, setLastClaimMeta] = useState(null);
  const [identitySecret, setIdentitySecret] = useState("");
  const [scannerActive, setScannerActive] = useState(false);
  const [scanMessage, setScanMessage] = useState("Ready to scan ID QR.");
  const scannerRef = useRef(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (!stored) {
      return;
    }

    try {
      const restored = Identity.import(stored);
      setIdentity(restored);
      setIdentityCommitment(restored.commitment.toString());
      setIdentitySecret(stored);
    } catch (err) {
      window.localStorage.removeItem(IDENTITY_STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    if (!scannerActive || activeTab !== "distribution") {
      return;
    }

    const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          try {
            const restored = Identity.import(decodedText);
            window.localStorage.setItem(IDENTITY_STORAGE_KEY, decodedText);
            setIdentity(restored);
            setIdentityCommitment(restored.commitment.toString());
            setIdentitySecret(decodedText);
            setScanMessage("Identity loaded from QR.");
            setScannerActive(false);
          } catch (err) {
            setScanMessage("Invalid identity QR code.");
          }
        },
        () => { }
      )
      .catch(() => {
        setScanMessage("Unable to access camera.");
      });

    return () => {
      scanner
        .stop()
        .then(() => scanner.clear())
        .catch(() => { });
    };
  }, [scannerActive, activeTab]);

  const statusClasses = useMemo(() => {
    if (status.tone === "success") {
      return "border-emerald-400/40 bg-emerald-500/10 text-emerald-100";
    }
    if (status.tone === "error") {
      return "border-rose-400/40 bg-rose-500/10 text-rose-100";
    }
    return "border-white/10 bg-white/5 text-white/70";
  }, [status.tone]);

  const handleRegisterIdentity = async () => {
    setIsBusy(true);
    setStatus({ tone: "idle", message: "Registering new identity..." });

    try {
      const created = new Identity();
      const commitment = created.commitment.toString();

      const response = await fetch(`${API_BASE}/api/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commitment })
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || "Failed to register commitment");
      }

      const secret = created.export();
      window.localStorage.setItem(IDENTITY_STORAGE_KEY, secret);
      setIdentity(created);
      setIdentityCommitment(commitment);
      setIdentitySecret(secret);
      setStatus({ tone: "success", message: "IDP registered on the server." });
    } catch (err) {
      setStatus({
        tone: "error",
        message: err instanceof Error ? err.message : "Registration failed."
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleGenerateProof = async (itemKey) => {
    if (!identity) {
      setStatus({ tone: "error", message: "No local identity found. Register first." });
      return;
    }

    setIsBusy(true);
    setStatus({ tone: "idle", message: `Preparing proof for ${itemKey} (${period})...` });

    try {
      const response = await fetch(`${API_BASE}/api/group`);
      if (!response.ok) {
        throw new Error("Unable to fetch group");
      }

      const { members } = await response.json();
      if (!members || members.length === 0) {
        throw new Error("No registered members");
      }

      const group = new Group(members);
      const externalNullifier = `${itemKey}_${period}`;
      const proof = await generateProof(identity, group, itemKey, externalNullifier);

      setLastProof(proof);
      setLastClaimMeta({ itemKey, period, externalNullifier });

      const claimResponse = await fetch(`${API_BASE}/api/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proof,
          externalNullifier,
          itemType: itemKey,
          period
        })
      });

      if (!claimResponse.ok) {
        const payload = await claimResponse.json().catch(() => ({}));
        throw new Error(payload.error || "Claim rejected");
      }

      setStatus({ tone: "success", message: `Claim recorded for ${itemKey} (${period}).` });
    } catch (err) {
      setStatus({
        tone: "error",
        message: err instanceof Error ? err.message : "Failed to generate proof."
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-site text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <p className="text-sm uppercase tracking-[0.4em] text-white/60">
              Tigray Relief Ledger
            </p>
            <h1 className="text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Tigray Ration-ZK
            </h1>
            <p className="max-w-xl text-base text-white/70">
              Offline-first ration distribution using anonymous proof of eligibility. No names, no
              IDs, no tracking beyond the monthly claim.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-sm text-white/70">
            <p className="font-medium text-white">Month snapshot</p>
            <p className="text-xs uppercase tracking-[0.35em] text-white/50">Current period</p>
            <p className="mt-2 text-2xl font-semibold text-white">{period}</p>
          </div>
        </header>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveTab("admin")}
            className={`tab-button ${activeTab === "admin" ? "tab-active" : "tab-inactive"}`}
          >
            Admin Console
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("distribution")}
            className={`tab-button ${activeTab === "distribution" ? "tab-active" : "tab-inactive"}`}
          >
            Distribution Desk
          </button>
        </div>

        {activeTab === "admin" ? (
          <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="panel">
              <h2 className="panel-title">Register New IDP</h2>
              <p className="panel-subtitle">
                Generate a fresh Semaphore identity and store the commitment on the local server.
              </p>
              <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
                <button className="primary-button" type="button" onClick={handleRegisterIdentity}>
                  Register New IDP
                </button>
                <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                  <p className="text-white/50">Local commitment</p>
                  <p className="text-sm font-semibold text-white break-all">
                    {identityCommitment || "Not generated"}
                  </p>
                </div>
              </div>
              {identitySecret ? (
                <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
                  <p className="text-xs uppercase tracking-[0.3em] text-white/50">
                    Identity QR (share with IDP)
                  </p>
                  <div className="mt-4 flex flex-col items-center gap-3">
                    <div className="rounded-2xl bg-white p-3">
                      <QRCodeCanvas value={identitySecret} size={180} includeMargin />
                    </div>
                    <p className="text-xs text-white/60">Scan at distribution desk to load identity.</p>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="panel">
              <h3 className="panel-title">Privacy brief</h3>
              <ul className="mt-4 space-y-3 text-sm text-white/70">
                <li>Only hashed commitments are stored.</li>
                <li>Proofs verify eligibility without revealing identity.</li>
                <li>Each item is claimable once per month.</li>
              </ul>
              <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-white/60">
                Keep devices offline and sync at day end for resiliency.
              </div>
            </div>
          </section>
        ) : (
          <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="panel">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="panel-title">Distribute monthly ration</h2>
                  <p className="panel-subtitle">
                    Select a period, then verify one item at a time with a zero-knowledge proof.
                  </p>
                </div>
                <select
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"
                >
                  {PERIODS.map((value) => (
                    <option key={value} value={value} className="text-slate-900">
                      {value}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.3em] text-white/50">ID Scan</p>
                    <p className="text-sm text-white/70">{scanMessage}</p>
                  </div>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      setScanMessage("Ready to scan ID QR.");
                      setScannerActive((prev) => !prev);
                    }}
                  >
                    {scannerActive ? "Stop Scanner" : "Start Scanner"}
                  </button>
                </div>
                {scannerActive ? (
                  <div className="mt-4 rounded-2xl border border-white/10 bg-black/40 p-3">
                    <div id={SCANNER_ELEMENT_ID} className="min-h-[240px]" />
                  </div>
                ) : null}
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {CLAIMS.map((claim) => (
                  <button
                    key={claim.key}
                    type="button"
                    className={`claim-button ${isBusy ? "opacity-60 cursor-not-allowed" : ""}`}
                    style={{ borderColor: claim.accent, color: claim.accent }}
                    onClick={() => handleGenerateProof(claim.key)}
                    disabled={isBusy}
                  >
                    {claim.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="panel">
              <h3 className="panel-title">Status</h3>
              <div className={`mt-4 rounded-2xl border px-4 py-5 text-sm ${statusClasses}`}>
                {status.message}
              </div>
              <div className="mt-6 space-y-3 text-sm text-white/70">
                <p>Success means the nullifier has been recorded.</p>
                <p>Already claimed will block double-dipping.</p>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default App;
