export type ReviewStatus = "pending" | "approved" | "rejected";

export type ReviewCategoryScores = {
  cleanliness: number;
  location: number;
  comfort: number;
  communication: number;
  value: number;
};

export type AbuseReport = {
  id: string;
  accountId: string;
  reason: string;
  details: string;
  createdAt: string;
};

export type Review = {
  id: string;
  staySlug: string;
  bookingId: string;
  accountId: string;
  authorName: string;
  rating: number;
  categories: ReviewCategoryScores;
  text: string;
  status: ReviewStatus;
  createdAt: string;
  moderatedAt?: string;
  reports: AbuseReport[];
};
