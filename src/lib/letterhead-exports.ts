import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  Document as WordDocument,
  Footer,
  Header,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalPositionRelativeFrom,
  VerticalAlign,
  WidthType,
} from "docx";
const documentFooterText = "Campbell Tech Services Ltd · Confirm company, tax, currency, and legal details before external use.";
import { parseLetterHtml, type LetterTextRun, type LetterTextAlignment } from "@/lib/letter-rich-text";

export type LetterheadFormat = "docx" | "pdf";
export type LetterheadCompany = { name: string; address: string; email: string; phone: string; taxInformation: string };

const companyLogoBytes = () => readFileSync(path.join(process.cwd(), "public", "campbell-logo.png"));
const companyDetails = (company: LetterheadCompany) => [company.address, [company.email, company.phone].filter(Boolean).join(" | "), company.taxInformation].filter(Boolean);

function wordHeader(company: LetterheadCompany) {
  const brandName = [
    new Paragraph({ children: [new TextRun({ text: "CAMPBELL Tech Services Ltd", font: "Arial Black", bold: true, size: 32, color: "002050" })], spacing: { after: 160 } }),
    ...companyDetails(company).map((text) => new Paragraph({ children: [new TextRun({ text, size: 18, color: "68716C" })], spacing: { after: 160 } })),
  ];
  const left = new TableCell({
    verticalAlign: VerticalAlign.CENTER,
    width: { size: 68, type: WidthType.PERCENTAGE },
    children: brandName,
  });
  const logo = new TableCell({
    verticalAlign: VerticalAlign.CENTER,
    width: { size: 32, type: WidthType.PERCENTAGE },
      children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ type: "png", data: Uint8Array.from(companyLogoBytes()).buffer as ArrayBuffer, transformation: { width: 150, height: 100 } })] })],
  });
  return new Table({
    rows: [new TableRow({ children: [left, logo] })],
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: { style: "none", size: 0, color: "FFFFFF" }, bottom: { style: "none", size: 0, color: "FFFFFF" }, left: { style: "none", size: 0, color: "FFFFFF" }, right: { style: "none", size: 0, color: "FFFFFF" }, insideHorizontal: { style: "none", size: 0, color: "FFFFFF" }, insideVertical: { style: "none", size: 0, color: "FFFFFF" } },
  });
}

const wordAlignment = (alignment: LetterTextAlignment) => ({ left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }[alignment]);
const textRunFont = (run: LetterTextRun) => ({
  text: run.text,
  bold: run.bold,
  italics: run.italic,
  underline: run.underline ? {} : undefined,
  font: run.fontFamily,
  size: run.fontSize ? Math.round(run.fontSize * 2) : undefined,
  color: run.color?.replace(/^#/, "").toUpperCase(),
});

async function createWord(content: string, company: LetterheadCompany, paper: LetterPaper) {
  const formatted = parseLetterHtml(content);
  
  const body = formatted.length
    ? formatted.map((paragraph) => new Paragraph({
        alignment: wordAlignment(paragraph.alignment),
        indent: paragraph.indent ? { left: Math.round(paragraph.indent * 20) } : undefined,
        children: paragraph.runs.length ? paragraph.runs.map((run) => run.imageData
          ? new ImageRun({ type: run.imageData.startsWith("data:image/png") ? "png" : run.imageData.startsWith("data:image/gif") ? "gif" : "jpg", data: Buffer.from(run.imageData.split(",")[1], "base64"), transformation: { width: run.imageWidth ?? 300, height: run.imageHeight ?? 150 } })
          : new TextRun(textRunFont(run))) : [new TextRun(" ")],
        spacing: { after: 140, line: 300 },
      }))
    : Array.from({ length: 22 }, () => new Paragraph({ text: " ", spacing: { after: 220 } }));
  const footer = new Footer({ children: [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ children: [
      new TableCell({ columnSpan: 2, children: [new Paragraph({ children: [new TextRun({ text: documentFooterText, size: 13, color: "68716C" })] })] }),
    ] })],
    borders: { top: { style: "single", size: 4, color: "E4E8E4" }, bottom: { style: "none", size: 0, color: "FFFFFF" }, left: { style: "none", size: 0, color: "FFFFFF" }, right: { style: "none", size: 0, color: "FFFFFF" }, insideHorizontal: { style: "none", size: 0, color: "FFFFFF" }, insideVertical: { style: "none", size: 0, color: "FFFFFF" } },
  })] });
  const watermark = new Paragraph({ children: [new ImageRun({ type: "png", data: Uint8Array.from(readFileSync(path.join(process.cwd(), "public", "campbell-watermark.png"))).buffer as ArrayBuffer, transformation: { width: 520, height: 347 }, floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 1302000 }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 4458000 }, behindDocument: true, allowOverlap: true, wrap: { type: TextWrappingType.NONE } } })] });
  const header = new Header({ children: [wordHeader(company), new Paragraph({ border: { bottom: { color: "D5DCD6", space: 1, style: "single", size: 6 } } }), watermark] });
  const size = paper === "LETTER" ? { width: 12240, height: 15840 } : paper === "A2" ? { width: 23811, height: 33676 } : { width: 11906, height: 16838 };
  return Packer.toBuffer(new WordDocument({ sections: [{ properties: { page: { size } }, headers: { default: header }, footers: { default: footer }, children: body }] }));
}

function pdfFont(run: LetterTextRun) {
  const family = (run.fontFamily ?? "").toLowerCase();
  const style = `${run.bold ? "bold" : ""}${run.italic ? "italic" : ""}`;
  if (/times|georgia|cambria/.test(family)) {
    if (style === "bolditalic") return "Times-BoldItalic";
    if (style === "bold") return "Times-Bold";
    if (style === "italic") return "Times-Italic";
    return "Times-Roman";
  }
  if (/courier|consolas|monospace/.test(family)) {
    if (style === "bolditalic") return "Courier-BoldOblique";
    if (style === "bold") return "Courier-Bold";
    if (style === "italic") return "Courier-Oblique";
    return "Courier";
  }
  if (style === "bolditalic") return "Helvetica-BoldOblique";
  if (style === "bold") return "Helvetica-Bold";
  if (style === "italic") return "Helvetica-Oblique";
  return "Helvetica";
}

export type LetterPaper = "A4" | "A2" | "LETTER";
async function createPdf(content: string, company: LetterheadCompany, paper: LetterPaper) {
  
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: paper, margins: { top: 125, bottom: 74, left: 48, right: 48 }, bufferPages: true, info: { Title: "Letter", Author: company.name } });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);

    const left = 48;
    const right = pdf.page.width - 48;
    const bodyStart = 125;
    const drawContinuationHeader = () => {
      const savedX = pdf.x;
      const savedY = pdf.y;
      pdf.save();
      pdf.fillColor("#002050").font("Helvetica-Bold").fontSize(16).text("CAMPBELL Tech Services Ltd", left, 34, { width: 330, lineBreak: false });
      pdf.image(companyLogoBytes(), right - 112.5, 22, { width: 112.5, height: 75 });
      pdf.font("Helvetica").fontSize(9).fillColor("#68716c");
      let detailY = 63;
      for (const detail of companyDetails(company)) {
        pdf.text(detail, left, detailY, { width: 320, lineGap: 1 });
        detailY = pdf.y + 9;
      }
      const ruleY = Math.max(detailY - 3, 103);
      pdf.save().strokeColor("#d5dcd6").lineWidth(0.8).moveTo(left, ruleY).lineTo(right, ruleY).stroke().restore();
      pdf.restore();
      pdf.x = savedX;
      pdf.y = savedY;
    };
    const watermark = readFileSync(path.join(process.cwd(), "public", "campbell-watermark.png"));
    const drawWatermark = () => {
      const width = Math.min(463, pdf.page.width * 0.8);
      pdf.save().image(watermark, (pdf.page.width - width) / 2, (pdf.page.height - width * 347 / 520) / 2, { width }).restore();
    };
    drawWatermark();
    pdf.on("pageAdded", drawWatermark);
    const drawFooter = (page: number, total: number) => {
      const savedX = pdf.x;
      const savedY = pdf.y;
      const bottomMargin = pdf.page.margins.bottom;
      const footerY = pdf.page.height - 65;
      pdf.page.margins.bottom = 0;
      pdf.save();
      pdf.save().strokeColor("#e4e8e4").lineWidth(0.6).moveTo(left, footerY).lineTo(right, footerY).stroke().restore();
      pdf.fillColor("#68716c");
      pdf.font("Helvetica").fontSize(7).text(documentFooterText.replaceAll(" · ", " | "), left, footerY + 34, { width: right - left, height: 18, lineBreak: false });
      pdf.font("Helvetica").fontSize(8).text(`Page ${page} of ${total}`, left, pdf.page.height - 12, { width: right - left, align: "center", lineBreak: false });
      pdf.restore();
      pdf.page.margins.bottom = bottomMargin;
      pdf.x = savedX;
      pdf.y = savedY;
    };
    pdf.y = bodyStart;
    const paragraphs = parseLetterHtml(content);
    const body = paragraphs.length ? paragraphs : Array.from({ length: 22 }, () => ({ runs: [], alignment: "left" as const, indent: 0 }));
    const availableHeight = pdf.page.height - bodyStart - 74;
    const estimatedHeight = body.reduce((total, paragraph) => {
      const indent = paragraph.indent ?? 0;
      const runs = paragraph.runs.length ? paragraph.runs : [{ text: " " }];
      const height = runs.reduce((sum, run) => {
        if (run.imageData) return sum + Math.min(run.imageHeight ?? 150, 260) + 6;
        const fontSize = run.fontSize ?? 11;
        pdf.font(pdfFont(run)).fontSize(fontSize);
        return sum + pdf.heightOfString(run.text, { width: right - left - indent, lineGap: 2 });
      }, 0);
      return total + height + 2;
    }, 0);
    const bodyScale = estimatedHeight > availableHeight
      ? Math.max(0.76, availableHeight / estimatedHeight)
      : 1;
    for (const paragraph of body) {
      const runs = paragraph.runs.length ? paragraph.runs : [{ text: " " }];
      runs.forEach((run, index) => {
        if (run.imageData) {
          const imageWidth = Math.min(run.imageWidth ?? 300, right - left);
          const imageHeight = Math.min(run.imageHeight ?? 200, 260);
          pdf.image(Buffer.from(run.imageData.split(",")[1], "base64"), left, pdf.y, { fit: [imageWidth, imageHeight] });
          pdf.y += imageHeight + 5;
          return;
        }
        pdf.font(pdfFont(run)).fontSize(Math.max(8, (run.fontSize ?? 11) * bodyScale)).fillColor(run.color ?? "#202a27");
        const indent = paragraph.indent ?? 0;
        pdf.text(run.text, left + indent, pdf.y, { width: right - left - indent, lineGap: 2 * bodyScale, continued: index < runs.length - 1, align: paragraph.alignment });
      });
      pdf.moveDown(0.1 * bodyScale);
    }
    const pages = pdf.bufferedPageRange();
    for (let page = 0; page < pages.count; page += 1) {
      pdf.switchToPage(pages.start + page);
      drawContinuationHeader();
      drawFooter(page + 1, pages.count);
    }
    pdf.end();
  });
}

export function buildLetterheadExport(content: string, format: LetterheadFormat, company: LetterheadCompany, paper: LetterPaper = "A4") {
  if (format === "docx") return createWord(content, company, paper);
  return createPdf(content, company, paper);
}

