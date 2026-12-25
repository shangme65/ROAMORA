import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BookingConfirmation from "../../../components/BookingConfirmation";
import { getBooking } from "../../../lib/bookingStore";

type BookingPageProps = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: BookingPageProps): Promise<Metadata> {
  const { id } = await params;
  const booking = await getBooking(id);
  return {
    title: booking
      ? `Booking ${booking.id.slice(0, 8)} | Roamora`
      : "Booking not found | Roamora",
  };
}

export default async function BookingPage({ params }: BookingPageProps) {
  const { id } = await params;
  const booking = await getBooking(id);

  if (!booking) notFound();

  return <BookingConfirmation initialBooking={booking} />;
}
