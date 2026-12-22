"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, LockKeyhole, ShoppingBag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useCart } from "@/components/cart-provider";
import { FREE_SHIPPING_THRESHOLD, JAZZCASH_NUMBER, SHIPPING_FEE, formatPrice, getProduct, whatsappLink } from "@/lib/products";

export default function CheckoutPage() {
  const { items } = useCart();
  const [error, setError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "jazzcash">("cod");
  const [screenshotName, setScreenshotName] = useState("");
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const lines = items.map((item) => ({ ...item, product: getProduct(item.productId) })).filter((item) => item.product != null);
  const subtotal = lines.reduce((total, line) => total + line.product!.price * line.quantity, 0);
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;

  // Checkout hands off to WhatsApp: the filled-in customer details,
  // address, items and totals are sent as one ready-to-send message
  // to the store number (03245967221).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lines.length) return;
    setError("");
    const info: Record<string, string> = {};
    new FormData(event.currentTarget).forEach((value, key) => { info[key] = String(value); });
    const name = `${info.firstName ?? ""} ${info.lastName ?? ""}`.trim();
    const address = [info.address, info.apartment, [info.city, info.state, info.postalCode].filter(Boolean).join(" "), info.country].filter(Boolean).join("\n");
    const orderLines = lines.map((line) => `- ${line.product!.name} (${line.product!.subtitle}) x${line.quantity} — ${formatPrice(line.product!.price * line.quantity)}`).join("\n");
    const sentAt = info.sentAt ? new Date(info.sentAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
    const paymentLines = paymentMethod === "jazzcash" ? [
      "",
      "Payment: JazzCash (paid in advance)",
      `JazzCash number paid: ${JAZZCASH_NUMBER}`,
      `Transaction ID: ${info.transactionId ?? ""}`,
      `Sender account name: ${info.payerName ?? ""}`,
      `Sender account number: ${info.payerNumber ?? ""}`,
      `Payment sent at: ${sentAt}`,
      screenshotName ? `Payment screenshot: ${screenshotName} (attached in this chat)` : "Payment screenshot: attached in this chat",
    ] : ["", "Payment: Cash on delivery"];
    const message = [
      "New order — 3MEEMS",
      "",
      "Customer details:",
      `Name: ${name}`,
      `Email: ${info.email ?? ""}`,
      `Phone: ${info.phone || "—"}`,
      "",
      "Delivery address:",
      address,
      "",
      "Order:",
      orderLines,
      "",
      `Subtotal: ${formatPrice(subtotal)}`,
      `Shipping: ${shipping === 0 ? "Complimentary" : formatPrice(shipping)}`,
      `Total: ${formatPrice(subtotal + shipping)}`,
      ...paymentLines,
    ].join("\n");
    window.open(whatsappLink(message), "_blank", "noopener,noreferrer");
  }

  return <main className="checkout-page"><div className="checkout-heading section-container"><Link href="/shop" className="back-link"><ArrowLeft size={16} /> CONTINUE SHOPPING</Link><span className="eyebrow eyebrow-gold">A THOUGHTFUL FINAL STEP</span><h1>Checkout<span>.</span></h1><p>Almost yours. Let&apos;s get your fragrance on its way.</p></div>
    {lines.length === 0 ? <div className="checkout-empty"><ShoppingBag size={42} strokeWidth={1} /><h2>Your bag is empty.</h2><p>There&apos;s a fragrance waiting to find you.</p><Link href="/shop" className="button button-dark">EXPLORE THE COLLECTION <ArrowRight size={17} /></Link></div> : <div className="checkout-layout section-container"><form id="checkout-form" onSubmit={handleSubmit} className="checkout-form"><section><div className="form-section-heading"><span>01</span><h2>Contact information</h2></div><div className="form-grid"><label className="field full">Email address<input name="email" type="email" placeholder="you@example.com" required autoComplete="email" /></label><label className="field full">Phone number <span>(optional)</span><input name="phone" type="tel" placeholder="For delivery updates" autoComplete="tel" /></label></div></section><section><div className="form-section-heading"><span>02</span><h2>Shipping address</h2></div><div className="form-grid"><label className="field">First name<input name="firstName" placeholder="First name" required autoComplete="given-name" /></label><label className="field">Last name<input name="lastName" placeholder="Last name" required autoComplete="family-name" /></label><label className="field full">Street address<input name="address" placeholder="Street address" required autoComplete="street-address" /></label><label className="field full">Apartment, suite, etc. <span>(optional)</span><input name="apartment" placeholder="Apartment, suite, etc." /></label><label className="field">City<input name="city" placeholder="City" required autoComplete="address-level2" /></label><label className="field">State / Province<input name="state" placeholder="State or province" required autoComplete="address-level1" /></label><label className="field">ZIP / Postal code<input name="postalCode" placeholder="Postal code" required autoComplete="postal-code" /></label><label className="field">Country<input name="country" placeholder="Country" required autoComplete="country-name" /></label></div></section><section><div className="form-section-heading"><span>03</span><h2>Payment method</h2></div>
      <button type="button" className={`payment-option ${paymentMethod === "cod" ? "selected" : ""}`} onClick={() => setPaymentMethod("cod")}><span className="payment-radio"><span /></span><div><strong>Cash on delivery</strong><p>Pay when your order arrives. We&apos;ll email you the details.</p></div>{paymentMethod === "cod" && <Check size={18} />}</button>
      <button type="button" className={`payment-option ${paymentMethod === "jazzcash" ? "selected" : ""}`} onClick={() => setPaymentMethod("jazzcash")}><span className="payment-radio"><span /></span><div><strong>JazzCash</strong><p>Pay now to our JazzCash number, then submit your payment details below.</p></div>{paymentMethod === "jazzcash" && <Check size={18} />}</button>
      {paymentMethod === "jazzcash" && (
        <div className="jazzcash-box">
          <div className="jazzcash-head"><h3>Pay with JazzCash</h3><span>{formatPrice(subtotal + shipping)}</span></div>
          <div className="jazzcash-grid">
            <div className="jazzcash-qrwrap"><Image src="/images/jazzcash-qr.png" alt="JazzCash QR code for 3MEEMS payments" width={150} height={150} /><p>SCAN THE QR CODE</p></div>
            <div className="jazzcash-info">
              <p>Send <strong>{formatPrice(subtotal + shipping)}</strong> to our JazzCash number:</p>
              <p className="jazzcash-number">{JAZZCASH_NUMBER}</p>
              <p>After sending the payment, fill in the details below and place your order — we&apos;ll confirm everything on WhatsApp.</p>
            </div>
          </div>
          <div className="form-grid jazzcash-form">
            <label className="field">Transaction ID<input name="transactionId" placeholder="e.g. 1234567890" required /></label>
            <label className="field">Payment sent time<input name="sentAt" type="datetime-local" required /></label>
            <label className="field">Account name <span>(your JazzCash account name)</span><input name="payerName" placeholder="Full account name" required /></label>
            <label className="field">Account number <span>(your JazzCash number)</span><input name="payerNumber" type="tel" placeholder="03XX-XXXXXXX" required /></label>
            <label className="field full">Payment screenshot<input name="paymentScreenshot" type="file" accept="image/*" required onChange={(e) => { const f = e.target.files?.[0]; if (screenshotPreview) URL.revokeObjectURL(screenshotPreview); if (f) { setScreenshotName(f.name); setScreenshotPreview(URL.createObjectURL(f)); } else { setScreenshotName(""); setScreenshotPreview(null); } }} /></label>
            {screenshotPreview && (
              <div className="screenshot-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={screenshotPreview} alt="Payment screenshot preview" />
                <span>{screenshotName} — please also attach this screenshot in the WhatsApp chat.</span>
              </div>
            )}
            <p className="field-note">After placing your order on WhatsApp, attach the same payment screenshot in the chat so we can verify your payment.</p>
          </div>
        </div>
      )}
      </section>{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="button button-dark button-full place-order">PLACE ORDER ON WHATSAPP · {formatPrice(subtotal + shipping)} <ArrowRight size={17} /></button><p className="checkout-reassurance"><LockKeyhole size={14} /> You&apos;ll confirm your order on WhatsApp — your details are included in the message.</p></form><aside className="checkout-summary"><span className="eyebrow eyebrow-gold">YOUR ORDER</span><h2>The good things inside.</h2><div className="checkout-items">{lines.map((line) => <div className="checkout-item" key={line.productId}><div className="checkout-item-image"><Image src={line.product!.image} alt={line.product!.name} fill sizes="75px" style={{ objectFit: "cover" }} /><span>{line.quantity}</span></div><div><strong>{line.product!.name}</strong><small>EAU DE PARFUM · 100 ML</small></div><strong>{formatPrice(line.product!.price * line.quantity)}</strong></div>)}</div><div className="checkout-totals"><div><span>Subtotal</span><span>{formatPrice(subtotal)}</span></div><div><span>Shipping</span><span>{shipping === 0 ? "Complimentary" : formatPrice(shipping)}</span></div><div className="grand-total"><strong>Total</strong><strong>{formatPrice(subtotal + shipping)}</strong></div></div><div className="checkout-gift">✦ &nbsp; BEAUTIFULLY PACKAGED, READY TO GIFT</div></aside></div>}
  </main>;
}
