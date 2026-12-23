import type { Metadata } from "next";
import "./globals.css";
import { siteKeywords, siteName, siteUrl } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Campbell Tech Services Ltd | Building & Construction", template: "%s | Campbell Tech Services Ltd" },
  description: "Campbell Tech Services Ltd building and construction website.",
  applicationName: siteName, keywords: siteKeywords, alternates: { canonical: "/" },
  icons: { icon: "/campbell-logo.png?v=20261223" },
  openGraph: { type: "website", siteName, title: "Campbell Tech Services Ltd", images: ["/campbell-hero.jpeg"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{const saved=localStorage.getItem("campbell-color-scheme");const systemDark=window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.dataset.theme=saved||(systemDark?"dark":"light")}catch{}` }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
