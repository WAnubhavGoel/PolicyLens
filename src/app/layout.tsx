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
  title: "PolicyLens — Compare Insurance Simply",
  description:
    "Pick Health, Term Life, or Motor insurance, answer a short questionnaire, compare plans, and ask questions with document citations.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Suspense
          fallback={
            <header className="h-[72px] border-b-2 border-foreground bg-surface" />
          }
        >
          <NavBar />
        </Suspense>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-foreground/15 px-6 py-4 text-center text-xs text-muted">
          Preliminary screening only. Confirm terms, price and acceptance with
          the insurer.
        </footer>
      </body>
    </html>
  );
}
