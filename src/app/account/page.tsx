import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AccountDashboard from "../../components/AccountDashboard";
import { getSessionAccount } from "../../lib/accountStore";
import { getBookingsByEmail } from "../../lib/bookingStore";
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

  const [bookings, identity, loyalty] = await Promise.all([
    getBookingsByEmail(account.email),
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
      identity={identity}
      loyalty={loyalty}
    />
  );
}
