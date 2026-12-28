"use client";

import Link from "next/link";
import { useState } from "react";
import { stayInventory } from "../data/stays";
import type {
  PartnerApplicationReviewItem,
  PartnerApplicationStatus,
} from "../types/partners";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function PartnerReviewDashboard() {
  const [staffKey, setStaffKey] = useState("");
  const [applications, setApplications] = useState<
    PartnerApplicationReviewItem[]
  >([]);
  const [selected, setSelected] = useState<PartnerApplicationReviewItem>();
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [staySlug, setStaySlug] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  async function loadApplications() {
    setError("");
    setMessage("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/partners/review", {
        headers: { "x-support-key": staffKey },
      });
      const result = (await response.json()) as {
        applications?: PartnerApplicationReviewItem[];
        error?: string;
      };
      if (!response.ok || !result.applications) {
        throw new Error(result.error ?? "Applications could not be loaded.");
      }
      setApplications(result.applications);
      setSelected(undefined);
      setReviewerNotes("");
      setStaySlug("");
    } catch (loadError) {
      setApplications([]);
      setSelected(undefined);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Applications could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function reviewApplication(
    status: Exclude<PartnerApplicationStatus, "pending">,
  ) {
    if (!selected) return;
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch(`/api/partners/review/${selected.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-support-key": staffKey,
        },
        body: JSON.stringify({
          status,
          reviewerNotes: reviewerNotes.trim() || undefined,
          staySlug: status === "approved" ? staySlug : undefined,
        }),
      });
      const result = (await response.json()) as {
        application?: PartnerApplicationReviewItem;
        error?: string;
      };
      if (!response.ok || !result.application) {
        throw new Error(result.error ?? "The application could not be reviewed.");
      }

      setApplications((current) =>
        current.filter((application) => application.id !== selected.id),
      );
      setSelected(undefined);
      setReviewerNotes("");
      setStaySlug("");
      setMessage(
        status === "approved"
          ? "Application approved. The property remains unpublished."
          : "Application rejected and the applicant's note was saved.",
      );
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : "The application could not be reviewed.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Partner review navigation">
          <Link href="/partners">Partner applications</Link>
          <Link href="/partners/finance">Partner finance</Link>
          <Link href="/partners/quality">Quality monitoring</Link>
          <Link href="/inventory/manage">Stay inventory</Link>
          <Link href="/support">Support queue</Link>
        </nav>
        <span className="secure-label">Staff access</span>
      </header>

      <main className="support-page">
        <section className="support-page-heading">
          <p className="eyebrow">Supply partner onboarding</p>
          <h1>Property applications</h1>
          <p>
            Review each application. Approval does not create or publish a
            listing.
          </p>
        </section>

        <form
          className="support-key-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void loadApplications();
          }}
        >
          <label>
            <span>Support staff key</span>
            <input
              type="password"
              value={staffKey}
              onChange={(event) => setStaffKey(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" disabled={isLoading}>
            {isLoading ? "Loading..." : "Load applications"}
          </button>
        </form>
        {error && (
          <p className="support-error" role="alert">
            {error}
          </p>
        )}
        {message && <p className="partner-review-message" role="status">{message}</p>}

        <div className="support-queue-layout">
          <section className="support-queue-list" aria-label="Property applications">
            <h2>Pending applications</h2>
            {applications.length > 0 ? (
              applications.map((application) => (
                <button
                  type="button"
                  className={`support-ticket-option${selected?.id === application.id ? " is-selected" : ""}`}
                  key={application.id}
                  onClick={() => {
                    setSelected(application);
                    setReviewerNotes("");
                    setStaySlug(application.staySlug ?? "");
                    setMessage("");
                  }}
                >
                  <span className="support-ticket-option-heading">
                    <strong>{application.propertyName}</strong>
                    <span className="partner-status status-pending">pending</span>
                  </span>
                  <span>
                    {application.propertyType} · {application.location}
                  </span>
                  <span>
                    {application.applicantName} · {application.applicantEmail}
                  </span>
                </button>
              ))
            ) : (
              <p>
                {isLoading
                  ? "Loading applications..."
                  : "Load the queue to see pending applications."}
              </p>
            )}
          </section>

          <section className="support-thread support-staff-thread">
            {selected ? (
              <>
                <div className="support-thread-heading">
                  <div>
                    <p>
                      {selected.applicantName} · {selected.applicantEmail}
                    </p>
                    <h2>{selected.propertyName}</h2>
                  </div>
                  <span className="partner-status status-pending">pending</span>
                </div>
                <p className="support-booking-reference">
                  {selected.propertyType} · {selected.location} ·{" "}
                  {selected.roomCount} rooms or units
                </p>
                <p className="support-booking-reference">Property verification region: {selected.countryCode}. Compare with the applicant’s staff-reviewed identity country in the security queue.</p>
                {selected.websiteUrl && (
                  <p className="partner-website">{selected.websiteUrl}</p>
                )}
                <p className="partner-description">{selected.description}</p>
                <p className="partner-phone">
                  Business phone: {selected.contactPhone}
                </p>
                <p className="partner-submitted">
                  Submitted {formatTimestamp(selected.createdAt)}
                </p>
                <label className="partner-review-notes">
                  <span>Catalog stay mapping (required for approval)</span>
                  <select
                    value={staySlug}
                    onChange={(event) => setStaySlug(event.target.value)}
                  >
                    <option value="">Choose a stay</option>
                    {stayInventory.map((stay) => (
                      <option value={stay.slug} key={stay.slug}>
                        {stay.name} - {stay.location}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="partner-review-notes">
                  <span>Note visible to the applicant (required for rejection)</span>
                  <textarea
                    value={reviewerNotes}
                    onChange={(event) => setReviewerNotes(event.target.value)}
                    maxLength={1000}
                    rows={4}
                  />
                </label>
                <div className="partner-review-actions">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void reviewApplication("approved")}
                  >
                    {isSaving ? "Saving..." : "Approve application"}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void reviewApplication("rejected")}
                  >
                    {isSaving ? "Saving..." : "Reject application"}
                  </button>
                </div>
              </>
            ) : (
              <div className="support-thread-empty">
                <h2>Select an application</h2>
                <p>Choose a pending application to review its details.</p>
              </div>
            )}
          </section>
        </div>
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
