"use client";

import { useState } from "react";
import { createQuotation } from "@/app/dashboard/actions";
import CustomerSelect, { type CustomerOption } from "@/components/customer-select";
import LineItemEditor from "@/components/line-item-editor";
import { RichTextEditor } from "@/components/rich-text-editor";
import { QUOTATION_INVOICE_TERMS } from "@/lib/document-terms";

export default function QuotationForm({ customers, defaultTaxRate, preparedBy }: { customers: CustomerOption[]; defaultTaxRate: number; preparedBy: string }) {
  const [quoteBody, setQuoteBody] = useState("");
  return <form action={createQuotation} className="prototype-form quotation-form">
    <CustomerSelect customers={customers} />
    <label className="quotation-terms line-item-full-width">Terms<textarea name="terms" maxLength={8000} rows={4} defaultValue={QUOTATION_INVOICE_TERMS} /></label>
    <div className="quotation-introduction line-item-full-width"><RichTextEditor name="quoteBody" value={quoteBody} onChange={setQuoteBody} label="Quotation text" minHeight={220} /><label className="quotation-prepared-by">Prepared By<input name="preparedBy" maxLength={160} defaultValue={preparedBy} placeholder="Enter name" /></label></div>
    <div className="line-item-full-width"><LineItemEditor defaultTaxRate={defaultTaxRate} /></div>
    <button className="dashboard-button" type="submit">Create quotation</button>
  </form>;
}
