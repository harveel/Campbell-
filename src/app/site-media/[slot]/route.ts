import { getWebsiteContent } from "@/lib/company-profile";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ slot: string }> }) {
  const { slot } = await params;
  if (slot !== "logo" && slot !== "hero") return new Response(null, { status: 404 });
  const content = await getWebsiteContent();
  const data = slot === "logo" ? content?.logoData : content?.heroData;
  if (!data?.startsWith("data:image/webp;base64,")) return new Response(null, { status: 404 });
  return new Response(Uint8Array.from(Buffer.from(data.split(",")[1], "base64")), { headers: { "Content-Type": "image/webp", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
