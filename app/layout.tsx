import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Loopback · Recruiter, interviewer and manager reviews",
  description:
    "Find out who follows up and how managers treat their teams. Share a hiring experience and track your interviews.",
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
      <body className="antialiased">
        {children}
        <footer className="site-footer">
          <span>Loopback · An independent, non-commercial project</span>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </footer>
        <script src="/signup.js" defer />
      </body>
    </html>
  );
}
