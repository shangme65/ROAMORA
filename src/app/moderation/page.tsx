import type { Metadata } from "next";
import ModerationDashboard from "../../components/ModerationDashboard";

export const metadata: Metadata = {
  title: "Review moderation | Roamora",
  description: "Moderate verified traveler reviews and abuse reports.",
};

export default function ModerationPage() {
  return <ModerationDashboard />;
}
