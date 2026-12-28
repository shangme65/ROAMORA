import type { Metadata } from "next";
import PartnerFinanceStaffDashboard from "../../../components/PartnerFinanceStaffDashboard";

export const metadata: Metadata = { title: "Partner finance | Roamora", description: "Configure partner commission terms and reconcile completed payouts." };

export default function PartnerFinancePage() {
  return <PartnerFinanceStaffDashboard />;
}
