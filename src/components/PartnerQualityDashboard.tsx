"use client";

import { useState } from "react";

type PropertyQuality = {
  id: string;
  property_name: string;
  location: string;
  stay_slug: string | null;
  review_count: number;
  average_rating: number | string | null;
  report_count: number;
  booking_count: number;
  cancelled_count: number;
  cancellation_rate: number | string | null;
};

function signals(property: PropertyQuality) {
  const result: string[] = [];
  if (property.review_count >= 3 && Number(property.average_rating) < 3.5) result.push("Low average rating");
  if (property.booking_count >= 5 && Number(property.cancellation_rate) >= 20) result.push("High cancellation rate");
  if (property.report_count > 0) result.push("Reported reviews");
  return result;
}

export default function PartnerQualityDashboard() {
  const [staffKey, setStaffKey] = useState("");
  const [properties, setProperties] = useState<PropertyQuality[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  async function load() {
    setError("");
    setLoaded(false);
    const response = await fetch("/api/partners/quality", { headers: { "x-support-key": staffKey }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) return setError(data.error ?? "Quality data could not be loaded.");
    setProperties(data.properties);
    setLoaded(true);
  }

  return <main className="account-main"><section className="host-panel">
    <p className="eyebrow">Staff operations</p><h1>Partner quality monitoring</h1>
    <p>Quality signals summarize approved reviews, review reports, and booking cancellations for staff follow-up.</p>
    <label>Support staff key<input type="password" value={staffKey} onChange={(event) => setStaffKey(event.target.value)} autoComplete="off" /></label>
    <button type="button" onClick={() => void load()} disabled={!staffKey}>Load quality snapshot</button>
    {error && <p role="alert">{error}</p>}
    {loaded && (properties.length === 0 ? <p>No approved partner properties found.</p> : <div className="table-wrap"><table><thead><tr><th>Property</th><th>Rating</th><th>Reports</th><th>Bookings</th><th>Cancellations</th><th>Signals</th></tr></thead><tbody>
      {properties.map((property) => { const flags = signals(property); return <tr key={property.id}>
        <td><strong>{property.property_name}</strong><br />{property.location}</td>
        <td>{property.review_count ? `${Number(property.average_rating).toFixed(2)} / 5 (${property.review_count})` : "No reviews"}</td>
        <td>{property.report_count}</td>
        <td>{property.booking_count}</td>
        <td>{property.booking_count ? `${property.cancelled_count} (${Number(property.cancellation_rate).toFixed(1)}%)` : "No bookings"}</td>
        <td>{flags.length ? flags.join(" · ") : "No threshold signals"}</td>
      </tr>; })}
    </tbody></table></div>)}
    <p className="host-empty-copy">Signals are prompts for staff review, not automatic findings or enforcement actions. Properties without a mapped catalog stay have no booking or review metrics.</p>
  </section></main>;
}
