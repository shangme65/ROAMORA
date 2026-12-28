import { FlightProviderError } from "./duffel";

export type DuffelTraveler = {
  id: string;
  given_name: string;
  family_name: string;
  born_on: string;
  gender: "m" | "f";
  email: string;
  phone_number: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isValidName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 60 &&
    !/[\u0000-\u001f\u007f<>]/.test(value)
  );
}

function isAdultOnDate(dateOfBirth: string, departureDate: string) {
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const departure = new Date(`${departureDate}T00:00:00Z`);
  let age = departure.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    departure.getUTCMonth() < birth.getUTCMonth() ||
    (departure.getUTCMonth() === birth.getUTCMonth() &&
      departure.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 12;
}

export function validateFlightBookingDetails(
  travelersInput: unknown,
  emailInput: unknown,
  countryCallingCodeInput: unknown,
  phoneNumberInput: unknown,
  offer: Record<string, unknown>,
) {
  if (
    typeof emailInput !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim()) ||
    typeof countryCallingCodeInput !== "string" ||
    !/^\d{1,3}$/.test(countryCallingCodeInput) ||
    typeof phoneNumberInput !== "string"
  ) {
    throw new FlightProviderError(
      "Enter a valid contact email and international phone number.",
      400,
    );
  }

  const phoneNumber = phoneNumberInput.replace(/[\s()-]/g, "");
  if (!/^\d{5,14}$/.test(phoneNumber)) {
    throw new FlightProviderError(
      "Enter a valid international phone number.",
      400,
    );
  }
  const offerPassengers = offer.passengers;
  const slices = offer.slices;
  const firstSlice = Array.isArray(slices) && isRecord(slices[0]) ? slices[0] : undefined;
  const segments = firstSlice?.segments;
  const firstSegment =
    Array.isArray(segments) && isRecord(segments[0])
      ? segments[0]
      : undefined;
  const departure = firstSegment?.departing_at;
  const departureDate =
    typeof departure === "string" ? departure.slice(0, 10) : "";

  if (
    !Array.isArray(offerPassengers) ||
    !Array.isArray(travelersInput) ||
    travelersInput.length !== offerPassengers.length ||
    travelersInput.length < 1 ||
    travelersInput.length > 9 ||
    !isDate(departureDate)
  ) {
    throw new FlightProviderError(
      "The traveler count does not match the selected flight offer.",
      400,
    );
  }

  const email = emailInput.trim().toLowerCase();
  const travelers = travelersInput.map((value, index): DuffelTraveler => {
    if (
      !isRecord(value) ||
      !isValidName(value.firstName) ||
      !isValidName(value.lastName) ||
      typeof value.dateOfBirth !== "string" ||
      !isDate(value.dateOfBirth) ||
      !isAdultOnDate(value.dateOfBirth, departureDate) ||
        (value.gender !== "MALE" && value.gender !== "FEMALE") ||
      !isRecord(offerPassengers[index]) || typeof offerPassengers[index].id !== "string"
    ) {
      throw new FlightProviderError(
        `Enter valid adult traveler details for traveler ${index + 1}.`,
        400,
      );
    }
    return {
      id: offerPassengers[index].id,
      born_on: value.dateOfBirth,
      given_name: value.firstName.trim(),
      family_name: value.lastName.trim(),
      gender: value.gender === "MALE" ? "m" : "f",
      email,
      phone_number: `+${countryCallingCodeInput}${phoneNumber}`,
    };
  });

  return { email, travelers };
}
