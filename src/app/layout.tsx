import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { CapacitorBridge } from "@/components/CapacitorBridge";

export const metadata: Metadata = {
  title: "SHIV — Personal AI Study & Productivity OS",
  description:
    "Private AI Study Manager for 4CSE4 college academics, DSA in Java, LeetCode, CodeChef, Python & FastAPI.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SHIV",
  },
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen overflow-x-hidden antialiased">
        <ThemeProvider>
          <CapacitorBridge />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
