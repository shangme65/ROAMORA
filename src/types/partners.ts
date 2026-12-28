export const partnerPropertyTypes = [
  "Hotel",
  "Apartment",
  "Villa",
  "House",
  "Cabin",
  "Room",
] as const;

export type PartnerPropertyType = (typeof partnerPropertyTypes)[number];

export type PartnerApplicationStatus = "pending" | "approved" | "rejected";

export type PartnerApplication = {
  id: string;
  propertyName: string;
  propertyType: PartnerPropertyType;
  location: string;
  countryCode: string;
  roomCount: number;
  staySlug?: string;
  websiteUrl?: string;
  description: string;
  contactPhone: string;
  status: PartnerApplicationStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewerNotes?: string;
  commissionRateBps?: number;
  commissionBasis?: "booking_total" | "room_subtotal";
};

export type PartnerApplicationReviewItem = PartnerApplication & {
  applicantName: string;
  applicantEmail: string;
};

export type PartnerHostBooking = {
  id: string;
  staySlug: string;
  stayName: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
  total: number;
  currency: "USD" | "EUR" | "GBP";
  status: "confirmed" | "cancelled";
  paymentStatus: string;
  createdAt: string;
};

export type PartnerHostDashboard = {
  properties: PartnerApplication[];
  bookings: PartnerHostBooking[];
  finance: PartnerFinanceSummary[];
  identityVerification?: { status: string; countryCode: string };
};

export type PartnerFinanceSummary = {
  propertyId: string;
  currency: "USD" | "EUR" | "GBP";
  earned: number;
  paid: number;
  balance: number;
};
