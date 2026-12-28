import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AccountDashboard from "../../components/AccountDashboard";
import { getSessionAccount } from "../../lib/accountStore";
import { getBookingsByEmail } from "../../lib/bookingStore";
import {
  createFlightBookingAccessToken,
  getFlightBookingsByEmail,
} from "../../lib/flightBookingStore";
import { getIdentityVerification } from "../../lib/identityStore";
import { getLoyaltySummary } from "../../lib/loyaltyStore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My trips | Roamora",
  description:
    "Manage your Roamora trips, favorites, saved searches, and travel alerts.",
};

export default async function AccountPage() {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );

  if (!account) redirect("/login");

  const [bookings, flightBookings, identity, loyalty] = await Promise.all([
    getBookingsByEmail(account.email),
    getFlightBookingsByEmail(account.email),
    getIdentityVerification(account.id),
    getLoyaltySummary(account.id),
  ]);
  const publicAccount = {
    id: account.id,
    firstName: account.firstName,
    lastName: account.lastName,
    email: account.email,
    favorites: account.favorites,
    savedSearches: account.savedSearches,
    createdAt: account.createdAt,
  };
  return (
    <AccountDashboard
      account={publicAccount}
      bookings={bookings}
      flightBookings={flightBookings.filter((booking) => booking.status === "confirmed" || booking.status === "cancelled").map((booking) => ({
        id: booking.id,
        airline: booking.airline,
        legs: booking.legs,
        total: booking.total,
        currency: booking.currency,
        status: booking.status as "confirmed" | "cancelled",
        bookingReference: booking.bookingReference,
        createdAt: booking.createdAt,
        confirmationUrl: `/flights/booking/${booking.id}?access=${encodeURIComponent(createFlightBookingAccessToken(booking.id))}`,
      }))}
      identity={identity}
      loyalty={loyalty}
    />
  );
}
