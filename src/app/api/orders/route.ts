import { NextResponse } from "next/server";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FEE, getProduct } from "@/lib/products";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const fields = ["firstName", "lastName", "email", "address", "city", "state", "postalCode", "country"] as const;
    for (const field of fields) {
      if (typeof body[field] !== "string" || !body[field].trim() || body[field].trim().length > 255) return NextResponse.json({ error: `Please provide a valid ${field}.` }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return NextResponse.json({ error: "Please provide a valid email address." }, { status: 400 });
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) return NextResponse.json({ error: "Your bag is empty or invalid." }, { status: 400 });
    const lines = (body.items as unknown[]).map((item: unknown) => {
      if (!item || typeof item !== "object") return null;
      const candidate = item as { productId?: unknown; quantity?: unknown };
      const product = typeof candidate.productId === "string" ? getProduct(candidate.productId) : undefined;
      if (!product || !Number.isInteger(candidate.quantity) || Number(candidate.quantity) < 1 || Number(candidate.quantity) > 20) return null;
      return { product, quantity: Number(candidate.quantity) };
    });
    if (lines.some((line) => !line)) return NextResponse.json({ error: "One or more items are invalid." }, { status: 400 });
    const validLines = lines as { product: NonNullable<ReturnType<typeof getProduct>>; quantity: number }[];
    const subtotal = validLines.reduce((total, line) => total + line.product.price * line.quantity, 0);
    const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx.insert(orders).values({ firstName: body.firstName.trim(), lastName: body.lastName.trim(), email: body.email.trim(), phone: typeof body.phone === "string" ? body.phone.trim().slice(0, 60) : null, address: body.address.trim(), apartment: typeof body.apartment === "string" ? body.apartment.trim().slice(0, 255) : null, city: body.city.trim(), state: body.state.trim(), postalCode: body.postalCode.trim(), country: body.country.trim(), subtotal, shipping, total: subtotal + shipping, status: "placed" }).returning({ id: orders.id });
      await tx.insert(orderItems).values(validLines.map((line) => ({ orderId: order.id, productId: line.product.id, productName: line.product.name, quantity: line.quantity, unitPrice: line.product.price })));
      return order.id;
    });
    return NextResponse.json({ orderId });
  } catch (error) {
    console.error("Order creation failed:", error);
    return NextResponse.json({ error: "We couldn't place your order. Please try again." }, { status: 500 });
  }
}
