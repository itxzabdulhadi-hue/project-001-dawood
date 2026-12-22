"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Product } from "@/lib/products";

export type CartItem = { productId: string; quantity: number };
type CartContextType = {
  items: CartItem[];
  addItem: (product: Product, quantity?: number) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  count: number;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("3meem-cart");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setItems(parsed.filter((item) => typeof item.productId === "string" && Number.isInteger(item.quantity) && item.quantity > 0));
      }
    } catch { /* Ignore invalid saved cart. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem("3meem-cart", JSON.stringify(items));
  }, [items, ready]);

  const addItem = (product: Product, quantity = 1) => {
    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) return current.map((item) => item.productId === product.id ? { ...item, quantity: Math.min(20, item.quantity + quantity) } : item);
      return [...current, { productId: product.id, quantity: Math.min(20, quantity) }];
    });
    setIsOpen(true);
  };
  const updateQuantity = (productId: string, quantity: number) => setItems((current) => quantity <= 0 ? current.filter((item) => item.productId !== productId) : current.map((item) => item.productId === productId ? { ...item, quantity: Math.min(20, quantity) } : item));
  const removeItem = (productId: string) => setItems((current) => current.filter((item) => item.productId !== productId));
  const clearCart = () => setItems([]);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return <CartContext.Provider value={{ items, addItem, updateQuantity, removeItem, clearCart, isOpen, setIsOpen, count }}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}
