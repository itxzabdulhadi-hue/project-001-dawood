import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata: Metadata = {
  title: "About Us | 3MEEMS",
  description: "The house of 3MEEMS and Mishkat — a signature fragrance blending rose, black tea, bergamot, cassia, amber and cardamom.",
};

export default function AboutPage() {
  return (
    <main>
      <div className="interior-hero">
        <span className="eyebrow eyebrow-gold">ABOUT US</span>
        <h1>More than a fragrance. <em>A feeling.</em></h1>
        <p>Fragrance is more than what you wear. It&rsquo;s what you leave behind.</p>
        <span className="interior-hero-ornament">✦</span>
      </div>
      <section className="story-section" id="story">
        <div className="story-image">
          <Image
            src="/images/mishkat-photo.jpg"
            alt="Mishkat by 3MEEMS — red bottle with black and gold cap on a marble pedestal"
            fill
            sizes="(max-width: 800px) 100vw, 50vw"
            style={{ objectFit: "cover" }}
          />
          <span className="story-image-caption">MISHKAT · مشكاة — <b className="meems">3MEEMS</b></span>
        </div>
        <div className="story-copy">
          <div className="story-copy-inner">
            <span className="eyebrow eyebrow-gold">THE HOUSE OF <b className="meems">3MEEMS</b></span>
            <span className="story-ornament">✦</span>
            <h2>From a single drop,<br /><em>a memory.</em></h2>
            <p>
              Some moments stay with us forever — a familiar embrace, a place we
              long to return to. At <b className="meems">3MEEMS</b>, we believe scent has the power to
              bring them back.
            </p>
            <p>
              Mishkat is our signature: rose and black tea folded into bright
              bergamot, warmed with cassia and cardamom, and grounded in golden
              amber. Each note is chosen to feel personal, layered and alive —
              composed the way a memory is, one moment at a time.
            </p>
            <p>
              Thoughtfully composed, beautifully presented, and made to be
              gifted as much as worn.
            </p>
            <Link href="/shop" className="text-link">
              SHOP MISHKAT <ArrowRight size={17} />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
