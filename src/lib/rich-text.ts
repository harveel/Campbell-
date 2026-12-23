const richTags = new Set(["p", "div", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote", "span", "font", "img"]);

export function sanitizeRichTextHtml(value: string) {
  const withoutActiveContent = value.replace(/<(script|style|iframe|object|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  return withoutActiveContent.replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi, (tag, rawName: string, attributes: string) => {
    const name = rawName.toLowerCase();
    if (!richTags.has(name)) return "";
    const closing = tag.startsWith("</");
    if (name === "br") return "<br>";
    if (name === "font" && closing) return "</span>";
    if (closing) return `</${name}>`;
    if (name === "img") {
      const src = attributes.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2] ?? "";
      const alt = attributes.match(/\balt\s*=\s*(["'])(.*?)\1/i)?.[2] ?? "";
      if (src.length > 2_800_000 || !/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(src)) return "";
      return `<img src="${src}" alt="${alt.replace(/["<>]/g, "")}" style="max-width:100%;height:auto">`;
    }
    if (name === "span" || name === "p" || name === "div" || name === "font") {
      const rawStyle = attributes.match(/\bstyle\s*=\s*(["'])(.*?)\1/i)?.[2] ?? "";
      const font = (rawStyle.match(/font-family\s*:\s*(Arial|Georgia|Tahoma|Verdana|Times New Roman)/i)?.[1] ?? attributes.match(/\bface\s*=\s*(["'])(Arial|Georgia|Tahoma|Verdana|Times New Roman)\1/i)?.[2]);
      const size = rawStyle.match(/font-size\s*:\s*(\d{1,2}px)/i)?.[1] ?? ({ "1": "10px", "2": "10px", "3": "12px", "4": "14px", "5": "16px", "6": "18px", "7": "24px" } as Record<string, string>)[attributes.match(/\bsize\s*=\s*["']?(\d)/i)?.[1] ?? ""];
      const color = rawStyle.match(/color\s*:\s*(#[0-9a-f]{6})/i)?.[1] ?? attributes.match(/\bcolor\s*=\s*(["'])(#[0-9a-f]{6})\1/i)?.[2];
      const align = rawStyle.match(/text-align\s*:\s*(left|center|right|justify)/i)?.[1];
      const styles = [font && `font-family:${font}`, size && `font-size:${size}`, color && `color:${color}`, align && `text-align:${align}`].filter(Boolean);
      const safeName = name === "font" ? "span" : name;
      return styles.length ? `<${safeName} style="${styles.join(";")}">` : `<${safeName}>`;
    }
    return `<${name}>`;
  }).replace(/\u0000/g, "").trim();
}

export function richTextToPlain(value: string) {
  return value
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, "$1")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(p|div|li|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function richTextImages(value: string) {
  return [...value.matchAll(/<img\b[^>]*\bsrc="data:image\/(png|jpeg);base64,([a-z0-9+/=]+)"[^>]*>/gi)].map((match) => ({ type: match[1].toLowerCase() as "png" | "jpeg", data: Buffer.from(match[2], "base64") }));
}
