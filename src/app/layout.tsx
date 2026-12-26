import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { GrainOverlay } from "@/components/GrainOverlay";
import { FloatingScanButton } from "@/components/FloatingScanButton";
import { BottomNav } from "@/components/BottomNav";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CookieBanner } from "@/components/CookieBanner";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";

const geist = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist",
  display: "swap",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://nutriscan-theta.vercel.app"),
  title: "NutriScan — Scan. Understand. Choose better.",
  description: "Scan any packaged food and get an instant, India-specific health verdict.",
  openGraph: {
    type: "website",
    siteName: "NutriScan",
    title: "NutriScan — Scan. Understand. Choose better.",
    description: "Scan any packaged food and get an instant, India-specific health verdict.",
    url: "https://nutriscan-theta.vercel.app",
    images: [{ url: "/logo.png", width: 1024, height: 1024, alt: "BIO-YOU NutriScan logo" }],
  },
  twitter: {
    card: "summary",
    title: "NutriScan — Scan. Understand. Choose better.",
    description: "Scan any packaged food and get an instant, India-specific health verdict.",
    images: ["/logo.png"],
  },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/logo.png", sizes: "1024x1024", type: "image/png" },
    ],
    apple: "/logo.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#f7f5ee",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
  // Do not disable pinch-to-zoom: users must be able to enlarge health information.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://www.googletagmanager.com" />
        <link rel="preconnect" href="https://www.google-analytics.com" />
      </head>
      <body>
        <Providers>
          <ErrorBoundary>
            <GrainOverlay />
            {children}
            <ServiceWorkerRegister />
            <CookieBanner />
          </ErrorBoundary>
          <FloatingScanButton />
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}
