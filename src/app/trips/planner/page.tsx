import type { Metadata } from "next";
import AITripPlanner from "../../../components/AITripPlanner";

export const metadata: Metadata = {
  title: "AI trip planner | Roamora",
  description: "Create a personalized draft travel itinerary with AI.",
};

export default function TripPlannerPage() {
  return <AITripPlanner />;
}
