export type PropertyType =
  | "Hotel"
  | "Apartment"
  | "Villa"
  | "House"
  | "Cabin"
  | "Room";

export type StayReview = {
  author: string;
  date: string;
  text: string;
};

export type Stay = {
  slug: string;
  name: string;
  location: string;
  mapLatitude: number;
  mapLongitude: number;
  type: PropertyType;
  price: number;
  rating: number;
  capacity: number;
  amenities: string[];
  freeCancellation: boolean;
  payLater: boolean;
  color: string;
  description: string;
  roomConfiguration: string;
  bedConfiguration: string;
  houseRules: string[];
  cancellationPolicy: string;
  refundPolicy: string;
  cleaningFee: number;
  taxRate: number;
  reviewCount: number;
  reviewCategories: {
    cleanliness: number;
    location: number;
    comfort: number;
    communication: number;
    value: number;
  };
  reviews: StayReview[];
  hostResponse: string;
  nearbyAttractions: string[];
};

export const stayInventory: Stay[] = [
  {
    slug: "harbor-pine-hotel",
    name: "Harbor & Pine Hotel",
    location: "Lisbon, Portugal",
    mapLatitude: 38.735,
    mapLongitude: -9.205,
    type: "Hotel",
    price: 168,
    rating: 4.8,
    capacity: 2,
    amenities: ["Wi-Fi", "Breakfast", "Pool"],
    freeCancellation: true,
    payLater: true,
    color: "#8da8a0",
    description:
      "A calm boutique hotel near the water, with thoughtful interiors and a neighborhood feel.",
    roomConfiguration: "1 guest room",
    bedConfiguration: "1 queen bed",
    houseRules: ["Check-in from 3 PM", "Check-out by 11 AM", "No smoking"],
    cancellationPolicy:
      "Free cancellation until 72 hours before check-in.",
    refundPolicy:
      "Eligible refunds are returned to the original payment method within 5–10 business days.",
    cleaningFee: 24,
    taxRate: 0.06,
    reviewCount: 148,
    reviewCategories: {
      cleanliness: 4.9,
      location: 4.8,
      comfort: 4.7,
      communication: 4.9,
      value: 4.6,
    },
    reviews: [
      {
        author: "Maya",
        date: "September 2026",
        text: "Beautiful room, excellent breakfast, and a genuinely helpful team.",
      },
      {
        author: "Daniel",
        date: "August 2026",
        text: "Quiet, well located, and exactly as described.",
      },
    ],
    hostResponse:
      "Thank you for staying with us. We are glad the neighborhood and breakfast made your trip easier.",
    nearbyAttractions: ["Belém Tower", "Commerce Square", "Ribeira Market"],
  },
  {
    slug: "casa-do-sol",
    name: "Casa do Sol",
    location: "Alfama, Lisbon, Portugal",
    mapLatitude: 38.714,
    mapLongitude: -9.105,
    type: "Apartment",
    price: 124,
    rating: 4.7,
    capacity: 4,
    amenities: ["Wi-Fi", "Kitchen", "Air conditioning"],
    freeCancellation: true,
    payLater: false,
    color: "#c6a780",
    description:
      "A sunlit apartment in historic Alfama with tiled details and a fully equipped kitchen.",
    roomConfiguration: "2 bedrooms · 1 living room",
    bedConfiguration: "1 queen bed · 2 single beds",
    houseRules: ["Quiet hours after 10 PM", "No parties", "No smoking"],
    cancellationPolicy:
      "Free cancellation until 5 days before check-in.",
    refundPolicy:
      "Refunds are issued to the original payment method within 7 business days.",
    cleaningFee: 38,
    taxRate: 0.06,
    reviewCount: 96,
    reviewCategories: {
      cleanliness: 4.8,
      location: 4.9,
      comfort: 4.6,
      communication: 4.8,
      value: 4.7,
    },
    reviews: [
      {
        author: "Elena",
        date: "October 2026",
        text: "A charming apartment with plenty of space and a perfect Alfama location.",
      },
    ],
    hostResponse:
      "Thank you, Elena. We loved sharing our neighborhood with you.",
    nearbyAttractions: ["São Jorge Castle", "Miradouro da Graça", "Fado Museum"],
  },
  {
    slug: "the-seaside-villa",
    name: "The Seaside Villa",
    location: "Cascais, Portugal",
    mapLatitude: 38.6979,
    mapLongitude: -9.4215,
    type: "Villa",
    price: 285,
    rating: 4.9,
    capacity: 6,
    amenities: ["Pool", "Kitchen", "Parking"],
    freeCancellation: false,
    payLater: true,
    color: "#6f908a",
    description:
      "A private coastal villa with generous outdoor space, a pool, and sunset views.",
    roomConfiguration: "3 bedrooms · 2 living areas",
    bedConfiguration: "2 queen beds · 2 single beds",
    houseRules: ["No parties", "No smoking", "Maximum 6 guests"],
    cancellationPolicy:
      "A 50% refund is available until 14 days before check-in.",
    refundPolicy:
      "Approved refunds are processed within 10 business days.",
    cleaningFee: 75,
    taxRate: 0.06,
    reviewCount: 74,
    reviewCategories: {
      cleanliness: 5,
      location: 4.9,
      comfort: 4.9,
      communication: 4.8,
      value: 4.7,
    },
    reviews: [
      {
        author: "Noah",
        date: "July 2026",
        text: "The pool and outdoor area were exceptional. A wonderful family stay.",
      },
    ],
    hostResponse:
      "We are delighted you enjoyed the villa and hope to welcome you back.",
    nearbyAttractions: ["Cascais Marina", "Guincho Beach", "Sintra-Cascais Park"],
  },
  {
    slug: "forest-glass-cabin",
    name: "Forest Glass Cabin",
    location: "Sintra, Portugal",
    mapLatitude: 38.8029,
    mapLongitude: -9.3817,
    type: "Cabin",
    price: 142,
    rating: 4.6,
    capacity: 2,
    amenities: ["Wi-Fi", "Parking", "Kitchen"],
    freeCancellation: true,
    payLater: true,
    color: "#6e7961",
    description:
      "A secluded glass-front cabin surrounded by forest, made for quiet weekends.",
    roomConfiguration: "1 studio room",
    bedConfiguration: "1 queen bed",
    houseRules: ["No smoking", "No pets", "Quiet hours after 9 PM"],
    cancellationPolicy:
      "Free cancellation until 48 hours before check-in.",
    refundPolicy:
      "Eligible refunds are issued within 5–7 business days.",
    cleaningFee: 32,
    taxRate: 0.06,
    reviewCount: 121,
    reviewCategories: {
      cleanliness: 4.7,
      location: 4.8,
      comfort: 4.5,
      communication: 4.7,
      value: 4.6,
    },
    reviews: [
      {
        author: "Sam",
        date: "June 2026",
        text: "Peaceful, thoughtfully designed, and surrounded by beautiful forest.",
      },
    ],
    hostResponse:
      "Thank you for your kind words. We hope the forest gave you a restful break.",
    nearbyAttractions: ["Pena Palace", "Moorish Castle", "Monserrate Palace"],
  },
  {
    slug: "old-town-house",
    name: "Old Town House",
    location: "Porto, Portugal",
    mapLatitude: 41.205,
    mapLongitude: -8.72,
    type: "House",
    price: 195,
    rating: 4.5,
    capacity: 5,
    amenities: ["Wi-Fi", "Kitchen", "Breakfast"],
    freeCancellation: false,
    payLater: false,
    color: "#a17462",
    description:
      "A character-filled townhouse close to Porto's old streets and riverside.",
    roomConfiguration: "3 bedrooms · 1 living room",
    bedConfiguration: "2 queen beds · 1 single bed",
    houseRules: ["No parties", "No smoking", "Maximum 5 guests"],
    cancellationPolicy:
      "A 50% refund is available until 7 days before check-in.",
    refundPolicy:
      "Approved refunds are processed within 10 business days.",
    cleaningFee: 45,
    taxRate: 0.06,
    reviewCount: 83,
    reviewCategories: {
      cleanliness: 4.6,
      location: 4.8,
      comfort: 4.4,
      communication: 4.5,
      value: 4.3,
    },
    reviews: [
      {
        author: "Priya",
        date: "May 2026",
        text: "Lots of character and a great base for exploring Porto.",
      },
    ],
    hostResponse:
      "Thank you for staying. We hope your Porto memories were as special as ours.",
    nearbyAttractions: ["Ribeira", "Clérigos Tower", "Livraria Lello"],
  },
  {
    slug: "riverside-guest-room",
    name: "Riverside Guest Room",
    location: "Porto, Portugal",
    mapLatitude: 41.105,
    mapLongitude: -8.54,
    type: "Room",
    price: 82,
    rating: 4.4,
    capacity: 2,
    amenities: ["Wi-Fi", "Breakfast"],
    freeCancellation: true,
    payLater: false,
    color: "#8c9a8f",
    description:
      "A bright private room in a welcoming riverside guesthouse.",
    roomConfiguration: "1 private guest room",
    bedConfiguration: "1 queen bed",
    houseRules: ["Quiet hours after 10 PM", "No smoking", "No pets"],
    cancellationPolicy:
      "Free cancellation until 24 hours before check-in.",
    refundPolicy:
      "Eligible refunds are issued within 5 business days.",
    cleaningFee: 18,
    taxRate: 0.06,
    reviewCount: 204,
    reviewCategories: {
      cleanliness: 4.5,
      location: 4.7,
      comfort: 4.3,
      communication: 4.6,
      value: 4.5,
    },
    reviews: [
      {
        author: "Lucas",
        date: "April 2026",
        text: "Comfortable, clean, and close to the river. Great value.",
      },
    ],
    hostResponse:
      "Thank you, Lucas. We appreciate your visit and your thoughtful review.",
    nearbyAttractions: ["Dom Luís I Bridge", "Porto Cathedral", "Bolhão Market"],
  },
];

export function getStayBySlug(slug: string) {
  return stayInventory.find((stay) => stay.slug === slug);
}
