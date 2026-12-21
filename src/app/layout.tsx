import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ارکیده — مرکز تخصصی پوست، مو و لیزر",
  description: "ارکیده، مرکز تخصصی پوست، مو و لیزر",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
