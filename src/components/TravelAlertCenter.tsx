"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getStayBySlug } from "../data/stays";
import type { TravelAlert } from "../types/alerts";

function formatAlertDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export default function TravelAlertCenter() {
  const [alerts, setAlerts] = useState<TravelAlert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [removingId, setRemovingId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account/alerts", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const result = (await response.json()) as {
          alerts?: TravelAlert[];
          error?: string;
        };
        if (!response.ok || !result.alerts) {
          throw new Error(result.error ?? "Travel alerts could not be loaded.");
        }
        setAlerts(result.alerts);
      })
      .catch((loadError) => {
        if (!(loadError instanceof Error && loadError.name === "AbortError")) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Travel alerts could not be loaded.",
          );
        }
      })
      .finally(() => setIsLoading(false));
    return () => controller.abort();
  }, []);

  async function removeAlert(alertId: string) {
    setRemovingId(alertId);
    setError("");
    try {
      const response = await fetch("/api/account/alerts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Travel alert could not be removed.");
      }
      setAlerts((current) => current.filter((alert) => alert.id !== alertId));
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Travel alert could not be removed.",
      );
    } finally {
      setRemovingId("");
    }
  }

  return (
    <section className="account-section" id="travel-alerts">
      <div className="account-section-heading">
        <div>
          <p className="eyebrow">Stay in the know</p>
          <h2>Price and availability alerts</h2>
        </div>
        <span>{alerts.length} alert{alerts.length === 1 ? "" : "s"}</span>
      </div>
      {error && <p className="travel-alert-error" role="alert">{error}</p>}
      {isLoading ? (
        <p className="travel-alert-status">Loading your alerts…</p>
      ) : alerts.length > 0 ? (
        <div className="travel-alert-grid">
          {alerts.map((alert) => {
            const stay = getStayBySlug(alert.staySlug);
            return (
              <article className="travel-alert-card" key={alert.id}>
                <p className="eyebrow">
                  {stay?.location ?? "Saved property"}
                  {!alert.enabled && " · Ended"}
                </p>
                <h3>{stay?.name ?? alert.staySlug}</h3>
                <span>
                  {formatAlertDate(alert.checkIn)} —{" "}
                  {formatAlertDate(alert.checkOut)}
                </span>
                <span>
                  {alert.rooms} room{alert.rooms === 1 ? "" : "s"}
                </span>
                <p className="travel-alert-details">
                  {alert.watchPrice &&
                    `Average nightly rate started at $${alert.baselinePrice}/night; last observed $${alert.lastSeenPrice}/night`}
                  {alert.watchPrice && alert.watchAvailability && " · "}
                  {alert.watchAvailability && "Notify when dates become available"}
                  {!alert.enabled && " · This alert is no longer being checked"}
                </p>
                {stay && <Link href={`/stays/${stay.slug}`}>View stay</Link>}
                <button
                  type="button"
                  disabled={removingId === alert.id}
                  onClick={() => removeAlert(alert.id)}
                >
                  {removingId === alert.id ? "Removing..." : "Remove alert"}
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="account-empty">
          <h3>No travel alerts yet</h3>
          <p>
            Set a price or availability alert from any stay page to monitor
            your dates.
          </p>
        </div>
      )}
    </section>
  );
}
