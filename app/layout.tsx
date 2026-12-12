import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Loopback — Your interview journal",
  description: "Track every interview, keep your next step in sight, and share first-hand hiring experiences. A candidate-owned project for more accountable hiring.",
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
