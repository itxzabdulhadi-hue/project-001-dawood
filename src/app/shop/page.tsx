import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { products } from "@/lib/products";

export const metadata: Metadata = { title: "Shop All Fragrances | 3MEEMS", description: "Explore the complete collection of 3MEEMS luxury fragrances." };

export default function ShopPage() {
  return <main className="shop-page"><div className="interior-hero shop-hero"><span className="eyebrow eyebrow-gold">THE <b className="meems">3MEEMS</b> COLLECTION</span><h1>A scent for every <em>story.</em></h1><p>Explore the fragrances that make a moment last forever.</p><span className="interior-hero-ornament">✦</span></div><div className="shop-content section-container"><div className="shop-toolbar"><span>ALL FRAGRANCES <span className="toolbar-count">({products.length})</span></span><span>EAU DE PARFUM · 100 ML</span></div><div className="product-grid shop-grid">{products.map((product, index) => <ProductCard key={product.id} product={product} index={index} />)}</div><div className="shop-message"><span>✧</span><p>Not just a fragrance. <em>Your signature.</em></p><Link href="/#story">DISCOVER OUR STORY →</Link></div></div></main>;
}
