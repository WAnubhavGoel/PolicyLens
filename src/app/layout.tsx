import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { NavBar } from "@/components/nav-bar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PolicyLens — India Health, Term Life & Motor Screening",
  description:
    "Preliminary screening and source-linked clause comparison for Indian private Health, Term Life, and Motor insurance policies.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <div
          role="note"
          className="border-b-2 border-foreground bg-accent-amber px-4 py-2 text-center text-sm font-bold"
        >
          Preliminary screening only. Confirm terms, price and acceptance with
          the insurer.
        </div>
        <Suspense
          fallback={
            <header className="h-[68px] border-b-2 border-foreground bg-surface" />
          }
        >
          <NavBar />
        </Suspense>
        <div className="flex-1">{children}</div>
      </body>
    </html>
  );
}
