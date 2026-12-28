import { isRecord } from "./supportValidation";
import {
  partnerPropertyTypes,
  type PartnerApplicationStatus,
  type PartnerPropertyType,
} from "../types/partners";

export type PartnerApplicationInput = {
  propertyName: string;
  propertyType: PartnerPropertyType;
  location: string;
  countryCode: string;
  roomCount: number;
  websiteUrl?: string;
  description: string;
  contactPhone: string;
};

function isPartnerPropertyType(value: unknown): value is PartnerPropertyType {
  return (
    typeof value === "string" &&
    partnerPropertyTypes.some((propertyType) => propertyType === value)
  );
}

function isWebsiteUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function parsePartnerApplicationInput(
  value: unknown,
): PartnerApplicationInput | undefined {
  if (!isRecord(value)) return undefined;

  const propertyName =
    typeof value.propertyName === "string" ? value.propertyName.trim() : "";
  const location =
    typeof value.location === "string" ? value.location.trim() : "";
  const roomCount = value.roomCount;
  const countryCode = typeof value.countryCode === "string" ? value.countryCode.trim().toUpperCase() : "";
  if (
    value.websiteUrl !== undefined &&
    typeof value.websiteUrl !== "string"
  ) {
    return undefined;
  }
  const websiteUrl =
    typeof value.websiteUrl === "string" ? value.websiteUrl.trim() : "";
  const description =
    typeof value.description === "string" ? value.description.trim() : "";
  const contactPhone =
    typeof value.contactPhone === "string" ? value.contactPhone.trim() : "";

  if (
    propertyName.length < 2 ||
    propertyName.length > 120 ||
    !isPartnerPropertyType(value.propertyType) ||
    location.length < 3 ||
    location.length > 200 ||
    !/^[A-Z]{2}$/.test(countryCode) ||
    typeof roomCount !== "number" ||
    !Number.isInteger(roomCount) ||
    roomCount < 1 ||
    roomCount > 1000 ||
    websiteUrl.length > 300 ||
    !isWebsiteUrl(websiteUrl) ||
    description.length < 30 ||
    description.length > 2000 ||
    !/^\+?[0-9().\-\s]{7,40}$/.test(contactPhone) ||
    value.ownershipConfirmed !== true
  ) {
    return undefined;
  }

  return {
    propertyName,
    propertyType: value.propertyType,
    location,
    countryCode,
    roomCount,
    websiteUrl: websiteUrl || undefined,
    description,
    contactPhone,
  };
}

export function isPartnerApplicationDecision(
  value: unknown,
): value is Exclude<PartnerApplicationStatus, "pending"> {
  return value === "approved" || value === "rejected";
}
