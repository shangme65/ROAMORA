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
  roomCount: number;
  websiteUrl?: string;
  description: string;
  contactPhone: string;
  status: PartnerApplicationStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewerNotes?: string;
};

export type PartnerApplicationReviewItem = PartnerApplication & {
  applicantName: string;
  applicantEmail: string;
};
