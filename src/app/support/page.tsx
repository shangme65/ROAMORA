import type { Metadata } from "next";
import SupportQueueDashboard from "../../components/SupportQueueDashboard";

export const metadata: Metadata = {
  title: "Customer support queue | Roamora",
  description: "Review and respond to traveler support requests.",
};

export default function SupportPage() {
  return <SupportQueueDashboard />;
}
