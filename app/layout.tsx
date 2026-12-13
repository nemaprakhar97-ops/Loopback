import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Loopback · Job tracker, recruiter and manager reviews",
  description: "Track applications, follow-ups and time by company. Compare job portals, read community reviews and prepare for interviews.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
