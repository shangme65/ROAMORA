"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import {
  partnerPropertyTypes,
  type PartnerApplication,
} from "../types/partners";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function PartnerApplicationPage({
  accountName,
  accountEmail,
  initialApplications,
}: {
  accountName: string;
  accountEmail: string;
  initialApplications: PartnerApplication[];
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch("/api/partners/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyName: formData.get("propertyName"),
          propertyType: formData.get("propertyType"),
          location: formData.get("location"),
          roomCount: Number(formData.get("roomCount")),
          websiteUrl: formData.get("websiteUrl"),
          description: formData.get("description"),
          contactPhone: formData.get("contactPhone"),
          ownershipConfirmed: formData.get("ownershipConfirmed") === "on",
        }),
      });
      const result = (await response.json()) as {
        application?: PartnerApplication;
        error?: string;
      };
      const responseApplication = result.application;
      if (response.status === 409 && responseApplication) {
        setApplications((current) => [
          responseApplication,
          ...current.filter((item) => item.id !== responseApplication.id),
        ]);
        setMessage(result.error ?? "This property is already under review.");
        return;
      }
      if (!response.ok || !responseApplication) {
        setError(result.error ?? "The property application could not be sent.");
        return;
      }

      setApplications((current) => [responseApplication, ...current]);
      form.reset();
      setMessage(
        "Application submitted. Our team will review it; this does not publish a listing.",
      );
    } catch {
      setError("The partner application service is unavailable.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Partner navigation">
          <Link href="/">Flights</Link>
          <Link href="/stays">Stays</Link>
          <span>Partner with us</span>
          <Link href="/partners/dashboard">Host dashboard</Link>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="partner-page">
        <section className="partner-intro">
          <p className="eyebrow">Supply partner onboarding</p>
          <h1>Bring your property to Roamora</h1>
          <p>
            Submit your property details for review. We will contact you using
            the account details below if we need more information.
          </p>
        </section>

        <section className="partner-panel">
          <div className="partner-account">
            <span>Applying as</span>
            <strong>{accountName}</strong>
            <span>{accountEmail}</span>
          </div>
          <form
            className="partner-application-form"
            onSubmit={submitApplication}
          >
            <label>
              <span>Property name</span>
              <input
                name="propertyName"
                minLength={2}
                maxLength={120}
                autoComplete="organization"
                required
              />
            </label>
            <label>
              <span>Property type</span>
              <select name="propertyType" defaultValue="" required>
                <option value="" disabled>
                  Choose a property type
                </option>
                {partnerPropertyTypes.map((propertyType) => (
                  <option value={propertyType} key={propertyType}>
                    {propertyType}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>City and country</span>
              <input
                name="location"
                minLength={3}
                maxLength={200}
                autoComplete="address-level2"
                placeholder="Lisbon, Portugal"
                required
              />
            </label>
            <label>
              <span>Property country code (ISO 3166-1 alpha-2)</span>
              <input name="countryCode" minLength={2} maxLength={2} pattern="[A-Za-z]{2}" placeholder="PT" autoComplete="country" required />
            </label>
            <label>
              <span>Number of rooms or units</span>
              <input
                name="roomCount"
                type="number"
                min={1}
                max={1000}
                step={1}
                required
              />
            </label>
            <label>
              <span>Property website (optional)</span>
              <input
                name="websiteUrl"
                type="url"
                maxLength={300}
                placeholder="https://example.com"
              />
            </label>
            <label>
              <span>Business phone</span>
              <input
                name="contactPhone"
                type="tel"
                minLength={7}
                maxLength={40}
                autoComplete="tel"
                required
              />
            </label>
            <label className="partner-description">
              <span>Tell us about the property</span>
              <textarea
                name="description"
                minLength={30}
                maxLength={2000}
                rows={5}
                required
              />
            </label>
            <label className="partner-authorization">
              <input name="ownershipConfirmed" type="checkbox" required />
              <span>
                I am authorized to represent this property and confirm these
                details are accurate.
              </span>
            </label>
            <p className="partner-review-notice">
              Applications require staff review. Approval does not publish a
              listing or make it bookable; property setup and inventory tools
              are not part of this application stage.
            </p>
            {error && (
              <p className="partner-form-error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="partner-form-message" role="status">
                {message}
              </p>
            )}
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Submitting..." : "Submit for review"}
            </button>
          </form>
        </section>

        <section className="partner-applications">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Your submissions</p>
              <h2>Application status</h2>
            </div>
            <span>{applications.length} applications</span>
          </div>
          {applications.length > 0 ? (
            <div className="partner-application-list">
              {applications.map((application) => (
                <article
                  className="partner-application-card"
                  key={application.id}
                >
                  <div>
                    <strong>{application.propertyName}</strong>
                    <span>
                      {application.propertyType} · {application.location}
                    </span>
                    <span>Submitted {formatTimestamp(application.createdAt)}</span>
                    {application.reviewerNotes && (
                      <p>{application.reviewerNotes}</p>
                    )}
                  </div>
                  <span
                    className={`partner-status status-${application.status}`}
                  >
                    {application.status}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p className="partner-no-applications">
              You have not submitted a property application yet.
            </p>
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
