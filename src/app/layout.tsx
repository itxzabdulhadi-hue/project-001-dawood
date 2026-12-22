import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/components/cart-provider";
import { SiteShell } from "@/components/site-shell";
import "@fontsource/league-spartan/800.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "3MEEMS — Mishkat",
  description: "Scroll through the making of Mishkat: rose, black tea, bergamot, cassia, amber and cardamom blended into a golden essence and bottled in the signature red 3MEEMS flacon.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><head>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link rel="preconnect" href="https://images.higgs.ai" />
    <link href="https://fonts.googleapis.com/css2?family=Marcellus&display=swap" rel="stylesheet" />
    <link rel="icon" href="/images/logo-meem.png" />
  </head><body><CartProvider><SiteShell>{children}</SiteShell></CartProvider></body></html>;
}
