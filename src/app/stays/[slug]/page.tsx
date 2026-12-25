import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StayDetail from "../../../components/StayDetail";
import { getStayBySlug } from "../../../data/stays";
import { getApprovedReviews } from "../../../lib/reviewStore";

type PageProps = {
  params: Promise<{ slug: string }>;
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

export default async function StayDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const stay = getStayBySlug(slug);

  if (!stay) notFound();

  const initialReviews = await getApprovedReviews(stay.slug);
  return <StayDetail stay={stay} initialReviews={initialReviews} />;
}
