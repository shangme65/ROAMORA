import type { Metadata } from "next";
import PartnerReviewDashboard from "../../../components/PartnerReviewDashboard";

export const metadata: Metadata = {
  title: "Partner application review | Roamora",
  description: "Review property partner applications.",
};

export default function PartnerReviewPage() {
  return <PartnerReviewDashboard />;
}
