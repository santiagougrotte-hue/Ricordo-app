import type { Metadata, Viewport } from "next";
import { Gloock, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { PwaRegister } from "@/components/PwaRegister";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const gloock = Gloock({ subsets: ["latin"], weight: "400", variable: "--font-gloock", display: "swap" });

export const metadata: Metadata = {
  title: "Ricordo Pasta — Sistema de Gestión",
  description: "Gestión artesanal de pasta: ventas, producción, stock y finanzas.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Ricordo",
  },
};

export const viewport: Viewport = {
  themeColor: "#f5f5f4",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" data-theme="light" className={`h-full ${inter.variable} ${gloock.variable}`} suppressHydrationWarning>
      <body className="h-full min-h-screen bg-bg text-text antialiased">
        <PwaRegister />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
