import type { Metadata } from "next";
import PartnerQualityDashboard from "../../../components/PartnerQualityDashboard";

export const metadata: Metadata = { title: "Partner quality | Roamora", description: "Review partner property quality signals." };

export default function PartnerQualityPage() {
  return <PartnerQualityDashboard />;
}
