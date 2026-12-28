"use client";

import { useState } from "react";

type Property = { id: string; property_name: string; commission_rate_bps: number | null; commission_basis: "booking_total" | "room_subtotal" | null };

export default function PartnerFinanceStaffDashboard() {
  const [staffKey, setStaffKey] = useState("");
  const [properties, setProperties] = useState<Property[]>([]);
  const [selected, setSelected] = useState("");
  const [rate, setRate] = useState("");
  const [basis, setBasis] = useState<"booking_total" | "room_subtotal">("booking_total");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [reference, setReference] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setMessage("");
    const response = await fetch("/api/partners/finance", { headers: { "x-support-key": staffKey }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error ?? "Could not load properties.");
    setProperties(data.properties);
    setSelected(data.properties[0]?.id ?? "");
    setMessage(`${data.properties.length} approved properties loaded.`);
  }

  async function submit(payload: Record<string, unknown>) {
    setMessage("");
    const response = await fetch("/api/partners/finance", { method: "POST", headers: { "content-type": "application/json", "x-support-key": staffKey }, body: JSON.stringify({ applicationId: selected, ...payload }) });
    const data = await response.json();
    setMessage(response.ok ? "Finance record saved." : data.error ?? "Could not save finance record.");
    if (response.ok) await load();
  }

  const chosen = properties.find((property) => property.id === selected);
  return <main className="account-main"><section className="host-panel"><p className="eyebrow">Staff operations</p><h1>Partner commissions and payouts</h1>
    <label>Support staff key<input type="password" value={staffKey} onChange={(event) => setStaffKey(event.target.value)} autoComplete="off" /></label>
    <button type="button" onClick={() => void load()} disabled={!staffKey}>Load approved properties</button>
    {properties.length > 0 && <>
      <label>Property<select value={selected} onChange={(event) => setSelected(event.target.value)}>{properties.map((property) => <option key={property.id} value={property.id}>{property.property_name}</option>)}</select></label>
      <section><h2>Commission terms</h2><p>Current: {chosen?.commission_rate_bps == null ? "Not configured" : `${(chosen.commission_rate_bps / 100).toFixed(2)}% of ${chosen.commission_basis === "room_subtotal" ? "room subtotal after discounts" : "booking total"}`}</p>
        <label>Rate (%)<input type="number" min="0" max="100" step="0.01" value={rate} onChange={(event) => setRate(event.target.value)} /></label>
        <label>Basis<select value={basis} onChange={(event) => setBasis(event.target.value as typeof basis)}><option value="booking_total">Booking total</option><option value="room_subtotal">Room subtotal after discounts</option></select></label>
        <button type="button" onClick={() => void submit({ action: "commission", rateBps: Math.round(Number(rate) * 100), basis })}>Save agreed terms</button>
      </section>
      <section><h2>Record completed payout</h2><p>This records an external transfer; it does not send one.</p>
        <label>Amount<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label>Currency<select value={currency} onChange={(event) => setCurrency(event.target.value)}><option>USD</option><option>EUR</option><option>GBP</option></select></label>
        <label>Transfer reference<input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} /></label>
        <button type="button" onClick={() => void submit({ action: "payout", amount: Number(amount), currency, reference })}>Record payout</button>
      </section>
    </>}
    {message && <p role="status">{message}</p>}
  </section></main>;
}
