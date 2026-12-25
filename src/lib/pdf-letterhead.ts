import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import path from "node:path";

type PdfDocument = InstanceType<typeof PDFDocument>;

export type PdfLetterheadCompany = {
  name?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  taxInformation?: string | null;
};

const documentFooterText = "Campbell Tech Services Ltd | Confirm company, tax, currency, and legal details before external use.";
const companyLogo = () => readFileSync(path.join(process.cwd(), "public", "campbell-logo.png"));
const watermark = () => readFileSync(path.join(process.cwd(), "public", "campbell-watermark.png"));

export function drawPdfLetterhead(pdf: PdfDocument, company: PdfLetterheadCompany) {
  const left = 48;
  const right = pdf.page.width - 48;
  const savedX = pdf.x;
  const savedY = pdf.y;
  pdf.save();
  pdf.fillColor("#002050").font("Helvetica-Bold").fontSize(16)
    .text("CAMPBELL Tech Services Ltd", left, 34, { width: 330, lineBreak: false });
  pdf.image(companyLogo(), right - 150, 20, { width: 150, height: 100 });
  pdf.font("Helvetica").fontSize(9).fillColor("#68716c");
  const contact = [company.email, company.phone].filter(Boolean).join(" | ");
  const details = [company.address, contact, company.taxInformation].filter((value): value is string => Boolean(value));
  let detailY = 63;
  for (const detail of details) {
    pdf.text(detail, left, detailY, { width: 320, lineGap: 1 });
    detailY = pdf.y + 9;
  }
  const ruleY = Math.max(detailY - 3, 112);
  pdf.save().strokeColor("#d5dcd6").lineWidth(0.8).moveTo(left, ruleY).lineTo(right, ruleY).stroke().restore();
  pdf.restore();
  pdf.x = savedX;
  pdf.y = savedY;
  return ruleY + 22;
}

export function drawPdfWatermark(pdf: PdfDocument) {
  const width = 520;
  const savedX = pdf.x;
  const savedY = pdf.y;
  pdf.image(watermark(), (pdf.page.width - width) / 2, (pdf.page.height - width * 347 / 520) / 2, { width });
  pdf.x = savedX;
  pdf.y = savedY;
}

export function drawPdfLetterheadFooter(pdf: PdfDocument, page: number, total: number) {
  const left = 48;
  const right = pdf.page.width - 48;
  const savedX = pdf.x;
  const savedY = pdf.y;
  const bottomMargin = pdf.page.margins.bottom;
  const footerY = pdf.page.height - 65;
  pdf.page.margins.bottom = 0;
  pdf.save();
  pdf.strokeColor("#e4e8e4").lineWidth(0.6).moveTo(left, footerY).lineTo(right, footerY).stroke();
  pdf.fillColor("#68716c").font("Helvetica").fontSize(7)
    .text(documentFooterText, left, footerY + 34, { width: right - left, height: 18, lineBreak: false });
  pdf.font("Helvetica").fontSize(8)
    .text(`Page ${page} of ${total}`, left, pdf.page.height - 12, { width: right - left, align: "center", lineBreak: false });
  pdf.restore();
  pdf.page.margins.bottom = bottomMargin;
  pdf.x = savedX;
  pdf.y = savedY;
}

