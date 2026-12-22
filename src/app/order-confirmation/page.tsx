import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

export default async function OrderConfirmation({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  return <main className="confirmation-page"><div className="confirmation-card"><div className="confirmation-icon"><Check size={32} strokeWidth={1.3} /></div><span className="eyebrow eyebrow-gold">A BEAUTIFUL CHOICE</span><h1>Thank you for<br /><em>choosing <b className="meems">3MEEMS</b>.</em></h1><p>Your order{order && /^\d+$/.test(order) ? ` #${order}` : ""} has been placed. We can&apos;t wait for you to experience your new fragrance. Keep an eye on your inbox for the next steps.</p><Link href="/shop" className="button button-dark">CONTINUE EXPLORING <ArrowRight size={17} /></Link><span className="confirmation-foot">MADE TO BE REMEMBERED ✦</span></div></main>;
}
