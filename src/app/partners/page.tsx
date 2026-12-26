import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import PartnerApplicationPage from "../../components/PartnerApplicationPage";
import { getPartnerApplicationsForAccount } from "../../lib/partnerApplicationStore";
import { getSessionAccount } from "../../lib/accountStore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Partner with Roamora | Property application",
  description: "Submit your property for Roamora's partner review.",
};

export default async function PartnersPage() {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) redirect("/login");

  const applications = await getPartnerApplicationsForAccount(account.id);
  return (
    <PartnerApplicationPage
      accountName={`${account.firstName} ${account.lastName}`}
      accountEmail={account.email}
      initialApplications={applications}
    />
  );
}
