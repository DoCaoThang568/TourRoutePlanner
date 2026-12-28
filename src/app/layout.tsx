import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tour Route Planner — Lập lịch trình du lịch thông minh",
  description:
    "Ứng dụng web lập lịch trình du lịch nhiều ngày tại Việt Nam với bản đồ Vector MapLibre, định tuyến xe máy Valhalla, tối ưu TSP Held-Karp & Or-opt, AI gợi ý lịch trình và xuất QR Google Maps.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable} suppressHydrationWarning>
      <body className="antialiased">{children}</body>
    </html>
  );
}
