import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl, changeFrequency: "weekly", priority: 1 }, { url: siteUrl + "/portfolio", changeFrequency: "weekly", priority: 0.7 }];
}
