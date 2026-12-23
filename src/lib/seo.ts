import { publicSiteUrl } from "@/lib/surface-urls";
export const siteName = "Campbell Tech Services Ltd";
export const siteUrl = publicSiteUrl.replace(/\/$/, "");
export const siteKeywords = ["Campbell Tech Services Ltd", "building contractor", "construction"];
export const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");
