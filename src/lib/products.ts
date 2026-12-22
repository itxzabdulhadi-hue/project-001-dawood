export type Product = {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  size: string;
  image: string;
  category: string;
  badge?: string;
  description: string;
  notes: { top: string; heart: string; base: string };
};

export const products: Product[] = [
  {
    id: "mishkat-signature",
    name: "Mishkat",
    subtitle: "The Signature Scent",
    price: 3000,
    size: "100 ml / 3.4 fl oz",
    image: "/images/mishkat-photo.jpg",
    category: "Floral Amber",
    badge: "BESTSELLER",
    description: "A luminous expression of warmth and wonder. Mishkat opens with a gentle spark of citrus, blooms into velvety florals, and settles into an unforgettable embrace of amber and musk. Made to feel like a memory worth keeping.",
    notes: { top: "Bergamot, Saffron", heart: "Jasmine, Rose", base: "Amber, White Musk" },
  },
];

/* Prices are in Pakistani Rupees (PKR). */
export const FREE_SHIPPING_THRESHOLD = 3000;
export const SHIPPING_FEE = 250;

export function getProduct(id: string) {
  return products.find((product) => product.id === id);
}

export function formatPrice(amount: number) {
  return `PKR ${Math.round(amount).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

/* Orders are confirmed on WhatsApp. wa.me needs the international
   format without the leading 0: 03245967221 -> 923245967221. */
export const WHATSAPP_NUMBER = "923245967221";

/* JazzCash account customers pay into (displayed in local format). */
export const JAZZCASH_NUMBER = "03245967221";

export function whatsappLink(message: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
