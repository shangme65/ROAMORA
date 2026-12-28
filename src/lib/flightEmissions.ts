type Cabin = "economy" | "premium_economy" | "business" | "first";

const internationalNonUkFactorsGrams: Record<Cabin, number> = {
  economy: 59.6,
  premium_economy: 95.4,
  business: 172.8,
  first: 238.4,
};
const ukShortHaulFactorsGrams: Record<Cabin, number> = {
  economy: 68.6,
  premium_economy: Number.NaN,
  business: 102.9,
  first: 102.9,
};
const ukLongHaulFactorsGrams: Record<Cabin, number> = {
  economy: 63.7,
  premium_economy: 102.0,
  business: 184.9,
  first: 255.0,
};

function airportCoordinate(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const place = value as Record<string, unknown>;
  const latitude = Number(place.latitude);
  const longitude = Number(place.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return undefined;
  return { latitude, longitude, country: typeof place.iata_country_code === "string" ? place.iata_country_code : undefined };
}

function haversineKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(b.latitude - a.latitude);
  const longitudeDelta = radians(b.longitude - a.longitude);
  const value = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function estimateOfferEmissionsKg(value: unknown, cabin: Cabin) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const offer = value as Record<string, unknown>;
  if (!Array.isArray(offer.slices) || offer.slices.length === 0) return undefined;
  let totalKg = 0;
  for (const sliceValue of offer.slices) {
    if (!sliceValue || typeof sliceValue !== "object" || Array.isArray(sliceValue)) return undefined;
    const slice = sliceValue as Record<string, unknown>;
    if (!Array.isArray(slice.segments) || slice.segments.length === 0) return undefined;
    for (const segmentValue of slice.segments) {
      if (!segmentValue || typeof segmentValue !== "object" || Array.isArray(segmentValue)) return undefined;
      const segment = segmentValue as Record<string, unknown>;
      const origin = airportCoordinate(segment.origin);
      const destination = airportCoordinate(segment.destination);
      if (!origin || !destination) return undefined;
      const distanceKm = haversineKm(origin, destination);
      if (!Number.isFinite(distanceKm) || distanceKm < 20 || distanceKm > 22_000) return undefined;
      let factor: number;
      if (origin.country === "GB" && destination.country === "GB") {
        factor = 125.2;
      } else if (origin.country && destination.country && origin.country !== destination.country && origin.country !== "GB" && destination.country !== "GB") {
        factor = internationalNonUkFactorsGrams[cabin];
      } else if ((origin.country === "GB") !== (destination.country === "GB")) {
        const otherCountry = origin.country === "GB" ? destination.country : origin.country;
        const shortHaulUkDestinations = new Set([
          "AL", "AD", "AT", "BE", "BA", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS", "IE", "IT", "XK", "LV", "LI", "LT", "LU", "MT", "MC", "ME", "NL", "MK", "NO", "PL", "PT", "RO", "SM", "RS", "SK", "SI", "ES", "SE", "CH", "VA", "GI", "GL", "TR", "DZ", "EG", "LY", "MA", "TN",
        ]);
        factor = otherCountry && shortHaulUkDestinations.has(otherCountry)
          ? ukShortHaulFactorsGrams[cabin]
          : ukLongHaulFactorsGrams[cabin];
      } else {
        return undefined;
      }
      if (!Number.isFinite(factor)) return undefined;
      totalKg += distanceKm * factor / 1000;
    }
  }
  return Math.round(totalKg * 10) / 10;
}
