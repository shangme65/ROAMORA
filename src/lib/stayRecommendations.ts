import { getStayBySlug, stayInventory, type Stay } from "../data/stays";
import type { SavedSearch } from "./accountStore";
import type { Booking } from "./bookingStore";

export type StayRecommendation = {
  stay: Stay;
  reason: string;
};

function normalizeLocation(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function getDestinationTerms(destination: string) {
  const normalized = normalizeLocation(destination);
  if (!normalized || normalized === "anywhere") return [];
  return normalized.split(" ").filter(Boolean);
}

function getSharedLocationCount(first: string, second: string) {
  const firstTerms = new Set(normalizeLocation(first).split(" ").filter(Boolean));
  const secondTerms = new Set(normalizeLocation(second).split(" ").filter(Boolean));
  return [...firstTerms].filter((term) => secondTerms.has(term)).length;
}

export function getPersonalizedStayRecommendations(input: {
  favorites: string[];
  savedSearches: SavedSearch[];
  bookings: Pick<Booking, "staySlug" | "status">[];
}) {
  const favoriteSlugs = new Set(input.favorites);
  const bookedSlugs = new Set(
    input.bookings
      .filter((booking) => booking.status === "confirmed")
      .map((booking) => booking.staySlug),
  );
  const references = [
    ...input.favorites.flatMap((slug) => {
      const stay = getStayBySlug(slug);
      return stay ? [{ stay, source: "favorite" as const }] : [];
    }),
    ...input.bookings.flatMap((booking) => {
      if (booking.status !== "confirmed") return [];
      const stay = getStayBySlug(booking.staySlug);
      return stay ? [{ stay, source: "booking" as const }] : [];
    }),
  ];

  return stayInventory
    .filter(
      (stay) => !favoriteSlugs.has(stay.slug) && !bookedSlugs.has(stay.slug),
    )
    .map((stay) => {
      const normalizedStayLocation = normalizeLocation(stay.location);
      let score = stay.rating * 2 + Math.log10(stay.reviewCount + 1);
      let reason = "Highly rated stay";
      let strongestPersonalSignal = 0;

      input.savedSearches.forEach((search, index) => {
        const destinationTerms = getDestinationTerms(search.destination);
        if (
          destinationTerms.length === 0 ||
          !destinationTerms.every((term) => normalizedStayLocation.includes(term))
        ) {
          return;
        }

        const searchScore = Math.max(5, 16 - index);
        score += searchScore;
        if (search.propertyType === stay.type) score += 3;
        if (stay.capacity >= search.guests) score += 1;
        if (searchScore > strongestPersonalSignal) {
          strongestPersonalSignal = searchScore;
          reason = `Matches your saved search for ${search.destination}`;
        }
      });

      references.forEach(({ stay: reference, source }) => {
        const sharedLocations = getSharedLocationCount(
          stay.location,
          reference.location,
        );
        const sharedAmenities = stay.amenities.filter((amenity) =>
          reference.amenities.includes(amenity),
        ).length;
        const similarity =
          (sharedLocations > 1 ? 8 : sharedLocations > 0 ? 3 : 0) +
          (stay.type === reference.type ? 2 : 0) +
          Math.min(sharedAmenities, 3);
        if (similarity === 0) return;

        score += similarity;
        if (similarity > strongestPersonalSignal) {
          strongestPersonalSignal = similarity;
          reason =
            source === "favorite"
              ? `Similar to your favorite, ${reference.name}`
              : `Inspired by your stay at ${reference.name}`;
        }
      });

      return { stay, reason, score };
    })
    .sort(
      (first, second) =>
        second.score - first.score ||
        second.stay.rating - first.stay.rating ||
        second.stay.reviewCount - first.stay.reviewCount,
    )
    .slice(0, 3)
    .map(({ stay, reason }) => ({ stay, reason }));
}
