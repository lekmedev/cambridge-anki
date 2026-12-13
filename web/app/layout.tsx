import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cambridge → Anki",
  description: "Tạo bộ thẻ Anki từ Cambridge Dictionary",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
