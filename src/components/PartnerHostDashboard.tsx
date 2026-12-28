"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  PartnerHostDashboard as PartnerHostDashboardData,
} from "../types/partners";
import type { ManagedStayInventoryDay } from "../lib/inventoryStore";

function dateString(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export default function PartnerHostDashboard({
  dashboard,
}: {
  dashboard: PartnerHostDashboardData;
}) {
  const [propertyId, setPropertyId] = useState(
    dashboard.properties[0]?.id ?? "",
  );
  const [fromDate, setFromDate] = useState("");
  const [throughDate, setThroughDate] = useState("");
  const [roomCount, setRoomCount] = useState(2);
  const [nightlyRate, setNightlyRate] = useState(100);
  const [days, setDays] = useState<ManagedStayInventoryDay[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const start = new Date();
    start.setDate(start.getDate() + 1);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    setFromDate(dateString(start));
    setThroughDate(dateString(end));
  }, []);

  const selectedProperty = dashboard.properties.find(
    (property) => property.id === propertyId,
  );
  const propertyBookings = dashboard.bookings.filter(
    (booking) => booking.staySlug === selectedProperty?.staySlug,
  );

  async function loadInventory() {
    if (!selectedProperty?.staySlug) {
      setDays([]);
      return;
    }
    setError("");
    setMessage("");
    setIsLoading(true);
    try {
      const query = new URLSearchParams({
        propertyId,
        fromDate,
        throughDate,
      });
      const response = await fetch(`/api/partners/dashboard?${query}`, {
        cache: "no-store",
      });
      const result = (await response.json()) as {
        days?: ManagedStayInventoryDay[];
        error?: string;
      };
      if (!response.ok || !result.days) {
        throw new Error(result.error ?? "Inventory could not be loaded.");
      }
      setDays(result.days);
    } catch (loadError) {
      setDays([]);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Inventory could not be loaded.",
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
        <nav aria-label="Partner navigation">
          <Link href="/partners">Partner applications</Link>
          <span>Host dashboard</span>
        </nav>
        <Link className="account-button" href="/account">My account</Link>
      </header>

      <main className="host-dashboard-page">
        <section className="host-dashboard-heading">
          <p className="eyebrow">Property operations</p>
          <h1>Host dashboard</h1>
          <p>Review approved properties, bookings, and nightly inventory.</p>
          <p role="status">Host identity: {dashboard.identityVerification?.status ?? "not submitted"}. Property country is recorded per application; identity country: {dashboard.identityVerification?.countryCode ?? "not provided"}. Staff verification is required before inventory changes are enabled.</p>
          {dashboard.identityVerification?.status !== "verified" && <p><Link href="/account">Submit or review identity verification on your account page.</Link></p>}
        </section>

        {dashboard.properties.length === 0 ? (
          <section className="host-empty-panel">
            <h2>No approved properties yet</h2>
            <p>
              Submit a property application and wait for staff approval before
              inventory and booking operations become available.
            </p>
            <Link href="/partners">Submit an application</Link>
          </section>
        ) : (
          <>
            <section className="host-property-grid">
              {dashboard.properties.map((property) => (
                <article
                  className={`host-property-card${property.id === propertyId ? " is-selected" : ""}`}
                  key={property.id}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPropertyId(property.id);
                      setDays([]);
                      setError("");
                      setMessage("");
                    }}
                  >
                    <span className="partner-status status-approved">
                      approved
                    </span>
                    <strong>{property.propertyName}</strong>
                    <span>{property.location}</span>
                    <span>
                      {property.roomCount} rooms or units
                      {property.staySlug ? " · catalog mapped" : " · mapping pending"}
                    </span>
                  </button>
                </article>
              ))}
            </section>

            {selectedProperty && (
              <section className="host-management-grid">
                <article className="host-panel">
                  <div className="account-section-heading">
                    <p className="eyebrow">Commission and payouts</p>
                    <h2>Settlement statement</h2>
                  </div>
                  {!selectedProperty?.commissionRateBps || !selectedProperty.commissionBasis ? (
                    <p className="host-empty-copy">Commission terms have not been configured for this property. Contact Roamora support for the agreed rate and calculation basis.</p>
                  ) : dashboard.finance.filter((item) => item.propertyId === propertyId).length === 0 ? (
                    <p className="host-empty-copy">No paid bookings have accrued commission yet.</p>
                  ) : (
                    <div className="host-booking-list">
                      <p>Rate: {(selectedProperty.commissionRateBps / 100).toFixed(2)}% of {selectedProperty.commissionBasis === "room_subtotal" ? "room subtotal after discounts" : "booking total"}. Cancelled bookings are excluded; recorded refunds reduce eligible booking value.</p>
                      {dashboard.finance.filter((item) => item.propertyId === propertyId).map((item) => (
                        <div className="host-booking-card" key={`${item.propertyId}-${item.currency}`}>
                          <strong>{item.currency}</strong>
                          <span>Earned {item.earned.toFixed(2)} · Paid {item.paid.toFixed(2)} · Balance {item.balance.toFixed(2)}</span>
                        </div>
                      ))}
                      <p className="host-empty-copy">Payouts are reconciled by Roamora staff after transfer. This statement does not initiate payments.</p>
                    </div>
                  )}
                </article>

                <article className="host-panel">
                  <div className="account-section-heading">
                    <div>
                      <p className="eyebrow">Inventory</p>
                      <h2>Rates and availability</h2>
                    </div>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => void loadInventory()}
                      disabled={!selectedProperty.staySlug || isLoading}
                    >
                      {isLoading ? "Loading..." : "Load inventory"}
                    </button>
                  </div>
                  {!selectedProperty.staySlug ? (
                    <p className="host-empty-copy">
                      This application is approved but waiting for staff to
                      map it to a catalog stay.
                    </p>
                  ) : (
                    <form
                      className="host-inventory-form"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        setError("");
                        setMessage("");
                        setIsSaving(true);
                        try {
                          const response = await fetch("/api/partners/dashboard", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              propertyId,
                              fromDate,
                              throughDate,
                              roomCount,
                              nightlyRate,
                            }),
                          });
                          const result = (await response.json()) as {
                            updatedDays?: number;
                            error?: string;
                          };
                          if (!response.ok || result.updatedDays === undefined) {
                            throw new Error(
                              result.error ?? "Inventory could not be updated.",
                            );
                          }
                          setMessage(
                            `Updated ${result.updatedDays} inventory day${result.updatedDays === 1 ? "" : "s"}.`,
                          );
                          await loadInventory();
                        } catch (saveError) {
                          setError(
                            saveError instanceof Error
                              ? saveError.message
                              : "Inventory could not be updated.",
                          );
                        } finally {
                          setIsSaving(false);
                        }
                      }}
                    >
                      <label>
                        <span>From</span>
                        <input
                          type="date"
                          value={fromDate}
                          onChange={(event) => setFromDate(event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        <span>Through</span>
                        <input
                          type="date"
                          value={throughDate}
                          onChange={(event) =>
                            setThroughDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        <span>Available rooms</span>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={roomCount}
                          onChange={(event) =>
                            setRoomCount(Number(event.target.value))
                          }
                          required
                        />
                      </label>
                      <label>
                        <span>Nightly rate (USD)</span>
                        <input
                          type="number"
                          min={0.01}
                          max={100000}
                          step={0.01}
                          value={nightlyRate}
                          onChange={(event) =>
                            setNightlyRate(Number(event.target.value))
                          }
                          required
                        />
                      </label>
                      <button type="submit" disabled={isSaving}>
                        {isSaving ? "Saving..." : "Apply range"}
                      </button>
                    </form>
                  )}
                  {error && <p className="host-error" role="alert">{error}</p>}
                  {message && <p className="host-message" role="status">{message}</p>}

                  {days.length > 0 && (
                    <div className="host-inventory-table-scroll">
                      <table className="host-inventory-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Rooms</th>
                            <th>Nightly</th>
                            <th>Held</th>
                            <th>Booked</th>
                          </tr>
                        </thead>
                        <tbody>
                          {days.map((day) => (
                            <tr key={day.inventoryDate}>
                              <td>{formatDate(day.inventoryDate)}</td>
                              <td>{day.roomCount}</td>
                              <td>${day.nightlyRate.toFixed(2)}</td>
                              <td>{day.heldRooms}</td>
                              <td>{day.bookedRooms}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>

                <article className="host-panel">
                  <div className="account-section-heading">
                    <p className="eyebrow">Reservations</p>
                    <h2>Recent bookings</h2>
                  </div>
                  {propertyBookings.length === 0 ? (
                    <p className="host-empty-copy">
                      No bookings are associated with this property yet.
                    </p>
                  ) : (
                    <div className="host-booking-list">
                      {propertyBookings.map((booking) => (
                        <div className="host-booking-card" key={booking.id}>
                          <div>
                            <strong>{booking.guestName}</strong>
                            <span>
                              {formatDate(booking.checkIn)} -{" "}
                              {formatDate(booking.checkOut)}
                            </span>
                          </div>
                          <div>
                            <span>
                              {booking.rooms} room(s) · {booking.guests} guest(s)
                            </span>
                            <span>
                              {booking.currency} {booking.total.toFixed(2)} ·{" "}
                              {booking.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              </section>
            )}
          </>
        )}
      </main>

      <footer>
        <Link className="brand footer-brand" href="/">R</Link>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
