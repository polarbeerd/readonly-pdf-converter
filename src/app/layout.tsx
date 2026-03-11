import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PDF Read-Only Remover",
  description:
    "Remove read-only restrictions from PDF form fields. Free, private, runs entirely in your browser.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} font-sans bg-gray-50 min-h-screen antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
