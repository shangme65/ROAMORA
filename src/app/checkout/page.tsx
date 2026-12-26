import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Checkout from "../../components/Checkout";
import { getStayBySlug } from "../../data/stays";

type CheckoutPageProps = {
  searchParams: Promise<{
    stay?: string;
    checkIn?: string;
    checkOut?: string;
    guests?: string;
    rooms?: string;
    holdId?: string;
  }>;
};

export const metadata: Metadata = {
  title: "Secure checkout | Roamora",
  description: "Review and complete your Roamora booking.",
};

export default async function CheckoutPage({
  searchParams,
}: CheckoutPageProps) {
  const {
    stay: staySlug,
    checkIn,
    checkOut,
    guests,
    rooms,
    holdId,
  } = await searchParams;
  const stay = staySlug ? getStayBySlug(staySlug) : undefined;

  if (!stay) notFound();

  const today = new Date();
  const defaultCheckIn = new Date(today);
  const defaultCheckOut = new Date(today);
  defaultCheckIn.setDate(today.getDate() + 30);
  defaultCheckOut.setDate(today.getDate() + 35);
  const toDateString = (date: Date) =>
    new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10);
  const parsedGuests = Number(guests);
  const parsedRooms = Number(rooms);

  return (
    <Checkout
      stay={stay}
      checkIn={checkIn ?? toDateString(defaultCheckIn)}
      checkOut={checkOut ?? toDateString(defaultCheckOut)}
      guests={
        Number.isInteger(parsedGuests) && parsedGuests >= 1 && parsedGuests <= 6
          ? parsedGuests
          : 2
      }
      rooms={
        Number.isInteger(parsedRooms) && parsedRooms >= 1 && parsedRooms <= 4
          ? parsedRooms
          : 1
      }
      holdId={holdId}
    />
  );
}
