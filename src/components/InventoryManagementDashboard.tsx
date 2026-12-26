"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { stayInventory } from "../data/stays";
import type { StayCalendarFeed } from "../lib/calendarStore";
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

export default function InventoryManagementDashboard() {
  const [staffKey, setStaffKey] = useState("");
  const [staySlug, setStaySlug] = useState(stayInventory[0]?.slug ?? "");
  const [fromDate, setFromDate] = useState("");
  const [throughDate, setThroughDate] = useState("");
  const [roomCount, setRoomCount] = useState(2);
  const [nightlyRate, setNightlyRate] = useState(
    stayInventory[0]?.price ?? 100,
  );
  const [days, setDays] = useState<ManagedStayInventoryDay[]>([]);
  const [calendarFeeds, setCalendarFeeds] = useState<StayCalendarFeed[]>([]);
  const [exportUrl, setExportUrl] = useState("");
  const [feedName, setFeedName] = useState("");
  const [feedUrl, setFeedUrl] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [calendarMessage, setCalendarMessage] = useState("");
  const [activeFeedId, setActiveFeedId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const start = new Date();
    start.setDate(start.getDate() + 30);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    setFromDate(dateString(start));
    setThroughDate(dateString(end));
  }, []);

  async function loadCalendarSettings() {
    const query = new URLSearchParams({ staySlug });
    const headers = { "x-support-key": staffKey };
    const [feedsResponse, exportResponse] = await Promise.all([
      fetch(`/api/inventory/calendar-feeds?${query}`, {
        headers,
        cache: "no-store",
      }),
      fetch(`/api/inventory/calendar-export?${query}`, {
        headers,
        cache: "no-store",
      }),
    ]);
    const [feedsResult, exportResult] = (await Promise.all([
      feedsResponse.json(),
      exportResponse.json(),
    ])) as [
      { feeds?: StayCalendarFeed[]; error?: string },
      { url?: string; error?: string },
    ];
    if (!feedsResponse.ok || !Array.isArray(feedsResult.feeds)) {
      throw new Error(feedsResult.error ?? "Calendar feeds could not be loaded.");
    }
    if (!exportResponse.ok || !exportResult.url) {
      throw new Error(
        exportResult.error ?? "The export calendar could not be loaded.",
      );
    }
    setCalendarFeeds(feedsResult.feeds);
    setExportUrl(exportResult.url);
  }

  async function loadInventory() {
    setError("");
    setMessage("");
    setIsLoading(true);
    const query = new URLSearchParams({ staySlug, fromDate, throughDate });
    try {
      const response = await fetch(`/api/inventory/manage?${query}`, {
        headers: { "x-support-key": staffKey },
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
      await loadCalendarSettings();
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

  async function addCalendarFeed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCalendarError("");
    setCalendarMessage("");
    setActiveFeedId("new");
    try {
      const response = await fetch("/api/inventory/calendar-feeds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-support-key": staffKey,
        },
        body: JSON.stringify({ staySlug, name: feedName, url: feedUrl }),
      });
      const result = (await response.json()) as {
        feed?: StayCalendarFeed;
        error?: string;
      };
      if (!response.ok || !result.feed) {
        throw new Error(result.error ?? "The calendar feed could not be added.");
      }
      setFeedName("");
      setFeedUrl("");
      await loadCalendarSettings();
      setCalendarMessage(
        "Calendar connected. Sync it now to import its busy dates.",
      );
    } catch (addError) {
      setCalendarError(
        addError instanceof Error
          ? addError.message
          : "The calendar feed could not be added.",
      );
    } finally {
      setActiveFeedId("");
    }
  }

  async function syncCalendarFeed(feed: StayCalendarFeed) {
    setCalendarError("");
    setCalendarMessage("");
    setActiveFeedId(feed.id);
    try {
      const response = await fetch(
        `/api/inventory/calendar-feeds/${feed.id}/sync`,
        {
          method: "POST",
          headers: { "x-support-key": staffKey },
        },
      );
      const result = (await response.json()) as {
        importedEvents?: number;
        error?: string;
      };
      if (!response.ok || result.importedEvents === undefined) {
        throw new Error(
          result.error ?? "The calendar could not be synchronized.",
        );
      }
      await Promise.all([loadCalendarSettings(), loadInventory()]);
      setCalendarMessage(
        `Calendar synchronized. ${result.importedEvents} reservation event${result.importedEvents === 1 ? "" : "s"} imported.`,
      );
    } catch (syncError) {
      setCalendarError(
        syncError instanceof Error
          ? syncError.message
          : "The calendar could not be synchronized.",
      );
      try {
        await loadCalendarSettings();
      } catch {
        setCalendarError(
          syncError instanceof Error
            ? syncError.message
            : "The calendar could not be synchronized.",
        );
      }
    } finally {
      setActiveFeedId("");
    }
  }

  async function removeCalendarFeed(feed: StayCalendarFeed) {
    if (
      !window.confirm(
        `Remove "${feed.name}" and stop blocking dates from this feed?`,
      )
    ) {
      return;
    }
    setCalendarError("");
    setCalendarMessage("");
    setActiveFeedId(feed.id);
    try {
      const response = await fetch("/api/inventory/calendar-feeds", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-support-key": staffKey,
        },
        body: JSON.stringify({ feedId: feed.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "The calendar feed could not be removed.");
      }
      await Promise.all([loadCalendarSettings(), loadInventory()]);
      setCalendarMessage(
        "Calendar feed removed; its imported busy dates were cleared.",
      );
    } catch (removeError) {
      setCalendarError(
        removeError instanceof Error
          ? removeError.message
          : "The calendar feed could not be removed.",
      );
    } finally {
      setActiveFeedId("");
    }
  }

  async function rotateExportUrl() {
    if (
      !window.confirm(
        "Rotate the export link? This immediately revokes the existing calendar subscription.",
      )
    ) {
      return;
    }
    setCalendarError("");
    setCalendarMessage("");
    try {
      const response = await fetch("/api/inventory/calendar-export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-support-key": staffKey,
        },
        body: JSON.stringify({ staySlug }),
      });
      const result = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !result.url) {
        throw new Error(result.error ?? "The export link could not be rotated.");
      }
      setExportUrl(result.url);
      setCalendarMessage("The old export link was revoked and replaced.");
    } catch (rotateError) {
      setCalendarError(
        rotateError instanceof Error
          ? rotateError.message
          : "The export link could not be rotated.",
      );
    }
  }

  async function saveInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/inventory/manage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-support-key": staffKey,
        },
        body: JSON.stringify({
          staySlug,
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
        setError(result.error ?? "Inventory could not be saved.");
        return;
      }
      await loadInventory();
      setMessage(
        `Updated room capacity and nightly rate for ${result.updatedDays} dates.`,
      );
    } catch {
      setError("The inventory service is unavailable.");
    } finally {
      setIsSaving(false);
    }
  }

  const stay = stayInventory.find((item) => item.slug === staySlug);

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Inventory management navigation">
          <Link href="/support">Support queue</Link>
          <Link href="/partners/review">Partner applications</Link>
        </nav>
        <span className="secure-label">Staff access</span>
      </header>

      <main className="inventory-management-page">
        <section className="partner-intro">
          <p className="eyebrow">Stay supply</p>
          <h1>Room rates and availability</h1>
          <p>
            Manage the public stay catalog by date. Rates are in USD, and room
            counts represent total inventory before bookings and active holds.
          </p>
        </section>

        <form
          className="support-key-panel inventory-key-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void loadInventory();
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
          <button type="submit" disabled={isLoading || !fromDate || !throughDate}>
            {isLoading ? "Loading..." : "Load selected dates"}
          </button>
        </form>

        {error && (
          <p className="support-error" role="alert">
            {error}
          </p>
        )}
        {message && <p className="inventory-message" role="status">{message}</p>}

        <section className="inventory-management-panel">
          <form className="inventory-management-form" onSubmit={saveInventory}>
            <label>
              <span>Public property</span>
              <select
                value={staySlug}
                onChange={(event) => {
                  const nextStay = stayInventory.find(
                    (item) => item.slug === event.target.value,
                  );
                  if (nextStay) {
                    setStaySlug(nextStay.slug);
                    setNightlyRate(nextStay.price);
                    setDays([]);
                    setCalendarFeeds([]);
                    setExportUrl("");
                  }
                }}
                required
              >
                {stayInventory.map((item) => (
                  <option value={item.slug} key={item.slug}>
                    {item.name} — {item.location}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>From (inclusive)</span>
              <input
                type="date"
                value={fromDate}
                min={dateString(new Date())}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setDays([]);
                }}
                required
              />
            </label>
            <label>
              <span>Through (inclusive)</span>
              <input
                type="date"
                value={throughDate}
                min={fromDate || dateString(new Date())}
                onChange={(event) => {
                  setThroughDate(event.target.value);
                  setDays([]);
                }}
                required
              />
            </label>
            <label>
              <span>Total rooms available per night</span>
              <input
                type="number"
                min={0}
                max={1000}
                step={1}
                value={roomCount}
                onChange={(event) => setRoomCount(Number(event.target.value))}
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
                onChange={(event) => setNightlyRate(Number(event.target.value))}
                required
              />
            </label>
            {stay && (
              <p className="inventory-default-rate">
                Dates without a custom rate use the catalog rate of $
                {stay.price.toFixed(2)} per night.
              </p>
            )}
            <p className="inventory-safety-note">
              Updates apply to every date in the selected range. The system
              blocks changes that would reduce total rooms below active holds,
              confirmed bookings, or synchronized calendar reservations.
              Changes do not edit past bookings.
            </p>
            <div className="inventory-form-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={isLoading || !fromDate || !throughDate}
                onClick={() => void loadInventory()}
              >
                {isLoading ? "Loading..." : "Preview current inventory"}
              </button>
              <button type="submit" disabled={isSaving || !staffKey}>
                {isSaving ? "Saving..." : "Apply room and rate changes"}
              </button>
            </div>
          </form>
        </section>

        <section className="inventory-table-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Daily breakdown</p>
              <h2>Selected inventory</h2>
            </div>
            <span>{days.length} dates</span>
          </div>
          {days.length > 0 ? (
            <div className="inventory-table-scroll">
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th scope="col">Night</th>
                    <th scope="col">Total rooms</th>
                    <th scope="col">Held</th>
                    <th scope="col">Booked</th>
                    <th scope="col">External calendar</th>
                    <th scope="col">Available now</th>
                    <th scope="col">Rate / night</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.inventoryDate}>
                      <th scope="row">{formatDate(day.inventoryDate)}</th>
                      <td>{day.roomCount}</td>
                      <td>{day.heldRooms}</td>
                      <td>{day.bookedRooms}</td>
                      <td>{day.calendarBlockedRooms}</td>
                      <td>
                        {Math.max(
                          0,
                          day.roomCount -
                            day.heldRooms -
                            day.bookedRooms -
                            day.calendarBlockedRooms,
                        )}
                      </td>
                      <td>
                        ${day.nightlyRate.toFixed(2)}
                        {!day.hasCustomRate && (
                          <span className="inventory-default-label">
                            {" "}
                            default
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="inventory-empty">
              Load a date range to review its current room and rate settings.
            </p>
          )}
        </section>

        <section className="inventory-table-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">iCalendar connections</p>
              <h2>Sync external calendars</h2>
            </div>
          </div>
          <p className="inventory-calendar-description">
            Import public HTTPS iCalendar feeds from compatible booking
            platforms. Each imported reservation blocks one room for its dates.
            Recurring events are not supported. Sync each feed here when its
            calendar changes.
          </p>
          {calendarError && (
            <p className="support-error" role="alert">
              {calendarError}
            </p>
          )}
          {calendarMessage && (
            <p className="inventory-message" role="status">
              {calendarMessage}
            </p>
          )}
          <form
            className="inventory-calendar-form"
            onSubmit={(event) => void addCalendarFeed(event)}
          >
            <label>
              <span>Calendar name</span>
              <input
                value={feedName}
                onChange={(event) => setFeedName(event.target.value)}
                maxLength={100}
                placeholder="Example: External booking calendar"
                required
              />
            </label>
            <label>
              <span>Public HTTPS iCalendar URL</span>
              <input
                type="url"
                value={feedUrl}
                onChange={(event) => setFeedUrl(event.target.value)}
                maxLength={2048}
                placeholder="https://example.com/calendar.ics"
                required
              />
            </label>
            <button type="submit" disabled={!staffKey || activeFeedId !== ""}>
              {activeFeedId === "new" ? "Connecting..." : "Connect calendar"}
            </button>
          </form>
          {calendarFeeds.length > 0 ? (
            <div className="inventory-calendar-list">
              {calendarFeeds.map((feed) => (
                <article className="inventory-calendar-feed" key={feed.id}>
                  <div>
                    <h3>{feed.name}</h3>
                    <p>
                      {feed.lastSyncStatus === "never"
                        ? "Not synchronized yet"
                        : feed.lastSyncStatus === "success"
                          ? `Last synchronized ${feed.lastSyncedAt ? new Date(feed.lastSyncedAt).toLocaleString() : "successfully"}`
                          : `Last sync failed${feed.lastSyncError ? `: ${feed.lastSyncError}` : ""}`}
                    </p>
                  </div>
                  <div className="inventory-feed-actions">
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={activeFeedId !== ""}
                      onClick={() => void syncCalendarFeed(feed)}
                    >
                      {activeFeedId === feed.id ? "Syncing..." : "Sync now"}
                    </button>
                    <button
                      className="inventory-danger-button"
                      type="button"
                      disabled={activeFeedId !== ""}
                      onClick={() => void removeCalendarFeed(feed)}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="inventory-empty">No external calendars connected.</p>
          )}
          <div className="inventory-export-panel">
            <label>
              <span>Roamora confirmed bookings feed</span>
              <input
                type="url"
                value={exportUrl}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
                aria-describedby="inventory-export-help"
              />
            </label>
            <p id="inventory-export-help">
              Share this private link with another calendar to block dates for
              confirmed Roamora bookings. It contains no guest information.
            </p>
            <button
              className="inventory-danger-button"
              type="button"
              disabled={!exportUrl || activeFeedId !== ""}
              onClick={() => void rotateExportUrl()}
            >
              Rotate export link
            </button>
          </div>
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
