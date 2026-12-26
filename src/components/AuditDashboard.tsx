"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import type {
  AuditEvent,
  ReconciliationReport,
} from "../types/audit";

type AuditResponse = {
  events: AuditEvent[];
  reconciliation: ReconciliationReport;
};

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatMoney(value: string, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(Number(value));
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ");
}

export default function AuditDashboard() {
  const [moderationKey, setModerationKey] = useState("");
  const [data, setData] = useState<AuditResponse>();
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function loadAuditData(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/audit", {
        headers: { "x-moderation-key": moderationKey },
      });
      const result = (await response.json()) as AuditResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Audit data could not be loaded.");
      }
      setData(result);
    } catch (loadError) {
      setData(undefined);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "The audit service is unavailable.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Audit navigation">
          <Link href="/security">Identity &amp; fraud</Link>
          <Link href="/moderation">Review moderation</Link>
          <span>Audit &amp; reconciliation</span>
        </nav>
        <span className="secure-label">Staff access</span>
      </header>

      <main className="audit-page">
        <section className="audit-heading">
          <p className="eyebrow">Operations and controls</p>
          <h1>Audit &amp; reconciliation</h1>
          <p>
            Review a redacted history of key account, booking, support, and
            moderation actions alongside internal booking integrity checks.
          </p>
        </section>

        <form className="moderation-key-panel" onSubmit={loadAuditData}>
          <label>
            <span>Staff moderation key</span>
            <input
              type="password"
              value={moderationKey}
              onChange={(event) => setModerationKey(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" disabled={isLoading}>
            {isLoading ? "Loading..." : "Load audit data"}
          </button>
          {error && (
            <p className="moderation-error" role="alert">
              {error}
            </p>
          )}
        </form>

        {data ? (
          <>
            <section className="audit-disclaimer" role="note">
              <strong>Demo-payment limitation</strong>
              <p>
                This is an internal consistency report for booking and demo
                refund records. It does not match charges or payouts against a
                payment processor and is not a PCI DSS, GDPR, or other
                compliance certification.
              </p>
              <span>Generated {formatTimestamp(data.reconciliation.generatedAt)}</span>
            </section>

            <section className="audit-section">
              <div className="audit-section-heading">
                <div>
                  <p className="eyebrow">Booking records</p>
                  <h2>Reconciliation overview</h2>
                </div>
                <span>
                  {data.reconciliation.exceptions.length} integrity exception
                  {data.reconciliation.exceptions.length === 1 ? "" : "s"}
                </span>
              </div>

              {data.reconciliation.groups.length ? (
                <div className="audit-table-wrap">
                  <table className="audit-table">
                    <thead>
                      <tr>
                        <th>Currency</th>
                        <th>Booking status</th>
                        <th>Payment status</th>
                        <th>Bookings</th>
                        <th>Booking total</th>
                        <th>Refund total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.reconciliation.groups.map((group) => (
                        <tr
                          key={`${group.currency}-${group.bookingStatus}-${group.paymentStatus}`}
                        >
                          <td>{group.currency}</td>
                          <td>{formatLabel(group.bookingStatus)}</td>
                          <td>{formatLabel(group.paymentStatus)}</td>
                          <td>{group.bookingCount}</td>
                          <td>{formatMoney(group.bookingTotal, group.currency)}</td>
                          <td>{formatMoney(group.refundTotal, group.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="audit-empty">No booking records to reconcile.</div>
              )}

              <div className="audit-exceptions">
                <h3>Integrity exceptions</h3>
                {data.reconciliation.exceptions.length ? (
                  data.reconciliation.exceptions.map((exception) => (
                    <article
                      className="audit-exception"
                      key={`${exception.bookingId}-${exception.reason}`}
                    >
                      <div>
                        <strong>{exception.stayName}</strong>
                        <span>
                          {exception.bookingId} · {exception.currency}{" "}
                          {exception.total}
                        </span>
                      </div>
                      <p>{exception.reason}</p>
                    </article>
                  ))
                ) : (
                  <p className="audit-empty">
                    No booking consistency exceptions found.
                  </p>
                )}
              </div>
            </section>

            <section className="audit-section">
              <div className="audit-section-heading">
                <div>
                  <p className="eyebrow">Append-only event history</p>
                  <h2>Recent audit events</h2>
                </div>
                <span>Latest {data.events.length}</span>
              </div>
              {data.events.length ? (
                <div className="audit-event-list">
                  {data.events.map((event) => (
                    <article className="audit-event" key={event.id}>
                      <div className="audit-event-heading">
                        <div>
                          <strong>{formatLabel(event.action)}</strong>
                          <span>
                            {event.entityType} · {event.entityId}
                          </span>
                        </div>
                        <time dateTime={event.createdAt}>
                          {formatTimestamp(event.createdAt)}
                        </time>
                      </div>
                      <p>
                        Actor: {event.actorType}
                        {event.actorId ? ` · ${event.actorId}` : ""}
                      </p>
                      <pre>{JSON.stringify(event.metadata, null, 2)}</pre>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="audit-empty">No audit events recorded yet.</div>
              )}
            </section>
          </>
        ) : (
          <div className="audit-empty">
            Enter your staff moderation key to load the audit log and report.
          </div>
        )}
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
