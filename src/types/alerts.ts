export type TravelAlert = {
  id: string;
  staySlug: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  watchPrice: boolean;
  watchAvailability: boolean;
  baselinePrice: number;
  lastSeenPrice: number;
  lastAvailable: boolean;
  enabled: boolean;
  createdAt: string;
  lastCheckedAt?: string;
};
