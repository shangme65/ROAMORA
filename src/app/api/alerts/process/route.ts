import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import { dispatchNotification } from "../../../../lib/notificationDispatcher";
import {
  getAvailability,
  getStayNightlyRates,
} from "../../../../lib/inventoryStore";
import { getAverageNightlyRate } from "../../../../lib/stayPricing";
import { getNotificationPreferences } from "../../../../lib/notificationStore";
import {
  claimDueTravelAlerts,
  completeTravelAlertCheck,
  releaseTravelAlertClaim,
  type AlertNotificationInput,
} from "../../../../lib/travelAlertStore";

export const runtime = "nodejs";

function isAuthorized(request: Request) {
  const secret = process.env.ALERTS_CRON_SECRET?.trim();
  if (!secret) return undefined;

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  return (
    expectedBytes.length === suppliedBytes.length &&
    timingSafeEqual(expectedBytes, suppliedBytes)
  );
}

function formatAlertDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

async function processDueAlerts(request: Request) {
  const authorized = isAuthorized(request);
  if (authorized === undefined) {
    return NextResponse.json(
      { error: "ALERTS_CRON_SECRET is not configured." },
      { status: 503 },
    );
  }
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const alerts = await claimDueTravelAlerts(25);
  let processed = 0;
  let notificationsQueued = 0;
  let failedAlerts = 0;
  let failedDeliveries = 0;
  let unconfiguredDeliveries = 0;

  for (const alert of alerts) {
    try {
      const stay = getStayBySlug(alert.staySlug);
      const today = new Date().toISOString().slice(0, 10);
      const expired = !stay || alert.checkOut <= today;
      let currentPrice = alert.lastSeenPrice;
      if (!expired && stay && alert.watchPrice) {
        const nightlyRates = await getStayNightlyRates(
          stay.slug,
          alert.checkIn,
          alert.checkOut,
          stay.price,
        );
        currentPrice = getAverageNightlyRate(nightlyRates);
      }
      const availability = expired
        ? false
        : alert.watchAvailability
          ? (
              await getAvailability(
                alert.staySlug,
                alert.checkIn,
                alert.checkOut,
                alert.rooms,
              )
            ).available
          : alert.lastAvailable;
      const priceDropped =
        !expired && alert.watchPrice && currentPrice < alert.lastSeenPrice;
      const availabilityRestored =
        !expired &&
        alert.watchAvailability &&
        !alert.lastAvailable &&
        availability;
      const notifications: AlertNotificationInput[] = [];

      if (priceDropped || availabilityRestored) {
        const stayName = stay?.name ?? "Your saved stay";
        const dates = `${formatAlertDate(alert.checkIn)} – ${formatAlertDate(alert.checkOut)}`;
        const preferences = await getNotificationPreferences(alert.accountId);
        const channels: Array<{
          channel: "email" | "sms" | "push" | "in_app";
          recipient: string;
        }> = [{ channel: "in_app", recipient: alert.accountId }];
        if (preferences.emailEnabled) {
          channels.push({ channel: "email", recipient: alert.accountEmail });
        }
        if (preferences.smsEnabled && preferences.phone) {
          channels.push({ channel: "sms", recipient: preferences.phone });
        }
        if (preferences.pushEnabled) {
          channels.push({ channel: "push", recipient: alert.accountId });
        }

        const events = [
          ...(priceDropped
            ? [
                {
                  eventType: "travel.alert.price_drop",
                  subject: `Price dropped: ${stayName}`,
                  body: `The average nightly price for ${stayName} dropped from $${alert.lastSeenPrice} to $${currentPrice}. Your dates: ${dates}.`,
                },
              ]
            : []),
          ...(availabilityRestored
            ? [
                {
                  eventType: "travel.alert.availability",
                  subject: `Dates available: ${stayName}`,
                  body: `${stayName} is available again for ${dates} (${alert.rooms} room${alert.rooms === 1 ? "" : "s"}).`,
                },
              ]
            : []),
        ];
        for (const event of events) {
          for (const channel of channels) {
            notifications.push({ ...channel, ...event });
          }
        }
      }

      const queued = await completeTravelAlertCheck({
        alertId: alert.id,
        lockToken: alert.lockToken,
        currentPrice,
        currentlyAvailable: availability,
        enabled: !expired,
        priceDropped,
        availabilityRestored,
        notifications,
      });
      const results = await Promise.all(
        queued.map((notification) => dispatchNotification(notification)),
      );
      notificationsQueued += queued.length;
      failedDeliveries += results.filter(
        (result) => result.status === "failed",
      ).length;
      unconfiguredDeliveries += results.filter(
        (result) => result.status === "provider-unconfigured",
      ).length;
      if (results.some((result) => result.status === "failed")) {
        console.error("Travel alert notification delivery failed", alert.id);
      }
      processed += 1;
    } catch (error) {
      failedAlerts += 1;
      console.error("Unable to process travel alert", alert.id, error);
      try {
        await releaseTravelAlertClaim(alert.id, alert.lockToken);
      } catch (releaseError) {
        console.error(
          "Unable to release travel alert claim",
          alert.id,
          releaseError,
        );
      }
    }
  }

  return NextResponse.json(
    {
      claimed: alerts.length,
      processed,
      notificationsQueued,
      failedAlerts,
      failedDeliveries,
      unconfiguredDeliveries,
    },
    { status: failedAlerts > 0 ? 500 : 200 },
  );
}

export async function GET(request: Request) {
  return processDueAlerts(request);
}

export async function POST(request: Request) {
  return processDueAlerts(request);
}
