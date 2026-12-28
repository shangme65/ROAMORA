"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function CorporateTravelRequest() {
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setMessage("");
    setIsSubmitting(true);
    const form = new FormData(formElement);
    const company = String(form.get("company") ?? "").trim();
    const travelers = String(form.get("travelers") ?? "");
    const origin = String(form.get("origin") ?? "").trim();
    const destination = String(form.get("destination") ?? "").trim();
    const depart = String(form.get("depart") ?? "");
    const returnDate = String(form.get("returnDate") ?? "");
    const notes = String(form.get("notes") ?? "").trim();
    const body = [
      `Company: ${company}`,
      `Travelers: ${travelers}`,
      `Route: ${origin} to ${destination}`,
      `Travel dates: ${depart}${returnDate ? ` to ${returnDate}` : " (one way or dates flexible)"}`,
      `Notes: ${notes || "None"}`,
    ].join("\n");
    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category: "other", subject: `[Corporate travel] ${company}`, message: body }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Your request could not be submitted.");
      setMessage("Your corporate travel request is in the support queue. Track replies from My account.");
      formElement.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign in and try submitting your request again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return <main className="corporate-page">
    <section className="corporate-intro">
      <p className="eyebrow">Roamora for work</p>
      <h1>Plan business travel with our team</h1>
      <p>Send us your company’s route, dates, and traveler count. A support request will be created so the team can follow up with you.</p>
    </section>
    <div className="corporate-layout">
      <form className="corporate-request-form" onSubmit={submit}>
        <h2>Request corporate travel help</h2>
        <label>Company name<input name="company" minLength={2} maxLength={95} required /></label>
        <div className="corporate-form-grid">
          <label>Travelers<input name="travelers" type="number" min={1} max={100} step={1} defaultValue={1} required /></label>
          <label>Origin<input name="origin" minLength={2} maxLength={100} required /></label>
          <label>Destination<input name="destination" minLength={2} maxLength={100} required /></label>
          <label>Departure<input name="depart" type="date" required /></label>
          <label>Return (optional)<input name="returnDate" type="date" /></label>
        </div>
        <label>Notes or travel requirements<textarea name="notes" maxLength={2500} rows={5} placeholder="For example: preferred departure window or accessibility needs." /></label>
        <button type="submit" disabled={isSubmitting}>{isSubmitting ? "Sending request…" : "Send request"}</button>
        {message && <p role="status">{message}</p>}
      </form>
      <aside className="corporate-note">
        <h2>What happens next</h2>
        <p>The request is attached to your signed-in Roamora account. Staff replies appear in your support inbox.</p>
        <p>This is a planning inquiry. It does not reserve travel, issue a quote, apply company policy, or create an invoice.</p>
        <Link href="/account">Open My account</Link>
      </aside>
    </div>
  </main>;
}
