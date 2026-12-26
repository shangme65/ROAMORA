import "server-only";

import { lookup } from "node:dns/promises";
import { checkServerIdentity } from "node:tls";
import { request } from "node:https";
import { validateICalendarFeedUrl } from "./icalendar";

const maximumCalendarBytes = 1_000_000;

function isPublicIpv4(address: string) {
  const parts = address.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  const [first, second, third] = parts;
  return !(
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 &&
      (second === 0 ||
        (second === 88 && third === 99) ||
        (second === 168))) ||
    (first === 198 &&
      (second === 18 ||
        second === 19 ||
        (second === 51 && third === 100))) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function parseIpv6(address: string) {
  if (address.includes("%")) return undefined;
  let value = address.toLowerCase();
  const ipv4Match = value.match(/(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4Match) {
    const octets = ipv4Match[1].split(".").map(Number);
    if (
      octets.some((octet) => !Number.isInteger(octet) || octet > 255)
    ) {
      return undefined;
    }
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    value = value.slice(0, -ipv4Match[1].length) + `${high}:${low}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return undefined;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) return undefined;
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 2 && missing < 1)) return undefined;
  const groups = [...left, ...Array(missing).fill("0"), ...right];
  if (
    groups.length !== 8 ||
    groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))
  ) {
    return undefined;
  }
  return groups.map((group) => Number.parseInt(group, 16));
}

function isPublicAddress(address: string, family: number) {
  if (family === 4) return isPublicIpv4(address);
  if (family !== 6) return false;
  const value = parseIpv6(address);
  if (value === undefined) return false;
  if (value[0] < 0x2000 || value[0] > 0x3fff) return false;
  if (value[0] === 0x2001 && value[1] === 0x0db8) return false;
  if (value[0] === 0x2001 && value[1] <= 0x01ff) return false;
  if (value[0] === 0x2002) return false;
  if (value[0] === 0x3fff && value[1] <= 0x0fff) return false;
  return true;
}

export async function downloadICalendarFeed(value: string) {
  if (!validateICalendarFeedUrl(value)) {
    throw new Error("Use a public HTTPS calendar URL without credentials or a nonstandard port.");
  }
  const url = new URL(value);
  let addresses;
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("The calendar host could not be resolved.");
  }
  if (
    addresses.length === 0 ||
    addresses.some((entry) => !isPublicAddress(entry.address, entry.family))
  ) {
    throw new Error("The calendar host does not resolve to a public address.");
  }
  const address = addresses[0];

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, content?: string) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(content ?? "");
    };
    const outgoing = request(
      {
        protocol: "https:",
        hostname: address.address,
        family: address.family,
        port: 443,
        servername: url.hostname,
        method: "GET",
        path: `${url.pathname}${url.search}`,
        headers: {
          Host: url.host,
          Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1",
          "User-Agent": "RoamoraCalendarSync/1.0",
        },
        checkServerIdentity: (_hostname, certificate) =>
          checkServerIdentity(url.hostname, certificate),
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          finish(new Error("The calendar host returned an unsuccessful response."));
          return;
        }
        const declaredLength = Number(response.headers["content-length"] ?? 0);
        if (declaredLength > maximumCalendarBytes) {
          response.destroy();
          finish(new Error("The calendar response exceeds the 1 MB limit."));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        response.on("data", (chunk: Buffer | string) => {
          const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          bytes += data.length;
          if (bytes > maximumCalendarBytes) {
            response.destroy();
            finish(new Error("The calendar response exceeds the 1 MB limit."));
            return;
          }
          chunks.push(data);
        });
        response.on("end", () =>
          finish(undefined, Buffer.concat(chunks).toString("utf8")),
        );
        response.on("error", () =>
          finish(new Error("The calendar response could not be read.")),
        );
      },
    );
    outgoing.setTimeout(10_000, () => {
      outgoing.destroy();
      finish(new Error("The calendar host took too long to respond."));
    });
    outgoing.on("error", () =>
      finish(new Error("The calendar host could not be reached securely.")),
    );
    outgoing.end();
  });
}
