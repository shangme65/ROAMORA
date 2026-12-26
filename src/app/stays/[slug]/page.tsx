import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StayDetail from "../../../components/StayDetail";
import { getStayBySlug } from "../../../data/stays";
import { validateStayDates } from "../../../lib/inventoryStore";
import { getApprovedReviews } from "../../../lib/reviewStore";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkIn?: string;
    checkOut?: string;
    guests?: string;
    rooms?: string;
  }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const stay = getStayBySlug(slug);

  return {
    title: stay
      ? `${stay.name} | Roamora`
      : "Stay not found | Roamora",
    description: stay?.description,
  };
}

export function generateStaticParams() {
  return [
    { slug: "harbor-pine-hotel" },
    { slug: "casa-do-sol" },
    { slug: "the-seaside-villa" },
    { slug: "forest-glass-cabin" },
    { slug: "old-town-house" },
    { slug: "riverside-guest-room" },
  ];
}

export default async function StayDetailPage({
  params,
  searchParams,
}: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const stay = getStayBySlug(slug);

  if (!stay) notFound();

  const initialReviews = await getApprovedReviews(stay.slug);
  const parsedGuests = Number(query.guests);
  const parsedRooms = Number(query.rooms);
  const validSearchDates =
    query.checkIn &&
    query.checkOut &&
    validateStayDates(query.checkIn, query.checkOut)
      ? { checkIn: query.checkIn, checkOut: query.checkOut }
      : undefined;

  return (
    <StayDetail
      stay={stay}
      initialReviews={initialReviews}
      initialSearch={{
        checkIn: validSearchDates?.checkIn,
        checkOut: validSearchDates?.checkOut,
        guests:
          Number.isInteger(parsedGuests) &&
          parsedGuests >= 1 &&
          parsedGuests <= stay.capacity
            ? parsedGuests
            : Math.min(2, stay.capacity),
        rooms:
          Number.isInteger(parsedRooms) && parsedRooms >= 1 && parsedRooms <= 4
            ? parsedRooms
            : 1,
      }}
    />
  );
}
