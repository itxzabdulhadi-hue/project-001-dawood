import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export const metadata: Metadata = {
  title: "Reviews | 3MEEMS",
  description: "What people say about Mishkat by 3MEEMS — worn, loved and remembered.",
};

const reviews = [
  {
    name: "Ayesha K.",
    place: "Lahore",
    quote:
      "The first spray is bright bergamot, then it settles into this warm rose and amber that stays with you all day. I get asked about it every single time I wear it.",
  },
  {
    name: "Daniel M.",
    place: "Dubai",
    quote:
      "Bought Mishkat as a gift and ended up keeping it for myself. Rich without being heavy — the cardamom and cassia dry-down is genuinely addictive.",
  },
  {
    name: "Sara R.",
    place: "London",
    quote:
      "It smells expensive and personal at the same time. Two sprays in the morning and the scent is still there in the evening. My signature now.",
  },
];

export default function ReviewsPage() {
  return (
    <main>
      <div className="interior-hero">
        <span className="eyebrow eyebrow-gold">REVIEWS</span>
        <h1>Worn, loved &amp; <em>remembered.</em></h1>
        <p>Words from people who carry Mishkat with them.</p>
        <span className="interior-hero-ornament">✦</span>
      </div>
      <section className="experience-section" style={{ paddingTop: 72 }}>
        <div className="experience-grid">
          {reviews.map((review) => (
            <div key={review.name}>
              <span className="experience-icon">✦✦✦</span>
              <h3>{review.name}</h3>
              <p>&ldquo;{review.quote}&rdquo;</p>
              <p style={{ marginTop: 14, fontSize: 11, letterSpacing: ".14em" }}>
                {review.place.toUpperCase()} · VERIFIED BUYER
              </p>
            </div>
          ))}
        </div>
        <p style={{ marginTop: 56 }}>
          <Link href="/products/mishkat-signature" className="button button-dark">
            SHOP MISHKAT <ArrowUpRight size={17} />
          </Link>
        </p>
      </section>
    </main>
  );
}
