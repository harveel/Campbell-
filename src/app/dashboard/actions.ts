"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getStaffAccess, hashStaffPassword, requirePrototypeAdminSession, requirePrototypeSession, requireSectionAccess, requireStaffAccountCreationSession } from "@/lib/prototype-auth";
import { documentSection, isStaffAccessKey, isStaffSectionKey } from "@/lib/staff-sections";
import { normalizeWhatsappNumber } from "@/lib/whatsapp";
import { isPortfolioMediaType } from "@/lib/portfolio-media";
import { sanitizeRichTextHtml } from "@/lib/rich-text";
import { QUOTATION_INVOICE_TERMS, RECEIPT_TERMS } from "@/lib/document-terms";

const staffAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
});

const staffStatusSchema = z.object({
  userId: z.string().min(1),
  status: z.enum(["ACTIVE", "DISABLED"]),
});

const staffPasswordSchema = z.object({
  userId: z.string().min(1),
  password: z.string().min(12).max(128),
});

function parseStaffSections(formData: FormData) {
  const sections = [...new Set(formData.getAll("sections"))];
  if (!sections.every(isStaffAccessKey)) return null;
  if (sections.includes("company-profile") && !sections.includes("settings")) sections.push("settings");
  return sections.some(isStaffSectionKey) ? sections : null;
}

const staffRoleName = "Prototype staff";
const adminRoleName = "Prototype administrator";

const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.union([z.literal(""), z.email()]).optional(),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(120).optional(),
});

const customerSelectionFields = {
  customerId: z.string().optional(),
  newCustomerName: z.string().trim().min(2).max(120).optional(),
  newCustomerCompany: z.string().trim().max(120).optional(),
  newCustomerEmail: z.union([z.literal(""), z.email()]).optional(),
  newCustomerPhone: z.string().trim().max(40).optional(),
};
const customerSelectionSchema = z.object(customerSelectionFields);
function parseQuantity(value: string) {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*([\p{L}][\p{L}\p{N} ./-]{0,39})?$/u);
  if (!match) return null;
  const quantity = Number(match[1]);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) return null;
  return { quantity, quantityUnit: match[2]?.trim() || null };
}
const quantitySchema = z.string().trim().min(1).max(80).refine((value) => parseQuantity(value) !== null, "Enter a number, optionally followed by a unit (for example, 3 tippers).");
const draftItemSchema = z.object({
  itemId: z.string().optional(),
  description: z.string().trim().min(2).max(250),
  quantity: quantitySchema,
  unitPrice: z.coerce.number().nonnegative().max(100000000),
  discount: z.coerce.number().nonnegative().max(100000000).default(0),
  taxRate: z.coerce.number().nonnegative().max(100).optional(),
  warranty: z.string().max(2000).optional(),
}).refine((item) => item.discount <= (parseQuantity(item.quantity)?.quantity ?? 0) * item.unitPrice);
const quotationSchema = z.object({
  ...customerSelectionFields,
  quoteBody: z.string().max(3_000_000).optional(),
  terms: z.string().trim().max(8000).optional(),
  preparedBy: z.string().trim().max(160).optional(),
}).refine((value) => value.customerId === "__new__" ? Boolean(value.newCustomerName && value.newCustomerName.length >= 2) : Boolean(value.customerId));
const standaloneInvoiceSchema = z.object({ ...customerSelectionFields, terms: z.string().trim().max(8000).optional() })
  .refine((value) => value.customerId === "__new__" ? Boolean(value.newCustomerName && value.newCustomerName.length >= 2) : Boolean(value.customerId));

function parseLineItems(formData: FormData, prefix = "") {
  const fieldName = (name: string) => prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name;
  const names = ["itemId", "description", "quantity", "unitPrice", "discount", "taxRate", "warranty"];
  const values = Object.fromEntries(names.map((name) => [name, formData.getAll(fieldName(name))]));
  const ids = values.itemId as FormDataEntryValue[];
  const descriptions = values.description as FormDataEntryValue[];
  const quantities = values.quantity as FormDataEntryValue[];
  const prices = values.unitPrice as FormDataEntryValue[];
  const discounts = values.discount as FormDataEntryValue[];
  const rates = values.taxRate as FormDataEntryValue[];
  const warranties = values.warranty as FormDataEntryValue[];
  if (!ids.length || ids.length > 100 || [descriptions, quantities, prices, discounts, rates].some((list) => list.length !== ids.length)) return null;
  const rows = ids.map((itemId, index) => draftItemSchema.safeParse({
    itemId: String(itemId ?? "") || undefined,
    description: String(descriptions[index] ?? "").trim(),
    quantity: quantities[index], unitPrice: prices[index], discount: discounts[index], taxRate: rates[index], warranty: warranties[index] ? String(warranties[index]) : undefined,
  }));
  if (rows.some((row) => !row.success)) return null;
  return rows.map((row) => (row as { success: true; data: z.infer<typeof draftItemSchema> }).data);
}

function calculateDraftItems(items: z.infer<typeof draftItemSchema>[], defaultTaxRate: number) {
  return items.map((item, sortOrder) => {
    const parsedQuantity = parseQuantity(item.quantity)!;
    const amount = Math.round((parsedQuantity.quantity * item.unitPrice - item.discount) * 100) / 100;
    const taxRate = item.taxRate ?? defaultTaxRate;
    const taxAmount = Math.round(amount * taxRate) / 100;
    const total = Math.round((amount + taxAmount) * 100) / 100;
    return { ...item, quantity: parsedQuantity.quantity, quantityUnit: parsedQuantity.quantityUnit, amount, taxRate, taxAmount, total, sortOrder };
  });
}
const documentIdSchema = z.object({ documentId: z.string().min(1) });
const paymentSchema = z.object({ invoiceId: z.string().min(1), amount: z.coerce.number().positive().max(100000000), method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY"]), reference: z.string().trim().max(120).optional() });
const receiptCreateSchema = z.object({ sourceDocumentId: z.string().optional(), ...customerSelectionFields, terms: z.string().trim().max(8000).optional(), currency: z.enum(["KES", "USD"]).optional(), method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY"]), reference: z.string().trim().max(120).optional() }).superRefine((value, context) => {
  if (value.sourceDocumentId && value.customerId === "__new__") {
    context.addIssue({ code: "custom", path: ["customerId"], message: "Linked receipts must use the source document customer" });
  } else if (!value.sourceDocumentId && (value.customerId === "__new__" ? !value.newCustomerName : !value.customerId)) {
    context.addIssue({ code: "custom", path: ["customerId"], message: "Choose or create a customer" });
  }
});
const receiptEditSchema = z.object({ documentId: z.string().min(1), customerId: z.string().min(1), terms: z.string().trim().max(8000).optional(), amount: z.coerce.number().positive().max(100000000), method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY"]), reference: z.string().trim().max(120).optional() });
const documentLineSchema = z.object({ itemId: z.string().optional(), warranty: z.string().max(2000).optional(), description: z.string().trim().min(2).max(250), quantity: quantitySchema, unitPrice: z.coerce.number().nonnegative().max(100000000), discount: z.coerce.number().nonnegative().max(100000000), taxRate: z.coerce.number().nonnegative().max(100) });

async function nextDocumentNumber(tx: Prisma.TransactionClient, type: "QUOTATION" | "INVOICE" | "RECEIPT", year: number) {
  const settings = await tx.documentSettings.findUnique({ where: { companyId: 1 }, select: { quotePrefix: true, invoicePrefix: true, receiptPrefix: true } });
  const prefix = type === "QUOTATION" ? settings?.quotePrefix ?? "QUO" : type === "INVOICE" ? settings?.invoicePrefix ?? "INV" : settings?.receiptPrefix ?? "REC";
  const sequence = await tx.documentNumberSequence.upsert({
    where: { companyId_type_year: { companyId: 1, type, year } },
    create: { companyId: 1, type, year, prefix, nextValue: 2 },
    update: { nextValue: { increment: 1 }, prefix },
    select: { nextValue: true },
  });
  const sequenceValue = sequence.nextValue - 1;
  return { prefix, sequenceValue, number: `${prefix}-${year}-${String(sequenceValue).padStart(4, "0")}` };
}

const prospectStatusSchema = z.object({ id: z.string().min(1), status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "CLOSED"]) });
const portfolioProjectSchema = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(160),
  location: z.string().trim().max(160).optional(),
  summary: z.string().trim().min(10).max(2000),
  completionYear: z.union([z.literal(""), z.coerce.number().int().min(1980).max(2100)]).optional(),
  isPublished: z.string().optional(),
});
const portfolioProjectStatusSchema = z.object({ id: z.string().min(1), isPublished: z.enum(["true", "false"]) });
const portfolioProjectMediaSchema = z.object({ id: z.string().min(1) });
const portfolioProjectDeleteSchema = z.object({ id: z.string().min(1) });

const maxPortfolioMediaFiles = 10;
const maxPortfolioMediaBytes = 48 * 1024 * 1024;

async function resolveCustomer(tx: Prisma.TransactionClient, selection: z.infer<typeof customerSelectionSchema>) {
  if (selection.customerId === "__new__") {
    if (!selection.newCustomerName) return null;
    const customer = await tx.customer.create({
      data: {
        name: selection.newCustomerName,
        company: selection.newCustomerCompany || null,
        email: selection.newCustomerEmail || null,
        phone: selection.newCustomerPhone || null,
      },
      select: { id: true, name: true },
    });
    return { customer, created: true };
  }
  if (!selection.customerId) return null;
  const customer = await tx.customer.findUnique({ where: { id: selection.customerId }, select: { id: true, name: true } });
  return customer ? { customer, created: false } : null;
}

async function preparePortfolioMedia(formData: FormData, uploadedById: string) {
  const values = formData.getAll("media");
  if (values.some((value) => typeof value !== "string" && !(value instanceof File))) return null;
  const files = values.filter((value): value is File => value instanceof File && value.size > 0);
  if (files.length > maxPortfolioMediaFiles || files.reduce((total, file) => total + file.size, 0) > maxPortfolioMediaBytes) return null;
  if (files.some((file) => !isPortfolioMediaType(file.type.toLowerCase()))) return null;
  const prepared = [];
  try {
    for (const file of files) {
      let contents: Buffer;
      let mimeType = file.type.toLowerCase();
      if (mimeType.startsWith("image/")) {
        contents = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
          .rotate().resize({ width: 2200, height: 1800, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
        mimeType = "image/webp";
      } else {
        contents = Buffer.from(await file.arrayBuffer());
      }
      const filename = file.name.replace(/[\\/]/g, "_").slice(0, 255) || "project-media";
      prepared.push({
        filename, url: "data:" + mimeType + ";base64," + contents.toString("base64"),
        mimeType, size: contents.byteLength, title: filename,
        altText: filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
        collection: "PORTFOLIO" as const, uploadedById,
      });
    }
    return prepared;
  } catch {
    return null;
  }
}

export async function createCustomer(formData: FormData) {
  const session = await requireSectionAccess("customers");
  const parsed = customerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/customers?error=invalid");
  const actor = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true, name: true } });
  if (!actor) redirect("/dashboard/customers?error=setup");

  const customer = await prisma.customer.create({
    data: {
      ...parsed.data,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      company: parsed.data.company || null,
    },
  });
  await prisma.auditLog.create({
      data: { actorId: actor.id, action: "created", entityType: "Customer", entityId: customer.id, summary: `Created customer ${customer.name}` },
  });
  redirect("/dashboard/customers?created=1");
}

export async function createQuotation(formData: FormData) {
  const session = await requireSectionAccess("quotations");
  const parsed = quotationSchema.safeParse(Object.fromEntries(formData));
  const lineItems = parseLineItems(formData);
  if (!parsed.success || !lineItems?.length) redirect("/dashboard/quotations?error=invalid");
  const owner = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true, name: true } });
  const company = await prisma.companySettings.findUnique({ where: { id: 1 }, select: { id: true } });
  if (!owner || !company) redirect("/dashboard/quotations?error=setup");

  const result = await prisma.$transaction(async (tx) => {
    const customer = await resolveCustomer(tx, parsed.data);
    if (!customer) return null;

    const year = new Date().getFullYear();
    const settings = await tx.documentSettings.findUnique({ where: { companyId: 1 }, select: { quotePrefix: true, defaultTaxRate: true } });
    const prefix = settings?.quotePrefix ?? "QUO";
    const sequence = await tx.documentNumberSequence.upsert({
      where: { companyId_type_year: { companyId: 1, type: "QUOTATION", year } },
      create: { companyId: 1, type: "QUOTATION", year, prefix, nextValue: 2 },
      update: { nextValue: { increment: 1 }, prefix },
      select: { nextValue: true },
    });
    const sequenceValue = sequence.nextValue - 1;
    const taxRate = settings?.defaultTaxRate ?? 0;
    const items = calculateDraftItems(lineItems, taxRate);
    const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
    const tax = items.reduce((sum, item) => sum + item.taxAmount, 0);
    const total = Math.round((subtotal + tax) * 100) / 100;
    const number = `${prefix}-${year}-${String(sequenceValue).padStart(4, "0")}`;

    const document = await tx.document.create({
      data: {
        number, type: "QUOTATION", quotationStatus: "SENT", subtotal, tax, total, terms: sanitizeRichTextHtml(parsed.data.terms || QUOTATION_INVOICE_TERMS), quoteBody: sanitizeRichTextHtml(parsed.data.quoteBody ?? "") || null, preparedBy: parsed.data.preparedBy || null, currency: "KES",
        customerId: customer.customer.id, ownerId: owner.id, companyId: 1, sequenceYear: year, sequenceValue,
        items: { create: items.map(({ itemId: _itemId, ...item }) => item) },
      },
      select: { id: true, number: true },
    });
    return { ...document, customer: customer.customer, customerCreated: customer.created };
  });

  if (!result) redirect("/dashboard/quotations?error=customer");
  if (result.customerCreated) {
    await prisma.auditLog.create({ data: { actorId: owner.id, action: "created", entityType: "Customer", entityId: result.customer.id, summary: `Created customer ${result.customer.name} from a quotation` } });
  }
  await prisma.auditLog.create({
    data: { actorId: owner.id, action: "created", entityType: "Quotation", entityId: result.id, summary: `Created draft quotation ${result.number}` },
  });
  redirect("/dashboard/quotations?created=1");
}

export async function createInvoice(formData: FormData) {
  const session = await requireSectionAccess("invoices");
  const parsed = standaloneInvoiceSchema.safeParse(Object.fromEntries(formData));
  const lineItems = parseLineItems(formData);
  if (!parsed.success || !lineItems?.length) redirect("/dashboard/invoices?error=invalid");
  const owner = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true, name: true } });
  const company = await prisma.companySettings.findUnique({ where: { id: 1 }, select: { id: true } });
  if (!owner || !company) redirect("/dashboard/invoices?error=setup");

  const result = await prisma.$transaction(async (tx) => {
    const customer = await resolveCustomer(tx, parsed.data);
    if (!customer) return null;

    const year = new Date().getFullYear();
    const settings = await tx.documentSettings.findUnique({ where: { companyId: 1 }, select: { defaultTaxRate: true } });
    const { number, sequenceValue } = await nextDocumentNumber(tx, "INVOICE", year);
    const taxRate = settings?.defaultTaxRate ?? 0;
    const items = calculateDraftItems(lineItems, taxRate);
    const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
    const tax = items.reduce((sum, item) => sum + item.taxAmount, 0);
    const total = Math.round((subtotal + tax) * 100) / 100;

    const document = await tx.document.create({
      data: {
        number, type: "INVOICE", invoiceStatus: "DRAFT", subtotal, tax, total, terms: sanitizeRichTextHtml(parsed.data.terms || QUOTATION_INVOICE_TERMS), currency: "KES",
        customerId: customer.customer.id, ownerId: owner.id, companyId: 1, sequenceYear: year, sequenceValue,
        items: { create: items.map(({ itemId: _itemId, ...item }) => item) },
      },
      select: { id: true, number: true },
    });
    return { ...document, customer: customer.customer, customerCreated: customer.created };
  });

  if (!result) redirect("/dashboard/invoices?error=customer");
  if (result.customerCreated) {
    await prisma.auditLog.create({ data: { actorId: owner.id, action: "created", entityType: "Customer", entityId: result.customer.id, summary: `Created customer ${result.customer.name} from an invoice` } });
  }
  await prisma.auditLog.create({
    data: { actorId: owner.id, action: "created", entityType: "Invoice", entityId: result.id, summary: `Created draft invoice ${result.number}` },
  });
  redirect(`/dashboard/documents/${result.id}?invoice=created`);
}

export async function createInstallmentInvoices(formData: FormData) {
  const session = await requireSectionAccess("invoices");
  const parsed = documentIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/quotations?error=invalid");
  const actor = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true } });
  const result = await prisma.$transaction(async (tx) => {
    const quote = await tx.document.findUnique({ where: { id: parsed.data.documentId }, include: { items: { orderBy: { sortOrder: "asc" } }, media: true, payments: { select: { id: true } } } });
    if (!quote || quote.type !== "QUOTATION" || !quote.items.length) return { error: "invalid" as const };
    if (quote.payments.length) return { error: "payments" as const };
    const existing = await tx.document.count({ where: { sourceDocumentId: quote.id, type: "INVOICE" } });
    if (existing) return { error: "exists" as const };
    const invoices = [];
    for (const item of quote.items) {
      const year = new Date().getFullYear();
      const number = await nextDocumentNumber(tx, "INVOICE", year);
      const invoice = await tx.document.create({ data: { number: number.number, type: "INVOICE", invoiceStatus: "DRAFT", subtotal: item.amount, tax: item.taxAmount, total: item.total, terms: quote.terms, preparedBy: quote.preparedBy, currency: quote.currency, customerId: quote.customerId, ownerId: actor?.id ?? quote.ownerId, companyId: quote.companyId, sourceDocumentId: quote.id, sequenceYear: year, sequenceValue: number.sequenceValue, items: { create: { description: item.description, quantity: item.quantity, quantityUnit: item.quantityUnit, unitPrice: item.unitPrice, discount: item.discount, taxRate: item.taxRate, amount: item.amount, taxAmount: item.taxAmount, total: item.total, sortOrder: item.sortOrder } }, ...(quote.media.length ? { media: { create: quote.media.map(({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder }) => ({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder })) } } : {}) }, select: { id: true, number: true } });
      invoices.push(invoice);
    }
    return { error: null as null, invoices, quoteNumber: quote.number };
  });
  if (result.error === "invalid") redirect("/dashboard/quotations?error=invalid");
  if (result.error === "exists") redirect(`/dashboard/documents/${parsed.data.documentId}?invoices=exists`);
  if (result.error === "payments") redirect(`/dashboard/documents/${parsed.data.documentId}?invoices=payments`);
  if (actor && result.error === null) await prisma.auditLog.create({ data: { actorId: actor.id, action: "created", entityType: "Invoice", entityId: parsed.data.documentId, summary: `Created ${result.invoices.length} installment invoices linked to quotation ${result.quoteNumber}` } });
  redirect(`/dashboard/documents/${parsed.data.documentId}?invoices=created`);
}

export async function issueInvoice(formData: FormData) {
  const session = await requireSectionAccess("invoices");
  const parsed = documentIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/invoices?error=invalid");
  const invoice = await prisma.document.findUnique({ where: { id: parsed.data.documentId }, select: { id: true, number: true, type: true, invoiceStatus: true } });
  if (!invoice || invoice.type !== "INVOICE" || invoice.invoiceStatus !== "DRAFT") redirect(`/dashboard/documents/${parsed.data.documentId}?error=invoice-state`);
  await prisma.document.update({ where: { id: invoice.id }, data: { invoiceStatus: "ISSUED" } });
  await prisma.auditLog.create({ data: { actorId: session.userId, action: "issued", entityType: "Invoice", entityId: invoice.id, summary: `Issued invoice ${invoice.number}` } });
  redirect(`/dashboard/documents/${invoice.id}?issued=1`);
}

export async function recordInvoicePayment(formData: FormData) {
  const session = await requireSectionAccess("invoices");
  const parsed = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/invoices?error=invalid");
  const actor = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true, name: true } });
  if (!actor) redirect("/dashboard/invoices?error=setup");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.document.findUnique({ where: { id: parsed.data.invoiceId }, include: { payments: { select: { amount: true } }, media: true } });
    if (!invoice || invoice.type !== "INVOICE" || !["ISSUED", "PARTIALLY_PAID"].includes(invoice.invoiceStatus ?? "")) return { error: "state" as const };
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const amount = Math.round(parsed.data.amount * 100) / 100;
    if (amount > Math.round((invoice.total - paid) * 100) / 100) return { error: "excess" as const };
    const year = new Date().getFullYear();
    const number = await nextDocumentNumber(tx, "RECEIPT", year);
    const receipt = await tx.document.create({ data: { number: number.number, type: "RECEIPT", receiptStatus: "ISSUED", subtotal: amount, tax: 0, total: amount, preparedBy: actor.name, currency: invoice.currency, customerId: invoice.customerId, ownerId: actor.id, companyId: invoice.companyId, sourceDocumentId: invoice.id, sequenceYear: year, sequenceValue: number.sequenceValue, items: { create: { description: `Payment received for invoice ${invoice.number}`, quantity: 1, unitPrice: amount, amount, taxRate: 0, taxAmount: 0, total: amount } }, ...(invoice.media.length ? { media: { create: invoice.media.map(({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder }) => ({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder })) } } : {}) }, select: { id: true, number: true } });
    await tx.payment.create({ data: { amount, method: parsed.data.method, reference: parsed.data.reference || null, customerId: invoice.customerId, documentId: invoice.id, receiptId: receipt.id } });
    const fullyPaid = paid + amount >= invoice.total - 0.005;
    await tx.document.update({ where: { id: invoice.id }, data: { invoiceStatus: fullyPaid ? "PAID" : "PARTIALLY_PAID" } });
    return { error: null as null, receipt, invoiceNumber: invoice.number };
  });
  if (result.error === "state") redirect(`/dashboard/documents/${parsed.data.invoiceId}?error=invoice-state`);
  if (result.error === "excess") redirect(`/dashboard/documents/${parsed.data.invoiceId}?error=payment-excess`);
  await prisma.auditLog.create({ data: { actorId: actor.id, action: "recorded", entityType: "Payment", entityId: result.receipt.id, summary: `Recorded payment for invoice ${result.invoiceNumber}; receipt ${result.receipt.number}` } });
  redirect(`/dashboard/documents/${result.receipt.id}`);
}

export async function createReceipt(formData: FormData) {
  const session = await requireSectionAccess("receipts");
  const parsed = receiptCreateSchema.safeParse(Object.fromEntries(formData));
  const lineItems = parseLineItems(formData, "receipt");
  if (!parsed.success || !lineItems?.length) redirect("/dashboard/receipts?error=invalid");
  let subtotal = 0;
  let tax = 0;
  const receiptItems = lineItems.map((item, sortOrder) => {
    const parsedQuantity = parseQuantity(item.quantity)!;
    const rowAmount = Math.round((parsedQuantity.quantity * item.unitPrice - item.discount) * 100) / 100;
    const taxRate = item.taxRate ?? 0;
    const taxAmount = Math.round(rowAmount * taxRate) / 100;
    const total = Math.round((rowAmount + taxAmount) * 100) / 100;
    subtotal = Math.round((subtotal + rowAmount) * 100) / 100;
    tax = Math.round((tax + taxAmount) * 100) / 100;
    const { itemId: _itemId, quantity: _quantityText, ...row } = item;
    return { ...row, quantity: parsedQuantity.quantity, quantityUnit: parsedQuantity.quantityUnit, taxRate, amount: rowAmount, taxAmount, total, sortOrder };
  });
  const amount = Math.round((subtotal + tax) * 100) / 100;
  if (amount <= 0) redirect("/dashboard/receipts?error=invalid");
  const actor = await prisma.user.findUnique({ where: { email: session.email }, select: { id: true, name: true } });
  if (!actor) redirect("/dashboard/receipts?error=setup");

  const result = await prisma.$transaction(async (tx) => {
    const source = parsed.data.sourceDocumentId
      ? await tx.document.findUnique({
        where: { id: parsed.data.sourceDocumentId },
        include: { payments: { select: { amount: true } }, media: true },
      })
      : null;
    if (parsed.data.sourceDocumentId && !source) return { error: "source" as const };
    if (source && source.type !== "INVOICE") return { error: "source" as const };
    if (source?.type === "INVOICE" && !["ISSUED", "PARTIALLY_PAID"].includes(source.invoiceStatus ?? "")) return { error: "state" as const };
    const paid = source?.payments.reduce((sum, payment) => sum + payment.amount, 0) ?? 0;
    if (source && amount > Math.round((source.total - paid) * 100) / 100 + 0.005) return { error: "balance" as const };
    const selectedCustomer = source ? null : await resolveCustomer(tx, parsed.data);
    const customerId = source?.customerId ?? selectedCustomer?.customer.id;
    if (!customerId) return { error: "customer" as const };

    const year = new Date().getFullYear();
    const number = await nextDocumentNumber(tx, "RECEIPT", year);
    const currency = source?.currency ?? parsed.data.currency ?? "KES";
    const receipt = await tx.document.create({
      data: {
        number: number.number,
        type: "RECEIPT",
        receiptStatus: "ISSUED",
        subtotal,
        tax,
        total: amount,
        currency,
        terms: sanitizeRichTextHtml(parsed.data.terms || RECEIPT_TERMS),
        customerId,
        ownerId: actor.id,
        preparedBy: actor.name,
        companyId: source?.companyId ?? 1,
        sourceDocumentId: source?.id ?? null,
        sequenceYear: year,
        sequenceValue: number.sequenceValue,
        items: { create: receiptItems },
        ...(source?.media.length ? { media: { create: source.media.map(({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder }) => ({ filename, url, mimeType, size, title, description, altText, width, height, duration, caption, sortOrder })) } } : {}),
      },
      select: { id: true, number: true },
    });
    await tx.payment.create({
      data: {
        amount,
        method: parsed.data.method,
        reference: parsed.data.reference || null,
        customerId,
        documentId: source?.id ?? null,
        receiptId: receipt.id,
      },
    });
    if (source?.type === "INVOICE") {
      const fullyPaid = paid + amount >= source.total - 0.005;
      await tx.document.update({ where: { id: source.id }, data: { invoiceStatus: fullyPaid ? "PAID" : "PARTIALLY_PAID" } });
    }
    return { error: null as null, receipt, source, createdCustomer: selectedCustomer?.created ? selectedCustomer.customer : null };
  });

  if (result.error === "source") redirect("/dashboard/receipts?error=source");
  if (result.error === "state") redirect(`/dashboard/receipts?sourceDocumentId=${encodeURIComponent(parsed.data.sourceDocumentId ?? "")}&error=invoice-state`);
  if (result.error === "balance") redirect(`/dashboard/receipts?sourceDocumentId=${encodeURIComponent(parsed.data.sourceDocumentId ?? "")}&error=balance`);
  if (result.error === "customer") redirect("/dashboard/receipts?error=customer");
  if (result.createdCustomer) await prisma.auditLog.create({ data: { actorId: actor.id, action: "created", entityType: "Customer", entityId: result.createdCustomer.id, summary: `Created customer ${result.createdCustomer.name} from a receipt` } });
  await prisma.auditLog.create({ data: { actorId: actor.id, action: "created", entityType: "Receipt", entityId: result.receipt.id, summary: `Created receipt ${result.receipt.number}${result.source ? ` for ${result.source.type.toLowerCase()} ${result.source.number}` : " without a linked invoice or quotation"}` } });
  revalidatePath("/dashboard/receipts");
  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/quotations");
  redirect(`/dashboard/documents/${result.receipt.id}?receipt=created`);
}

export async function updateReceiptDetails(formData: FormData) {
  const session = await requireSectionAccess("receipts");
  const parsed = receiptEditSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/dashboard/documents/${String(formData.get("documentId") ?? "")}?receipt=invalid`);
  const terms = sanitizeRichTextHtml(parsed.data.terms ?? "");

  const receiptItemIds = formData.getAll("receiptItemId").map(String);
  const descriptions = formData.getAll("receiptDescription");
  const quantities = formData.getAll("receiptQuantity");
  const unitPrices = formData.getAll("receiptUnitPrice");
  const discounts = formData.getAll("receiptDiscount");
  const taxRates = formData.getAll("receiptTaxRate");
  const receiptFields = [receiptItemIds, descriptions, quantities, unitPrices, discounts, taxRates];
  if (!receiptItemIds.length || receiptItemIds.length > 100 || receiptFields.some((values) => values.length !== receiptItemIds.length)) {
    redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=invalid`);
  }
  const rows = receiptItemIds.map((itemId, index) => documentLineSchema.safeParse({
    itemId: itemId || undefined,
    description: String(descriptions[index] ?? "").trim(),
    quantity: quantities[index],
    unitPrice: unitPrices[index],
    discount: discounts[index],
    taxRate: taxRates[index],
  }));
  if (rows.some((row) => !row.success) || rows.some((row) => row.success && row.data.discount > (parseQuantity(row.data.quantity)?.quantity ?? 0) * row.data.unitPrice)) {
    redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=invalid`);
  }
  const validRows = rows.filter((row): row is { success: true; data: z.infer<typeof documentLineSchema> } => row.success);
  let subtotal = 0;
  let tax = 0;
  const calculatedRows = validRows.map((row, index) => {
    const parsedQuantity = parseQuantity(row.data.quantity)!;
    const amount = Math.round((parsedQuantity.quantity * row.data.unitPrice - row.data.discount) * 100) / 100;
    const taxAmount = Math.round(amount * row.data.taxRate) / 100;
    subtotal = Math.round((subtotal + amount) * 100) / 100;
    tax = Math.round((tax + taxAmount) * 100) / 100;
    return { ...row.data, quantity: parsedQuantity.quantity, quantityUnit: parsedQuantity.quantityUnit, amount, taxAmount, total: Math.round((amount + taxAmount) * 100) / 100, sortOrder: index };
  });
  const amount = Math.round((subtotal + tax) * 100) / 100;
  if (amount <= 0 || amount !== Math.round(parsed.data.amount * 100) / 100) redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=invalid`);

  const result = await prisma.$transaction(async (tx) => {
    const receipt = await tx.document.findUnique({
      where: { id: parsed.data.documentId },
      include: { payment: true, items: { orderBy: { sortOrder: "asc" } }, sourceDocument: { include: { payments: { select: { id: true, amount: true } } } } },
    });
    if (!receipt || receipt.type !== "RECEIPT" || receipt.receiptStatus !== "ISSUED" || !receipt.payment || (receipt.sourceDocument && !["INVOICE", "QUOTATION"].includes(receipt.sourceDocument.type))) return { error: "link" as const };

    const existingItemIds = new Set(receipt.items.map((item) => item.id));
    const submittedItemIds = calculatedRows.filter((row) => row.itemId).map((row) => row.itemId as string);
    if (new Set(submittedItemIds).size !== submittedItemIds.length || submittedItemIds.some((itemId) => !existingItemIds.has(itemId)) || receipt.items.some((item) => !submittedItemIds.includes(item.id))) return { error: "link" as const };

    const paidByOtherReceipts = receipt.sourceDocument?.payments
      .filter((payment) => payment.id !== receipt.payment!.id)
      .reduce((sum, payment) => sum + payment.amount, 0) ?? 0;
    const revisedPaidTotal = Math.round((paidByOtherReceipts + amount) * 100) / 100;
    if (receipt.sourceDocument && revisedPaidTotal > Math.round(receipt.sourceDocument.total * 100) / 100 + 0.005) return { error: "balance" as const };

    await tx.payment.update({ where: { id: receipt.payment.id }, data: { amount, method: parsed.data.method, reference: parsed.data.reference || null } });
    for (const row of calculatedRows) {
      if (row.itemId) {
        await tx.documentItem.update({ where: { id: row.itemId }, data: { description: row.description, quantity: row.quantity, quantityUnit: row.quantityUnit, unitPrice: row.unitPrice, discount: row.discount, taxRate: row.taxRate, amount: row.amount, taxAmount: row.taxAmount, total: row.total, sortOrder: row.sortOrder } });
      } else {
        await tx.documentItem.create({ data: { documentId: receipt.id, description: row.description, quantity: row.quantity, quantityUnit: row.quantityUnit, unitPrice: row.unitPrice, discount: row.discount, taxRate: row.taxRate, amount: row.amount, taxAmount: row.taxAmount, total: row.total, sortOrder: row.sortOrder } });
      }
    }
    await tx.document.update({ where: { id: receipt.id }, data: { customerId: parsed.data.customerId, terms: terms || RECEIPT_TERMS, subtotal, tax, total: amount } });
    if (receipt.sourceDocument?.type === "INVOICE") {
      const invoiceStatus = revisedPaidTotal >= receipt.sourceDocument.total - 0.005 ? "PAID" : revisedPaidTotal > 0 ? "PARTIALLY_PAID" : "ISSUED";
      await tx.document.update({ where: { id: receipt.sourceDocument.id }, data: { invoiceStatus } });
    }
    return { error: null as null, receiptNumber: receipt.number, sourceNumber: receipt.sourceDocument?.number ?? null };
  });

  if (result.error === "link") redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=unavailable`);
  if (result.error === "balance") redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=balance`);
  await prisma.auditLog.create({ data: { actorId: session.userId, action: "updated", entityType: "Receipt", entityId: parsed.data.documentId, summary: `Updated receipt ${result.receiptNumber}${result.sourceNumber ? ` linked to ${result.sourceNumber}` : ""}` } });
  redirect(`/dashboard/documents/${parsed.data.documentId}?receipt=updated`);
}

export async function updateQuotationOrInvoice(formData: FormData) {
  const session = await requirePrototypeSession();
  const documentId = String(formData.get("documentId") ?? "");
  const customerSelection = customerSelectionSchema.safeParse({
    customerId: String(formData.get("customerId") ?? ""),
    newCustomerName: formData.get("newCustomerName") ?? undefined,
    newCustomerCompany: formData.get("newCustomerCompany") ?? undefined,
    newCustomerEmail: formData.get("newCustomerEmail") ?? undefined,
    newCustomerPhone: formData.get("newCustomerPhone") ?? undefined,
  });
  const terms = sanitizeRichTextHtml(String(formData.get("terms") ?? "").trim());
  const preparedBy = String(formData.get("preparedBy") ?? "").trim();
  const quoteBody = sanitizeRichTextHtml(String(formData.get("quoteBody") ?? "").trim());
  const itemIds = formData.getAll("itemId").map(String);
  const descriptions = formData.getAll("description");
  const quantities = formData.getAll("quantity");
  const unitPrices = formData.getAll("unitPrice");
  const discounts = formData.getAll("discount");
  const taxRates = formData.getAll("taxRate");
  const path = `/dashboard/documents/${encodeURIComponent(documentId)}`;
  const target = documentId ? await prisma.document.findUnique({ where: { id: documentId }, select: { type: true } }) : null;
  const targetSection = target ? documentSection(target.type) : null;
  if (!targetSection || !(await getStaffAccess(session.userId)).sections.includes(targetSection)) redirect("/dashboard?access=denied");
  const fields = [itemIds, descriptions, quantities, unitPrices, discounts, taxRates];
  if (!documentId || !customerSelection.success || !customerSelection.data.customerId || terms.length > 8000 || preparedBy.length > 160 || quoteBody.length > 3_000_000 || !itemIds.length || itemIds.length > 100 || fields.some((values) => values.length !== itemIds.length)) redirect(`${path}?edit=invalid`);

  const rows = itemIds.map((itemId, index) => {
    const description = String(descriptions[index] ?? "").trim();
    const quantity = String(quantities[index] ?? "").trim();
    const unitPrice = String(unitPrices[index] ?? "").trim();
    const discount = String(discounts[index] ?? "").trim();
    const taxRate = String(taxRates[index] ?? "").trim();
    const hasValue = description || quantity || unitPrice || discount || taxRate;
    if (!hasValue) return null;
    return documentLineSchema.safeParse({ itemId: itemId || undefined, description, quantity, unitPrice, discount, taxRate });
  }).filter((row): row is { success: true; data: z.infer<typeof documentLineSchema> } => row !== null && row.success);

  if (rows.length === 0 || rows.some((row) => row.data.discount > (parseQuantity(row.data.quantity)?.quantity ?? 0) * row.data.unitPrice)) redirect(`${path}?edit=invalid`);
  const existingItemIds = rows.filter((row) => row.data.itemId).map((row) => row.data.itemId as string);
  if (new Set(existingItemIds).size !== existingItemIds.length) redirect(`${path}?edit=invalid`);

  const result = await prisma.$transaction(async (tx) => {
    const document = await tx.document.findUnique({ where: { id: documentId }, include: { items: { orderBy: { sortOrder: "asc" } }, payments: { select: { id: true } }, derivedDocuments: { select: { id: true }, where: { type: "INVOICE" } } } });
    if (!document || !["QUOTATION", "INVOICE"].includes(document.type)) return { status: "invalid" as const };
    if (document.type === "QUOTATION" && document.derivedDocuments.length) return { status: "locked" as const };
    if (document.type === "INVOICE" && (document.payments.length || document.invoiceStatus === "VOID")) return { status: "locked" as const };

    const existingDocumentItemIds = new Set(document.items.map((item) => item.id));
    for (const row of rows) {
      if (row.data.itemId && !existingDocumentItemIds.has(row.data.itemId)) return { status: "invalid" as const };
    }
    if (document.items.some((item) => !rows.some((row) => row.data.itemId === item.id)) && rows.some((row) => row.data.itemId)) {
      const missingItem = document.items.find((item) => !rows.some((row) => row.data.itemId === item.id));
      if (missingItem) return { status: "invalid" as const };
    }

    const selectedCustomer = await resolveCustomer(tx, customerSelection.data);
    if (!selectedCustomer) return { status: "invalid" as const };

    let subtotal = 0;
    let tax = 0;
    for (const [index, row] of rows.entries()) {
      const parsedQuantity = parseQuantity(row.data.quantity)!;
      const amount = Math.round((parsedQuantity.quantity * row.data.unitPrice - row.data.discount) * 100) / 100;
      const taxAmount = Math.round(amount * row.data.taxRate) / 100;
      const total = Math.round((amount + taxAmount) * 100) / 100;
      subtotal = Math.round((subtotal + amount) * 100) / 100;
      tax = Math.round((tax + taxAmount) * 100) / 100;
      if (row.data.itemId) {
        await tx.documentItem.update({ where: { id: row.data.itemId }, data: { description: row.data.description, quantity: parsedQuantity.quantity, quantityUnit: parsedQuantity.quantityUnit, unitPrice: row.data.unitPrice, discount: row.data.discount, taxRate: row.data.taxRate, amount, taxAmount, total, sortOrder: index } });
      } else {
        await tx.documentItem.create({
          data: {
            documentId: document.id,
            description: row.data.description,
            quantity: parsedQuantity.quantity,
            quantityUnit: parsedQuantity.quantityUnit,
            unitPrice: row.data.unitPrice,
            discount: row.data.discount,
            taxRate: row.data.taxRate,
            amount,
            taxAmount,
            total,
            sortOrder: index,
          },
        });
      }
    }

    const remainingItems = await tx.documentItem.findMany({ where: { documentId: document.id }, select: { id: true } });
    const incomingIds = new Set(rows.filter((row) => row.data.itemId).map((row) => row.data.itemId as string));
    const staleItems = remainingItems.filter((item) => !incomingIds.has(item.id));
    if (staleItems.length > 0) {
      await Promise.all(staleItems.map((item) => tx.documentItem.delete({ where: { id: item.id } })));
    }

    await tx.document.update({ where: { id: document.id }, data: { customerId: selectedCustomer.customer.id, terms, preparedBy: document.type === "QUOTATION" ? preparedBy : undefined, quoteBody: document.type === "QUOTATION" ? quoteBody || null : undefined, subtotal, tax, total: Math.round((subtotal + tax) * 100) / 100 } });
    return { status: "updated" as const, createdCustomer: selectedCustomer.created ? selectedCustomer.customer : null };
  });
  if (result.status === "invalid") redirect(`${path}?edit=invalid`);
  if (result.status === "locked") redirect(`${path}?edit=locked`);
  revalidatePath(path);
  revalidatePath("/dashboard/quotations");
  revalidatePath("/dashboard/invoices");
  const updatedDocument = await prisma.document.findUnique({ where: { id: documentId }, select: { number: true, type: true } });
  if (result.createdCustomer) await prisma.auditLog.create({ data: { actorId: session.userId, action: "created", entityType: "Customer", entityId: result.createdCustomer.id, summary: `Created customer ${result.createdCustomer.name} from a document edit` } });
  await prisma.auditLog.create({ data: { actorId: session.userId, action: "updated", entityType: "Document", entityId: documentId, summary: `Updated ${updatedDocument?.type.toLowerCase() ?? "document"} ${updatedDocument?.number ?? documentId}` } });
  redirect(`${path}?edit=updated`);
}

export async function createStaffAccount(formData: FormData) {
  const actor = await requireStaffAccountCreationSession();
  const parsed = staffAccountSchema.safeParse(Object.fromEntries(formData));
  const sections = parseStaffSections(formData);
  if (!parsed.success || !sections) redirect("/dashboard/settings?staff=invalid");

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
  if (existing) redirect("/dashboard/settings?staff=exists");

  const role = await prisma.role.upsert({
    where: { name: staffRoleName },
    create: { name: staffRoleName, description: "Prototype staff access to the workspace." },
    update: {},
    select: { id: true },
  });

  try {
    const staff = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: hashStaffPassword(parsed.data.password),
        sectionAccess: sections,
        roles: { create: { roleId: role.id } },
      },
      select: { id: true, name: true, email: true },
    });
    await prisma.auditLog.create({
      data: { actorId: actor.userId, action: "created", entityType: "User", entityId: staff.id, summary: `Created staff account for ${staff.email}`, metadata: { sectionAccess: sections } },
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      redirect("/dashboard/settings?staff=exists");
    }
    throw error;
  }

  redirect("/dashboard/settings?staff=created");
}

export async function setStaffStatus(formData: FormData) {
  const actor = await requirePrototypeAdminSession();
  const parsed = staffStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success || parsed.data.userId === actor.userId) redirect("/dashboard/settings?staff=invalid");

  const staff = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true, email: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!staff || staff.roles.some(({ role }) => role.name === adminRoleName)) redirect("/dashboard/settings?staff=invalid");

  await prisma.user.update({ where: { id: staff.id }, data: { status: parsed.data.status, sessionVersion: { increment: 1 } } });
  await prisma.auditLog.create({
    data: { actorId: actor.userId, action: parsed.data.status === "ACTIVE" ? "enabled" : "disabled", entityType: "User", entityId: staff.id, summary: `${parsed.data.status === "ACTIVE" ? "Enabled" : "Disabled"} staff account ${staff.email}` },
  });
  redirect("/dashboard/settings?staff=updated");
}

export async function updateStaffSections(formData: FormData) {
  const actor = await requirePrototypeAdminSession();
  const userId = String(formData.get("userId") ?? "");
  const sections = parseStaffSections(formData);
  if (!userId || !sections) redirect("/dashboard/settings?staff=invalid");

  const staff = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!staff || staff.roles.some(({ role }) => role.name === adminRoleName)) redirect("/dashboard/settings?staff=invalid");

  await prisma.user.update({ where: { id: staff.id }, data: { sectionAccess: sections } });
  await prisma.auditLog.create({
    data: { actorId: actor.userId, action: "updated", entityType: "User", entityId: staff.id, summary: `Updated portal sections for ${staff.email}`, metadata: { sectionAccess: sections } },
  });
  redirect("/dashboard/settings?staff=sections");
}

export async function deleteStaffAccount(formData: FormData) {
  const actor = await requirePrototypeAdminSession();
  const userId = String(formData.get("userId") ?? "").trim();
  if (!userId || userId === actor.userId) redirect("/dashboard/settings?staff=invalid");

  const staff = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!staff || !staff.roles.some(({ role }) => role.name === staffRoleName) || staff.roles.some(({ role }) => role.name === adminRoleName)) {
    redirect("/dashboard/settings?staff=invalid");
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.delete({ where: { id: staff.id } });
    await tx.auditLog.create({
      data: { actorId: actor.userId, action: "deleted", entityType: "User", entityId: staff.id, summary: `Deleted staff account ${staff.email}` },
    });
  });
  revalidatePath("/dashboard/settings");
  redirect("/dashboard/settings?staff=deleted");
}

export async function resetStaffPassword(formData: FormData) {
  const actor = await requirePrototypeAdminSession();
  const parsed = staffPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success || parsed.data.userId === actor.userId) redirect("/dashboard/settings?staff=invalid");

  const staff = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true, email: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!staff || staff.roles.some(({ role }) => role.name === adminRoleName)) redirect("/dashboard/settings?staff=invalid");

  await prisma.user.update({ where: { id: staff.id }, data: { passwordHash: hashStaffPassword(parsed.data.password), sessionVersion: { increment: 1 } } });
  await prisma.auditLog.create({
    data: { actorId: actor.userId, action: "password_reset", entityType: "User", entityId: staff.id, summary: `Reset password for staff account ${staff.email}` },
  });
  redirect("/dashboard/settings?staff=password-reset");
}

export async function updateProspectStatus(formData: FormData) {
  await requireSectionAccess("prospects");
  const parsed = prospectStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/prospects?error=invalid");
  await prisma.prospect.update({ where: { id: parsed.data.id }, data: { status: parsed.data.status } });
  redirect("/dashboard/prospects?updated=1");
}

export async function createPortfolioProject(formData: FormData) {
  const session = await requireSectionAccess("portfolio");
  const parsed = portfolioProjectSchema.safeParse({ ...Object.fromEntries(formData), category: formData.get("category") });
  if (!parsed.success) redirect("/dashboard/portfolio?error=invalid");
  const media = await preparePortfolioMedia(formData, session.userId);
  if (!media) redirect("/dashboard/portfolio?error=media");
  const project = await prisma.portfolioProject.create({
    data: {
      title: parsed.data.title,
      category: parsed.data.category,
      location: parsed.data.location || null,
      summary: parsed.data.summary,
      completionYear: typeof parsed.data.completionYear === "number" ? parsed.data.completionYear : null,
      isPublished: parsed.data.isPublished === "on",
      ...(media.length ? { media: { create: media } } : {}),
    },
  });
  await prisma.auditLog.create({ data: { actorId: session.userId, action: "created", entityType: "PortfolioProject", entityId: project.id, summary: `Added portfolio project ${project.title}` } });
  revalidatePath("/portfolio");
  redirect("/dashboard/portfolio?created=1");
}

export async function addPortfolioProjectMedia(formData: FormData) {
  const session = await requireSectionAccess("portfolio");
  const parsed = portfolioProjectMediaSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) redirect("/dashboard/portfolio?error=invalid");
  const media = await preparePortfolioMedia(formData, session.userId);
  if (!media?.length) redirect("/dashboard/portfolio?error=media");

  const project = await prisma.portfolioProject.update({
    where: { id: parsed.data.id },
    data: { media: { create: media } },
    select: { id: true, title: true },
  });
  await prisma.auditLog.create({ data: { actorId: session.userId, action: "updated", entityType: "PortfolioProject", entityId: project.id, summary: `Added media to portfolio project ${project.title}` } });
  revalidatePath("/portfolio");
  revalidatePath("/dashboard/portfolio");
  redirect("/dashboard/portfolio?media=added");
}

export async function setPortfolioProjectPublished(formData: FormData) {
  await requireSectionAccess("portfolio");
  const parsed = portfolioProjectStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/portfolio?error=invalid");
  await prisma.portfolioProject.update({ where: { id: parsed.data.id }, data: { isPublished: parsed.data.isPublished === "true" } });
  revalidatePath("/portfolio");
  redirect("/dashboard/portfolio?updated=1");
}

export async function deletePortfolioProject(formData: FormData) {
  const actor = await requireSectionAccess("portfolio");
  const parsed = portfolioProjectDeleteSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) redirect("/dashboard/portfolio?error=invalid");

  const project = await prisma.portfolioProject.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, title: true },
  });
  if (!project) redirect("/dashboard/portfolio?error=notfound");

  await prisma.$transaction([
    prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: "deleted",
        entityType: "PortfolioProject",
        entityId: project.id,
        summary: `Deleted portfolio project ${project.title}`,
      },
    }),
    prisma.portfolioProject.delete({ where: { id: project.id } }),
  ]);

  revalidatePath("/portfolio");
  revalidatePath("/dashboard/portfolio");
  redirect("/dashboard/portfolio?deleted=1");
}

export async function deletePortfolioProjects(formData: FormData) {
  const actor = await requireSectionAccess("portfolio");
  const mode = formData.get("mode");
  if (mode !== "selected" && mode !== "all") redirect("/dashboard/portfolio?error=invalid");

  let projects: { id: string; title: string }[];
  if (mode === "all") {
    projects = await prisma.portfolioProject.findMany({ select: { id: true, title: true } });
  } else {
    const submittedIds = formData.getAll("projectIds");
    if (submittedIds.some((id) => typeof id !== "string" || id.length === 0)) redirect("/dashboard/portfolio?error=invalid");
    const ids = [...new Set(submittedIds as string[])];
    if (ids.length === 0) redirect("/dashboard/portfolio?error=invalid");
    projects = await prisma.portfolioProject.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } });
    if (projects.length !== ids.length) redirect("/dashboard/portfolio?error=notfound");
  }

  if (projects.length > 0) {
    await prisma.$transaction([
      ...projects.map((project) => prisma.auditLog.create({
        data: { actorId: actor.userId, action: "deleted", entityType: "PortfolioProject", entityId: project.id, summary: `Deleted portfolio project ${project.title}` },
      })),
      prisma.portfolioProject.deleteMany({ where: { id: { in: projects.map((project) => project.id) } } }),
    ]);
  }

  revalidatePath("/portfolio");
  revalidatePath("/dashboard/portfolio");
  redirect(`/dashboard/portfolio?deleted=${projects.length}`);
}

const optionalText = (max: number) => z.string().trim().max(max).transform((value) => value || null);
const companyProfileSchema = z.object({
  name: z.string().trim().min(2).max(160),
  address: optionalText(300),
  email: z.union([z.literal(""), z.email()]).transform((value) => value || null),
  phone: optionalText(40),
  quotePrefix: z.string().trim().min(1).max(10).regex(/^[A-Za-z0-9-]+$/),
  defaultTaxRate: z.coerce.number().min(0).max(100),
  quoteValidityDays: z.coerce.number().int().min(1).max(365),
});

export async function updateCompanyProfile(formData: FormData) {
  const actor = await requireSectionAccess("company-profile");
  const parsed = companyProfileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/settings?profile=invalid");
  const { name, address, email, phone, quotePrefix, defaultTaxRate, quoteValidityDays } = parsed.data;

  await prisma.$transaction([
    prisma.companySettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }),
    prisma.companyProfile.upsert({ where: { companyId: 1 }, create: { companyId: 1, name, address, email, phone }, update: { name, address, email, phone } }),
    prisma.documentSettings.upsert({ where: { companyId: 1 }, create: { companyId: 1, quotePrefix, defaultTaxRate, quoteValidityDays }, update: { quotePrefix, defaultTaxRate, quoteValidityDays } }),
  ]);
  await prisma.auditLog.create({
    data: { actorId: actor.userId, action: "updated", entityType: "CompanyProfile", entityId: "1", summary: `Updated company profile for ${name}` },
  });
  revalidatePath("/", "layout");
  redirect("/dashboard/settings?profile=saved");
}

const whatsappSchema = z.object({
  number: z.string().trim().max(40),
  message: z.string().trim().max(500),
});

export async function updateWhatsappSettings(formData: FormData) {
  const actor = await requirePrototypeAdminSession();
  const parsed = whatsappSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/settings?whatsapp=invalid");

  // An empty number hides the WhatsApp button.
  const number = parsed.data.number === "" ? null : normalizeWhatsappNumber(parsed.data.number);
  if (parsed.data.number !== "" && !number) redirect("/dashboard/settings?whatsapp=invalid");

  await prisma.companyProfile.update({ where: { companyId: 1 }, data: { whatsappNumber: number, whatsappMessage: parsed.data.message || null } });
  await prisma.auditLog.create({
    data: { actorId: actor.userId, action: "updated", entityType: "CompanyProfile", entityId: "1", summary: number ? `Set WhatsApp number to ${number}` : "Reset WhatsApp number to the published company contact" },
  });
  revalidatePath("/", "layout");
  redirect("/dashboard/settings?whatsapp=saved");
}

async function prepareWebsiteImage(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || !value.size) return undefined;
  if (value.size > 1400 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(value.type)) throw new Error("Invalid image");
  const image = await sharp(Buffer.from(await value.arrayBuffer()), { limitInputPixels: 40_000_000 })
    .rotate().resize({ width: 1800, height: 1400, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  return "data:image/webp;base64," + image.toString("base64");
}

export async function updateWebsiteContent(formData: FormData) {
  const actor = await requireSectionAccess("portfolio");
  const parsed = z.object({
    name: z.string().trim().min(2).max(160),
    email: z.union([z.literal(""), z.email()]),
    phone: z.string().trim().max(40),
    address: z.string().trim().max(300),
    headline: z.string().trim().min(2).max(160),
    introduction: z.string().trim().max(2000),
    about: z.string().trim().max(10000),
    services: z.string().trim().max(10000),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/portfolio?content=invalid");
  let logoData: string | undefined;
  let heroData: string | undefined;
  try {
    logoData = await prepareWebsiteImage(formData.get("logo"));
    heroData = await prepareWebsiteImage(formData.get("hero"));
  } catch {
    redirect("/dashboard/portfolio?content=image");
  }
  const { name, email, phone, address, headline, introduction, about, services } = parsed.data;
  await prisma.$transaction([
    prisma.companySettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }),
    prisma.companyProfile.upsert({ where: { companyId: 1 }, create: { companyId: 1, name, email: email || null, phone: phone || null, address: address || null }, update: { name, email: email || null, phone: phone || null, address: address || null } }),
    prisma.websiteContent.upsert({ where: { id: 1 }, create: { id: 1, headline, introduction, about, services, logoData, heroData }, update: { headline, introduction, about, services, logoData, heroData } }),
    prisma.auditLog.create({ data: { actorId: actor.userId, action: "updated", entityType: "WebsiteContent", entityId: "1", summary: "Updated website content" } }),
  ]);
  revalidatePath("/", "layout");
  redirect("/dashboard/portfolio?content=saved");
}

export async function updatePortfolioProject(formData: FormData) {
  const actor = await requireSectionAccess("portfolio");
  const id = z.string().min(1).safeParse(formData.get("id"));
  const parsed = portfolioProjectSchema.safeParse({ ...Object.fromEntries(formData), category: formData.get("category") });
  if (!id.success || !parsed.success) redirect("/dashboard/portfolio?error=invalid");
  const media = await preparePortfolioMedia(formData, actor.userId);
  if (!media) redirect("/dashboard/portfolio?error=media");
  const existing = await prisma.portfolioProject.findUnique({ where: { id: id.data }, select: { id: true } });
  if (!existing) redirect("/dashboard/portfolio?error=notfound");
  await prisma.portfolioProject.update({ where: { id: id.data }, data: {
    title: parsed.data.title, category: parsed.data.category, summary: parsed.data.summary,
    location: parsed.data.location || null, completionYear: typeof parsed.data.completionYear === "number" ? parsed.data.completionYear : null,
    isPublished: parsed.data.isPublished === "on", ...(media.length ? { media: { create: media } } : {}),
  } });
  await prisma.auditLog.create({ data: { actorId: actor.userId, action: "updated", entityType: "PortfolioProject", entityId: id.data, summary: "Updated portfolio project " + parsed.data.title } });
  revalidatePath("/portfolio");
  redirect("/dashboard/portfolio?updated=1");
}

export async function setPortfolioMediaActive(formData: FormData) {
  await requireSectionAccess("portfolio");
  const parsed = z.object({ projectId: z.string().min(1), mediaId: z.string().min(1), active: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/dashboard/portfolio?error=invalid");
  await prisma.media.updateMany({ where: { id: parsed.data.mediaId, portfolioProjectId: parsed.data.projectId }, data: { isActive: parsed.data.active === "true" } });
  revalidatePath("/portfolio");
  redirect("/dashboard/portfolio?updated=1");
}
