import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Feel, MotionPrefs } from "@/components/Feel";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  title: "CopyBet: bet like the best",
  description:
    "Follow the best sports bettors on Polymarket and see every bet they place. Real-money records, wins and losses.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CopyBet", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml", media: "(prefers-color-scheme: light)" },
      { url: "/icon-dark.svg", type: "image/svg+xml", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6ff" },
    { media: "(prefers-color-scheme: dark)", color: "#111114" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">
        <Feel />
        <MotionPrefs>{children}</MotionPrefs>
        {/* Vercel Web Analytics: page views by country, page, referrer and device. No cookies. */}
        <Analytics />
      </body>
    </html>
  );
}
