"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ArrowRight, Camera, Menu, Minus, Plus, ShoppingBag, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useCart } from "./cart-provider";
import { FREE_SHIPPING_THRESHOLD, formatPrice, getProduct } from "@/lib/products";

export function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" aria-label="3MEEMS home" className={`brand ${light ? "brand-light" : ""}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/images/logo-meem.png" alt="" draggable={false} className="brand-mark-img" />
    <span className="brand-name">3MEEMS</span>
  </Link>;
}

export function SiteShell({ children }: { children: ReactNode }) {
  const { items, isOpen, setIsOpen, updateQuantity, removeItem, count } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const cartLines = items.map((item) => ({ ...item, product: getProduct(item.productId) })).filter((line) => line.product != null);
  const subtotal = cartLines.reduce((total, line) => total + line.product!.price * line.quantity, 0);
  useEffect(() => { setMobileOpen(false); setIsOpen(false); }, [pathname, setIsOpen]);
  useEffect(() => { document.body.style.overflow = isOpen ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [isOpen]);

  // The home page is a fullscreen fixed-stage story with its own nav.
  if (pathname === "/") return <>{children}</>;

  return <>
    <div className="announcement">COMPLIMENTARY SHIPPING ON ORDERS OVER {formatPrice(FREE_SHIPPING_THRESHOLD)} <span className="announcement-star">✦</span> A LITTLE LUXURY, DELIVERED</div>
    <header className="site-header">
      <div className="header-inner">
        <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu"><Menu size={23} strokeWidth={1.5} /></button>
        <nav className="header-nav" aria-label="Main navigation"><Link href="/shop">SHOP</Link><Link href="/reviews">REVIEWS</Link><Link href="/about">ABOUT US</Link></nav>
        <Brand />
        <div className="header-actions"><span className="header-ritual">THE ART OF BEING REMEMBERED</span><button className="cart-trigger" onClick={() => setIsOpen(true)} aria-label={`Open shopping bag, ${count} items`}><ShoppingBag size={21} strokeWidth={1.5} /><span className="cart-count">{count}</span></button></div>
      </div>
      {mobileOpen && <nav className="mobile-nav" aria-label="Mobile navigation"><Link href="/shop">Shop</Link><Link href="/reviews">Reviews</Link><Link href="/about">About us</Link></nav>}
    </header>
    {children}
    <footer className="site-footer">
      <div className="footer-top"><div className="footer-intro"><Brand light /><p>Fragrance is more than what you wear.<br />It&apos;s what you leave behind.</p></div><div className="footer-links"><div><h4>EXPLORE</h4><Link href="/shop" className="brand-nav-link">Shop Mishkat</Link><Link href="/about" className="brand-nav-link">About us</Link><Link href="/reviews" className="brand-nav-link">Reviews</Link></div><div><h4>SUPPORT</h4><a href="mailto:hello@3meem.com">Contact us</a><Link href="/checkout">Checkout</Link><span>Shipping &amp; returns</span></div><div><h4>FOLLOW ALONG</h4><a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={18} /> Instagram</a><p>Moments, memories, and everything in between.</p></div></div></div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} <b className="meems">3MEEMS</b>. ALL RIGHTS RESERVED.</span><span>CRAFTED TO BE REMEMBERED ✦</span></div>
    </footer>
    {isOpen && <div className="drawer-layer"><button className="drawer-backdrop" onClick={() => setIsOpen(false)} aria-label="Close shopping bag" /><aside className="cart-drawer" role="dialog" aria-modal="true" aria-label="Shopping bag"><div className="drawer-header"><div><span className="eyebrow">YOUR SELECTION</span><h2>Shopping Bag <span>({count})</span></h2></div><button className="icon-button" onClick={() => setIsOpen(false)} aria-label="Close shopping bag"><X size={22} strokeWidth={1.5} /></button></div>
      {cartLines.length === 0 ? <div className="empty-cart"><ShoppingBag size={42} strokeWidth={1} /><h3>Your bag is waiting.</h3><p>Discover a scent that feels like you.</p><Link href="/shop" className="button button-dark" onClick={() => setIsOpen(false)}>EXPLORE FRAGRANCES <ArrowRight size={16} /></Link></div> : <><div className="drawer-items">{cartLines.map(({ product, quantity, productId }) => <div className="drawer-item" key={productId}><Link href={`/products/${productId}`} className="drawer-item-image" onClick={() => setIsOpen(false)}><Image src={product!.image} alt={product!.name} fill sizes="100px" style={{ objectFit: "cover" }} /></Link><div className="drawer-item-info"><span className="eyebrow">EAU DE PARFUM</span><Link href={`/products/${productId}`} onClick={() => setIsOpen(false)} className="drawer-item-name">{product!.name}</Link><span className="drawer-item-size">{product!.size}</span><div className="drawer-item-bottom"><div className="quantity-control"><button onClick={() => updateQuantity(productId, quantity - 1)} aria-label={`Decrease ${product!.name}`}><Minus size={13} /></button><span>{quantity}</span><button onClick={() => updateQuantity(productId, quantity + 1)} aria-label={`Increase ${product!.name}`}><Plus size={13} /></button></div><strong>{formatPrice(product!.price * quantity)}</strong></div><button className="remove-button" onClick={() => removeItem(productId)}>Remove</button></div></div>)}</div><div className="drawer-summary"><div className="summary-row"><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div><p>{subtotal >= FREE_SHIPPING_THRESHOLD ? "Your order qualifies for complimentary shipping." : `You're ${formatPrice(FREE_SHIPPING_THRESHOLD - subtotal)} away from complimentary shipping.`}</p><Link href="/checkout" className="button button-dark button-full" onClick={() => setIsOpen(false)}>CHECKOUT <ArrowRight size={17} /></Link><button className="continue-shopping" onClick={() => setIsOpen(false)}>Continue shopping</button></div></>}
    </aside></div>}
  </>;
}
