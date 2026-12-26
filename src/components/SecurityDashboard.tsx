"use client";

import Link from "next/link";
import { useState } from "react";
import { FraudSignal, IdentityVerification } from "../types/trust";

export default function SecurityDashboard() {
  const [moderationKey, setModerationKey] = useState("");
  const [identities, setIdentities] = useState<IdentityVerification[]>([]);
  const [fraudSignals, setFraudSignals] = useState<FraudSignal[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function loadQueue() {
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/security", {
        headers: { "x-moderation-key": moderationKey },
      });
      const result = (await response.json()) as {
        identities?: IdentityVerification[];
        fraudSignals?: FraudSignal[];
        error?: string;
      };
      if (!response.ok) {
        setError(result.error ?? "Security queue could not be loaded.");
        setIsLoading(false);
        return;
      }
      setIdentities(result.identities ?? []);
      setFraudSignals(result.fraudSignals ?? []);
      setIsLoading(false);
    } catch {
      setError("The security service is unavailable.");
      setIsLoading(false);
    }
  }

  async function reviewIdentity(
    accountId: string,
    status: "verified" | "rejected",
  ) {
    setError("");
    try {
      const response = await fetch("/api/security", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-moderation-key": moderationKey,
        },
        body: JSON.stringify({
          type: "identity",
          accountId,
          status,
          notes:
            status === "verified"
              ? "Identity details reviewed and verified."
              : "Identity details could not be verified.",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Identity review failed.");
        return;
      }
      setIdentities((current) =>
        current.filter((item) => item.accountId !== accountId),
      );
    } catch {
      setError("The security service is unavailable.");
    }
  }

  async function reviewFraud(
    id: string,
    decision: "allow" | "block",
  ) {
    setError("");
    try {
      const response = await fetch("/api/security", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-moderation-key": moderationKey,
        },
        body: JSON.stringify({
          type: "fraud",
          id,
          status: "resolved",
          decision,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Fraud review failed.");
        return;
      }
      setFraudSignals((current) =>
        current.filter((item) => item.id !== id),
      );
    } catch {
      setError("The security service is unavailable.");
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Security navigation">
          <Link href="/moderation">Reviews</Link>
          <Link href="/audit">Audit &amp; reconciliation</Link>
          <span>Identity & fraud</span>
        </nav>
        <span className="secure-label">Security review</span>
      </header>

      <main className="security-page">
        <section className="security-heading">
          <p className="eyebrow">Trust and safety</p>
          <h1>Identity and fraud review</h1>
          <p>
            Review verification requests and suspicious payment signals before
            allowing a traveler or transaction.
          </p>
        </section>

        <section className="security-key-panel">
          <label>
            <span>Moderation key</span>
            <input
              type="password"
              value={moderationKey}
              onChange={(event) => setModerationKey(event.target.value)}
              placeholder="Enter the moderation secret"
            />
          </label>
          <button type="button" onClick={loadQueue} disabled={isLoading}>
            {isLoading ? "Loading..." : "Load security queue"}
          </button>
          {error && <p className="security-error">{error}</p>}
        </section>

        <section className="security-section">
          <div className="security-section-heading">
            <h2>Identity verification requests</h2>
            <span>{identities.length} pending</span>
          </div>
          {identities.length === 0 ? (
            <div className="security-empty">No pending identity requests.</div>
          ) : (
            identities.map((identity) => (
              <article className="security-card" key={identity.accountId}>
                <div>
                  <p>{identity.countryCode}</p>
                  <h3>{identity.documentType}</h3>
                  <span>
                    Last four digits: {identity.documentLastFour}
                  </span>
                </div>
                <div className="security-actions">
                  <button
                    type="button"
                    onClick={() =>
                      reviewIdentity(identity.accountId, "verified")
                    }
                  >
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      reviewIdentity(identity.accountId, "rejected")
                    }
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))
          )}
        </section>

        <section className="security-section">
          <div className="security-section-heading">
            <h2>Suspicious payment signals</h2>
            <span>{fraudSignals.length} pending</span>
          </div>
          {fraudSignals.length === 0 ? (
            <div className="security-empty">No pending fraud signals.</div>
          ) : (
            fraudSignals.map((signal) => (
              <article className="security-card fraud-card" key={signal.id}>
                <div>
                  <p>{signal.level} risk · score {signal.score}</p>
                  <h3>{signal.decision} recommendation</h3>
                  <ul>
                    {signal.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <span>
                    IP: {signal.ipAddress ?? "Unavailable"} · Booking:{" "}
                    {signal.bookingId?.slice(0, 8) ?? "Not created"}
                  </span>
                </div>
                <div className="security-actions">
                  <button
                    type="button"
                    onClick={() => reviewFraud(signal.id, "allow")}
                  >
                    Allow
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewFraud(signal.id, "block")}
                  >
                    Block
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </main>

      <footer>
        <Link className="brand footer-brand" href="/">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
