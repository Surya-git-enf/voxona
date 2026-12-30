import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { NavigationWave } from "@/components/NavigationWave";
import "./globals.css";

const inter = Inter({
  variable: "--font-ui-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-ui-serif",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-ui-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const SITE_URL = "https://voxona-five.vercel.app";
const OG_TITLE = "Voxona — AI voice lab for Sarvam AI";
const OG_DESCRIPTION =
  "Two voices. Eleven Indian languages. Listen closely, pick what sounds human, and keep studio-clear audio.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Voxona — An AI Voice Lab",
    template: "%s | Voxona",
  },
  description: OG_DESCRIPTION,
  applicationName: "Voxona",
  keywords: [
    "Voxona",
    "AI voice lab",
    "Sarvam AI",
    "Bulbul v4 Pro",
    "Indian text to speech",
    "TTS comparison",
    "Hindi Telugu Tamil voice AI",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Voxona",
    locale: "en_IN",
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    images: [
      {
        url: `${SITE_URL}/og-landscape.jpg`,
        secureUrl: `${SITE_URL}/og-landscape.jpg`,
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "Voxona — AI voice lab for Sarvam AI",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    images: [
      {
        url: `${SITE_URL}/og-landscape.jpg`,
        width: 1200,
        height: 630,
        alt: "Voxona — AI voice lab for Sarvam AI",
      },
    ],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg)] text-[var(--ink)] font-sans selection:bg-[var(--accent-soft)] selection:text-[var(--accent)]">
        <NavigationWave />
        {children}
      </body>
    </html>
  );
}
