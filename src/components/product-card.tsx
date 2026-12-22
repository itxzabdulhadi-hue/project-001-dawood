"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { useCart } from "./cart-provider";
import { formatPrice, type Product } from "@/lib/products";

export function ProductCard({ product, index }: { product: Product; index?: number }) {
  const { addItem } = useCart();
  return <article className="product-card">
    <div className="product-image-wrap"><Link href={`/products/${product.id}`} className="product-image-link" aria-label={`View ${product.name}`}><Image src={product.image} alt={`${product.name} by 3MEEMS`} fill sizes="(max-width: 640px) 75vw, (max-width: 1024px) 45vw, 25vw" className="product-image" /></Link>{product.badge && <span className="product-badge">{product.badge}</span>}<button className="quick-add" onClick={() => addItem(product)} aria-label={`Add ${product.name} to bag`}><Plus size={19} strokeWidth={1.5} /></button></div>
    <div className="product-meta"><span>0{(index ?? 0) + 1} / EAU DE PARFUM</span><span>{product.size.split(" / ")[0]}</span></div>
    <div className="product-title-row"><div><Link href={`/products/${product.id}`}><h3>{product.name}</h3></Link><p>{product.subtitle}</p></div><span className="product-price">{formatPrice(product.price)}</span></div>
    <Link href={`/products/${product.id}`} className="product-view">DISCOVER THE SCENT <ArrowUpRight size={14} /></Link>
  </article>;
}
