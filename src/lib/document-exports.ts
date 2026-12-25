import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document as WordDocument,
  Footer,
  Header,
  HeadingLevel,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextWrappingType,
  TextRun,
  VerticalPositionRelativeFrom,
  WidthType,
} from "docx";
import {
  documentStatus,
  documentTypeLabel,
  formatDocumentCurrency,
  receiptPaymentSummary,
  type ExportDocument,
  formatDocumentNumber,
  formatDocumentQuantity,
} from "@/lib/document-export-data";
import { richTextImages, richTextToPlain } from "@/lib/rich-text";
import { drawPdfLetterhead, drawPdfLetterheadFooter, drawPdfWatermark } from "@/lib/pdf-letterhead";

export type ExportFormat = "docx" | "xlsx" | "pdf";

const watermarkPath = path.join(process.cwd(), "public", "campbell-watermark.png");
const companyLogoPath = path.join(process.cwd(), "public", "campbell-logo.png");
const getWatermark = () => readFileSync(watermarkPath);
const getCompanyLogo = () => readFileSync(companyLogoPath);

function documentTitle(document: ExportDocument) {
  return `${documentTypeLabel(document.type)} ${document.number}`;
}

function documentTerms(document: ExportDocument) {
  return richTextToPlain(document.terms ?? document.company.documents?.terms ?? "");
}

function relatedDocumentLines(document: ExportDocument) {
  const lines: string[] = [];
  if (document.sourceDocument) lines.push(`${document.type === "INVOICE" ? "Quotation number" : "Invoice number"}: ${document.sourceDocument.number}`);
  if (document.type === "RECEIPT" && document.sourceDocument?.sourceDocument) lines.push(`Quotation number: ${document.sourceDocument.sourceDocument.number}`);
  if (document.derivedDocuments.length) lines.push(`Installment invoices: ${document.derivedDocuments.map((item) => item.number).join(", ")}`);
  if (document.payments.length) lines.push(`Payments received: ${document.payments.map((payment) => `${formatDocumentCurrency(payment.amount, document.currency)} via ${payment.method.replaceAll("_", " ")} · receipt ${payment.receipt.number}`).join("; ")}`);
  const receiptSummary = receiptPaymentSummary(document);
  if (receiptSummary) lines.push(`${receiptSummary.kind}; remaining invoice balance: ${formatDocumentCurrency(receiptSummary.remaining, document.currency)}`);
  return lines;
}

function wordCell(value: string, bold = false) {
  return new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: value, bold, size: 18 })] })] });
}

async function createWordDocument(document: ExportDocument) {
  const company = document.company.profile;
  const companyLogo = getCompanyLogo();
  const companyContact = [company?.email, company?.phone].filter((value): value is string => Boolean(value));
  const rows = [
    new TableRow({ children: ["Description", "Qty", `Unit price (${document.currency})`, `Discount (${document.currency})`, `Tax (${document.currency})`, `Total (${document.currency})`].map((value) => wordCell(value, true)) }),
    ...document.items.map((item) => new TableRow({ children: [
      wordCell(item.description),
      wordCell(formatDocumentQuantity(item.quantity, item.quantityUnit)),
      wordCell(formatDocumentCurrency(item.unitPrice, document.currency)),
      wordCell(formatDocumentCurrency(item.discount, document.currency)),
      wordCell(formatDocumentCurrency(item.taxAmount, document.currency)),
      wordCell(formatDocumentCurrency(item.total, document.currency)),
    ] })),
  ];
  const customerAndPrepared = new Table({
    rows: [new TableRow({ children: [
      new TableCell({
        width: { size: 68, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({ text: "Bill to", heading: HeadingLevel.HEADING_3, spacing: { before: 240, after: 80 } }),
          new Paragraph({ children: [new TextRun({ text: document.customer.company || document.customer.name, bold: true })] }),
          ...(document.customer.company && document.customer.name ? [new Paragraph(document.customer.name)] : []),
          ...([document.customer.address, document.customer.email, document.customer.phone].filter(Boolean).map((value) => new Paragraph(value!))),
        ],
      }),
      new TableCell({
        width: { size: 32, type: WidthType.PERCENTAGE },
        children: document.preparedBy ? [
          new Paragraph({ children: [new TextRun({ text: "Prepared by", bold: true })], spacing: { before: 240, after: 80 } }),
          new Paragraph(document.preparedBy),
        ] : [new Paragraph(" ")],
      }),
    ] })],
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    },
  });
  const section = [
    new Paragraph({ children: [new TextRun({ text: "CAMPBELL Tech Services Ltd", font: "Arial Black", bold: true, size: 32, color: "002050" })], spacing: { after: 20 } }),
    ...(company?.address ? [new Paragraph(company.address)] : []),
    ...(companyContact.length ? [new Paragraph(companyContact.join(" · "))] : []),
    ...(company?.taxInformation ? [new Paragraph(`Tax information: ${company.taxInformation}`)] : []),
    new Paragraph({ text: documentTypeLabel(document.type), heading: HeadingLevel.TITLE, spacing: { before: 280, after: 40 } }),
    new Paragraph({ children: [new TextRun({ text: document.number, size: 28 })], spacing: { after: 100 } }),
    new Paragraph({ children: [new TextRun({ text: `Status: ${documentStatus(document)}`, bold: true }), new TextRun(`    Currency: ${document.currency}    Date: ${document.createdAt.toLocaleDateString("en")}`)] }),
    customerAndPrepared,
    ...relatedDocumentLines(document).map((line) => new Paragraph(line)),
    ...(document.type === "QUOTATION" && richTextToPlain(document.quoteBody ?? "") ? [new Paragraph({ text: "Quotation details", heading: HeadingLevel.HEADING_3, spacing: { before: 240 } }), new Paragraph(richTextToPlain(document.quoteBody ?? ""))] : []),
    ...(document.type === "QUOTATION" ? richTextImages(document.quoteBody ?? "").map((image) => new Paragraph({ children: [new ImageRun({ type: image.type === "jpeg" ? "jpg" : "png", data: image.data.buffer.slice(image.data.byteOffset, image.data.byteOffset + image.data.byteLength) as ArrayBuffer, transformation: { width: 270, height: 165 } })] })) : []),
    new Paragraph({ text: "Items", heading: HeadingLevel.HEADING_3, spacing: { before: 260, after: 100 } }),
    new Table({
      rows,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        bottom: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        left: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        right: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "D4DAD5" },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "D4DAD5" },
      },
    }),
    new Paragraph({ text: `Subtotal: ${formatDocumentCurrency(document.subtotal, document.currency)}`, alignment: AlignmentType.RIGHT, spacing: { before: 200 } }),
    new Paragraph({ text: `Tax: ${formatDocumentCurrency(document.tax, document.currency)}`, alignment: AlignmentType.RIGHT }),
    new Paragraph({ children: [new TextRun({ text: `Total: ${formatDocumentCurrency(document.total, document.currency)}`, bold: true, size: 26 })], alignment: AlignmentType.RIGHT, spacing: { before: 80, after: 160 } }),
    ...(document.payment ? [new Paragraph(`Payment: ${formatDocumentCurrency(document.payment.amount, document.currency)} via ${document.payment.method.replaceAll("_", " ")} on ${document.payment.paidAt.toLocaleDateString("en")}`)] : []),
    ...(documentTerms(document) ? [new Paragraph({ text: "Terms", heading: HeadingLevel.HEADING_3, spacing: { before: 280 } }), new Paragraph(documentTerms(document))] : []),
    ...richTextImages(document.terms ?? "").map((image) => new Paragraph({ children: [new ImageRun({ type: image.type === "jpeg" ? "jpg" : "png", data: image.data.buffer.slice(image.data.byteOffset, image.data.byteOffset + image.data.byteLength) as ArrayBuffer, transformation: { width: 270, height: 165 } })] })),
    ...(document.company.documents?.footer ? [new Paragraph({ text: document.company.documents.footer, spacing: { before: 300 } })] : []),
    new Paragraph({ text: "Generated from the Campbell Tech Services Ltd staff portal. Confirm company, tax, currency, and legal details before external use.", spacing: { before: 300 } }),
  ];

  const watermark = getWatermark();
  const watermarkData = Uint8Array.from(watermark);
  const watermarkHeader = new Header({
    children: [
      new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ type: "png", data: companyLogo.buffer.slice(companyLogo.byteOffset, companyLogo.byteOffset + companyLogo.byteLength) as ArrayBuffer, transformation: { width: 70, height: 47 } })], border: { bottom: { style: BorderStyle.SINGLE, size: 14, color: "1018C8", space: 8 } } }),
      new Paragraph({ children: [new ImageRun({
      type: "png",
      data: watermarkData.buffer as ArrayBuffer,
      transformation: { width: 520, height: 347 },
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 1302000 },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 4458000 },
        behindDocument: true,
        allowOverlap: true,
        wrap: { type: TextWrappingType.NONE },
      },
      })] }),
    ],
  });
  const letterheadFooter = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Campbell Tech Services Ltd", color: "FFFFFF", size: 16 })], shading: { fill: "0913BC", color: "0913BC", type: "solid" }, border: { top: { style: BorderStyle.SINGLE, size: 10, color: "D71920", space: 4 } }, spacing: { before: 120, after: 120 } })] });
  return Packer.toBuffer(new WordDocument({ sections: [{ headers: { default: watermarkHeader, first: watermarkHeader }, footers: { default: letterheadFooter, first: letterheadFooter }, children: section }] }));
}

async function createSpreadsheet(document: ExportDocument) {
  const workbook = new ExcelJS.Workbook();
  const watermarkId = workbook.addImage({ base64: getWatermark().toString("base64"), extension: "png" });
  const companyLogoId = workbook.addImage({ base64: getCompanyLogo().toString("base64"), extension: "png" });
  workbook.creator = document.company.profile?.name ?? "Campbell Tech Services Ltd";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Document", { views: [{ state: "frozen", ySplit: 9 }] });
  sheet.columns = [
    { header: "Description", key: "description", width: 42 },
    { header: "Quantity", key: "quantity", width: 14 },
    { header: `Unit price (${document.currency})`, key: "unitPrice", width: 18 },
    { header: `Discount (${document.currency})`, key: "discount", width: 16 },
    { header: "Tax rate (%)", key: "taxRate", width: 15 },
    { header: `Tax amount (${document.currency})`, key: "taxAmount", width: 18 },
    { header: `Line total (${document.currency})`, key: "total", width: 18 },
  ];
  sheet.mergeCells("A1:E1");
  sheet.getCell("A1").value = { richText: [
    { text: "CAMPBELL Tech Services Ltd", font: { name: "Arial Black", bold: true, size: 16, color: { argb: "FF002050" } } },
  ] };
  sheet.getRow(1).height = 24;
  sheet.mergeCells("A2:E2");
  sheet.getCell("A2").value = documentTitle(document);
  sheet.getCell("A2").font = { bold: true, size: 14 };
  sheet.addImage(companyLogoId, "F1:G3");
  sheet.addRow(["Status", documentStatus(document), "Date", document.createdAt, "Currency", document.currency]);
  if (document.preparedBy) sheet.addRow(["Prepared by", document.preparedBy]);
  sheet.addRow(["Customer", document.customer.company || document.customer.name, "Email", document.customer.email ?? ""]);
  sheet.addRow(["Phone", document.customer.phone ?? "", "Address", document.customer.address ?? ""]);
  if (document.company.profile?.taxInformation) sheet.addRow(["Company tax information", document.company.profile.taxInformation]);
  relatedDocumentLines(document).forEach((line) => sheet.addRow(["Related document", line]));
  sheet.addRow([]);
  const headerRow = sheet.addRow(sheet.columns.map((column) => column.header));
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0913BC" } };
  const cellGrid = {
    top: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    bottom: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    left: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    right: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
  };
  headerRow.eachCell({ includeEmpty: true }, (cell) => { cell.border = cellGrid; });
  for (const item of document.items) {
    const row = sheet.addRow({ description: item.description, quantity: formatDocumentQuantity(item.quantity, item.quantityUnit), unitPrice: item.unitPrice, discount: item.discount, taxRate: item.taxRate, taxAmount: item.taxAmount, total: item.total });
    row.eachCell({ includeEmpty: true }, (cell) => { cell.border = cellGrid; });
  }
  sheet.addRow([]);
  sheet.addRow([`Subtotal (${document.currency})`, document.subtotal]);
  sheet.addRow([`Tax (${document.currency})`, document.tax]);
  sheet.addRow([`Total (${document.currency})`, document.total]);
  if (documentTerms(document)) {
    sheet.addRow([]);
    sheet.addRow(["Terms", documentTerms(document)]);
    if (sheet.lastRow) sheet.lastRow.alignment = { wrapText: true, vertical: "top" };
  }
  for (const row of sheet.getRows(1, sheet.rowCount) ?? []) {
    for (let column = 2; column <= 7; column += 1) row.getCell(column).numFmt = "#,##0.00;[Red]-#,##0.00";
  }
  sheet.getColumn(4).numFmt = "0.##";
  sheet.getColumn(5).numFmt = "0.##";
  const finalRow = sheet.lastRow;
  if (finalRow) finalRow.font = { bold: true, size: 12 };
  sheet.addRow([]);
  const footerRow = sheet.rowCount + 1;
  sheet.mergeCells(`A${footerRow}:G${footerRow}`);
  const footer = sheet.getCell(`A${footerRow}`);
  footer.value = "Campbell Tech Services Ltd";
  footer.font = { color: { argb: "FFFFFFFF" }, bold: true, size: 9 };
  footer.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0913BC" } };
  footer.alignment = { horizontal: "center" };
  sheet.addImage(watermarkId, `A6:G${Math.min(Math.max(sheet.rowCount, 16), 23)}`);
  const output = await workbook.xlsx.writeBuffer();
  return Buffer.from(output);
}

async function createPdf(document: ExportDocument) {
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, info: { Title: documentTitle(document), Author: document.company.profile?.name ?? "Campbell Tech Services Ltd" } });
    const pageMargins = { top: 125, bottom: 82, left: 48, right: 48 };
    const company = document.company.profile;
    pdf.page.margins = pageMargins;
    pdf.x = pageMargins.left;
    const drawPageLetterhead = () => {
      pdf.x = pageMargins.left;
      pdf.y = drawPdfLetterhead(pdf, {
        name: company?.name,
        address: company?.address,
        email: company?.email,
        phone: company?.phone,
        taxInformation: company?.taxInformation,
      });
    };
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    pdf.on("pageAdded", () => {
      pdf.page.margins = pageMargins;
      drawPageLetterhead();
    });
    drawPageLetterhead();

    const left = 48;
    const right = 547;
    const pageBottom = pdf.page.height - pageMargins.bottom;
    const addContentPage = () => {
      pdf.addPage();
      pdf.page.margins = pageMargins;
      drawPageLetterhead();
    };
    const ensureSpace = (height: number) => { if (pdf.y + height > pageBottom) addContentPage(); };
    const writeBodyText = (value: string, fontSize = 9, color = "#202a27", font = "Helvetica") => {
      pdf.font(font).fontSize(fontSize).fillColor(color);
      const textOptions = { width: right - left, lineGap: 2 };
      const lineHeight = fontSize + 2;
      const writeLine = (line: string) => {
        if (pdf.y + lineHeight > pageBottom) addContentPage();
        pdf.text(line, left, pdf.y, { width: right - left, lineBreak: false });
        pdf.y += lineHeight;
      };
      for (const paragraph of value.replaceAll("\r\n", "\n").split("\n")) {
        if (!paragraph.trim()) {
          pdf.y += lineHeight * 0.45;
          continue;
        }
        let current = "";
        for (const word of paragraph.split(/\s+/)) {
          const candidate = current ? `${current} ${word}` : word;
          if (current && pdf.widthOfString(candidate) > textOptions.width) {
            writeLine(current);
            current = word;
          } else {
            current = candidate;
          }
        }
        if (current) writeLine(current);
        pdf.y += lineHeight * 0.35;
      }
    };
    pdf.moveDown(0.5).fillColor("#202a27").font("Helvetica-Bold").fontSize(24).text(documentTypeLabel(document.type));
    pdf.moveDown(0.1).fillColor("#202a27").font("Helvetica-Bold").fontSize(14).text(document.number);
    pdf.moveDown(0.35).font("Helvetica").fontSize(10).fillColor("#68716c").text(`Status: ${documentStatus(document)}     Currency: ${document.currency}     Date: ${document.createdAt.toLocaleDateString("en")}`);
    pdf.moveDown(1.4);
    const billToY = pdf.y;
    pdf.fillColor("#202a27").font("Helvetica-Bold").fontSize(11).text("Bill to", left, billToY, { width: 320 });
    let customerY = billToY + 16;
    const customerLines = [
      document.customer.company || document.customer.name,
      ...(document.customer.company && document.customer.name ? [document.customer.name] : []),
      ...[document.customer.address, document.customer.email, document.customer.phone].filter((detail): detail is string => Boolean(detail)),
    ];
    customerLines.forEach((detail, index) => {
      const isName = index === 0;
      pdf.font(isName ? "Helvetica-Bold" : "Helvetica").fontSize(9).fillColor(isName ? "#202a27" : "#68716c");
      pdf.text(detail, left, customerY, { width: 320, lineGap: 1 });
      customerY = pdf.y + 2;
    });
    let preparedY = billToY;
    if (document.preparedBy) {
      const preparedX = 410;
      const preparedWidth = right - preparedX;
      pdf.fillColor("#202a27").font("Helvetica-Bold").fontSize(9).text("Prepared by", preparedX, billToY + 1, { width: preparedWidth });
      pdf.fillColor("#68716c").font("Helvetica").fontSize(9).text(document.preparedBy, preparedX, billToY + 15, { width: preparedWidth, lineGap: 1 });
      preparedY = pdf.y + 2;
    }
    pdf.y = Math.max(customerY, preparedY) + 2;
    pdf.x = left;
    relatedDocumentLines(document).forEach((line) => pdf.text(line));
    if (document.type === "QUOTATION" && richTextToPlain(document.quoteBody ?? "")) {
      pdf.moveDown(0.8).font("Helvetica-Bold").fontSize(11).fillColor("#202a27").text("Quotation details");
      writeBodyText(richTextToPlain(document.quoteBody ?? ""));
      for (const image of richTextImages(document.quoteBody ?? "")) {
        ensureSpace(170);
        pdf.image(image.data, left, pdf.y, { fit: [right - left, 155] });
        pdf.y += 165;
      }
    }
    pdf.moveDown(1.2);

    const tableWidth = right - left;
    const columns = [
      { title: "DESCRIPTION", x: left, width: 178, align: "left" as const },
      { title: "QTY", x: 226, width: 44, align: "right" as const },
      { title: `UNIT (${document.currency})`, x: 270, width: 70, align: "right" as const },
      { title: `DISCOUNT (${document.currency})`, x: 340, width: 70, align: "right" as const },
      { title: `TAX (${document.currency})`, x: 410, width: 68, align: "right" as const },
      { title: `TOTAL (${document.currency})`, x: 478, width: right - 478, align: "right" as const },
    ];
    const columnEdges = [left, ...columns.slice(1).map((column) => column.x), right];
    const drawGrid = (y: number, height: number) => {
      pdf.save().lineWidth(0.6).strokeColor("#b9c3bc").rect(left, y, tableWidth, height).stroke();
      for (const edge of columnEdges.slice(1, -1)) pdf.moveTo(edge, y).lineTo(edge, y + height).stroke();
      pdf.restore();
    };
    const headerHeight = 26;
    const drawHeader = () => {
      const y = pdf.y;
      pdf.save().fillColor("#0913bc").rect(left, y, tableWidth, headerHeight).fill();
      pdf.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7);
      for (const column of columns) pdf.text(column.title, column.x + 5, y + 8, { width: column.width - 10, align: column.align, lineBreak: false, ellipsis: true });
      drawGrid(y, headerHeight);
      pdf.restore();
      pdf.y = y + headerHeight;
    };
    drawHeader();
    for (let index = 0; index < document.items.length; index += 1) {
      const item = document.items[index];
      const descriptionHeight = pdf.heightOfString(item.description, { width: columns[0].width - 12 });
      const rowHeight = Math.max(28, descriptionHeight + 12);
      if (pdf.y + rowHeight > pageBottom) {
        addContentPage();
        drawHeader();
      }
      const y = pdf.y;
      if (index % 2 === 1) pdf.save().fillColor("#f7f9f7").rect(left, y, tableWidth, rowHeight).fill().restore();
      pdf.font("Helvetica").fontSize(9).fillColor("#202a27");
      const values = [
        item.description,
        formatDocumentQuantity(item.quantity, item.quantityUnit),
        formatDocumentNumber(item.unitPrice),
        formatDocumentNumber(item.discount),
        formatDocumentNumber(item.taxAmount),
        formatDocumentNumber(item.total),
      ];
      columns.forEach((column, columnIndex) => pdf.text(values[columnIndex], column.x + 5, y + 6, { width: column.width - 10, align: column.align }));
      drawGrid(y, rowHeight);
      pdf.y = y + rowHeight;
    }

    ensureSpace(95);
    pdf.moveDown(0.5).font("Helvetica").fontSize(10).fillColor("#68716c");
    pdf.text(`Subtotal (${document.currency}): ${formatDocumentNumber(document.subtotal)}`, left, pdf.y, { width: right - left, align: "right" });
    pdf.text(`Tax (${document.currency}): ${formatDocumentNumber(document.tax)}`, left, pdf.y + 16, { width: right - left, align: "right" });
    pdf.font("Helvetica-Bold").fontSize(14).fillColor("#202a27").text(`Total (${document.currency}): ${formatDocumentNumber(document.total)}`, left, pdf.y + 34, { width: right - left, align: "right" });
    pdf.moveDown(4);
    if (document.payment) pdf.font("Helvetica").fontSize(9).fillColor("#68716c").text(`Payment: ${formatDocumentCurrency(document.payment.amount, document.currency)} via ${document.payment.method.replaceAll("_", " ")} on ${document.payment.paidAt.toLocaleDateString("en")}`);
    if (documentTerms(document)) {
      pdf.moveDown().font("Helvetica-Bold").fontSize(10).text("Terms");
      writeBodyText(documentTerms(document));
    }
    for (const image of richTextImages(document.terms ?? "")) {
      ensureSpace(170);
      pdf.image(image.data, left, pdf.y, { fit: [right - left, 155] });
      pdf.y += 165;
    }
    if (document.company.documents?.footer) {
      pdf.moveDown();
      writeBodyText(document.company.documents.footer);
    }
    pdf.moveDown().fontSize(8).fillColor("#68716c");
    writeBodyText("Generated from the Campbell Tech Services Ltd staff portal. Confirm company, tax, currency, and legal details before external use.", 8, "#68716c");
    const pages = pdf.bufferedPageRange();
    for (let page = pages.start; page < pages.start + pages.count; page += 1) {
      pdf.switchToPage(page);
      drawPageLetterhead();
      drawPdfWatermark(pdf);
      drawPdfLetterheadFooter(pdf, page - pages.start + 1, pages.count);
    }
    pdf.end();
  });
}

export async function buildDocumentExport(document: ExportDocument, format: ExportFormat) {
  if (format === "docx") return createWordDocument(document);
  if (format === "xlsx") return createSpreadsheet(document);
  return createPdf(document);
}

