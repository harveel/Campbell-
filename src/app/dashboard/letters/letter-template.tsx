"use client";

import { useState } from "react";
import { RichTextEditor } from "@/components/rich-text-editor";

type Company = { name: string; address: string; phone: string; email: string; };

export default function LetterTemplate({ company }: { company: Company }) {
  const [recipient, setRecipient] = useState("");
  const [date, setDate] = useState(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("<p></p>");
  const [closing, setClosing] = useState("Yours faithfully,");
  const [sender, setSender] = useState("");
  const contact = { phone: company.phone || "0757 773 418 / 0726 926 400", email: company.email || "campbelltechservice@gmail.com", address: company.address || "Utawala, Opposite Roseville Heights, 100 m behind Oil Max Petrol Station" };
  return <div className="letter-builder">
    <div className="letter-builder-actions"><span>Edit the letter below. Paste formatted text or use the toolbar to style it.</span><button className="dashboard-button" type="button" onClick={() => window.print()}>Print / Save as PDF</button></div>
    <article className="letter-paper letter-paper-editor" aria-label="Editable company letter">
      <header className="letter-company"><div><strong>{company.name}</strong><span>{contact.address}</span><span>{contact.email} · {contact.phone}</span></div><img src="/campbell-logo.png" alt={`${company.name} logo`} /></header>
      <div className="letter-rule" />
      <div className="letter-meta-fields"><label>Date<input value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Recipient<input value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="Recipient name and address" /></label><label>Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Letter subject" /></label></div>
      <div className="letter-recipient-preview">{recipient && <strong>{recipient}</strong>}{subject && <strong>RE: {subject}</strong>}</div>
      <RichTextEditor label="Letter text" value={body} onChange={setBody} minHeight={400} />
      <div className="letter-signoff"><label>Closing<input value={closing} onChange={(event) => setClosing(event.target.value)} /></label><label>Prepared By<input value={sender} onChange={(event) => setSender(event.target.value)} placeholder="Name and title" /></label></div>
      <footer className="letter-footer"><span>{company.name}</span></footer>
    </article>
  </div>;
}
