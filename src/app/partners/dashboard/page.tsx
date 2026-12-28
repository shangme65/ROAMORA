import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import PartnerHostDashboard from "../../../components/PartnerHostDashboard";
import { getSessionAccount } from "../../../lib/accountStore";
import { getPartnerHostDashboard } from "../../../lib/partnerApplicationStore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Host dashboard | Roamora",
  description: "Manage approved Roamora partner properties.",
};

export default async function PartnerDashboardPage() {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) redirect("/login");

  const dashboard = await getPartnerHostDashboard(account.id);
  return <PartnerHostDashboard dashboard={dashboard} />;
}
