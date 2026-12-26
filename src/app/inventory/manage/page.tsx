import type { Metadata } from "next";
import InventoryManagementDashboard from "../../../components/InventoryManagementDashboard";

export const metadata: Metadata = {
  title: "Stay inventory management | Roamora",
  description: "Manage nightly rates and room availability for listed stays.",
};

export default function InventoryManagementPage() {
  return <InventoryManagementDashboard />;
}
