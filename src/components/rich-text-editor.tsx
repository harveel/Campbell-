"use client";

import { useRef, useState } from "react";

const formats: Array<[string, string, string?]> = [
  ["Bold", "bold"], ["Italic", "italic"], ["Underline", "underline"],
  ["Align left", "justifyLeft"], ["Align center", "justifyCenter"], ["Align right", "justifyRight"],
  ["Bulleted list", "insertUnorderedList"], ["Numbered list", "insertOrderedList"], ["Outdent", "outdent"], ["Indent", "indent"],
  ["Undo", "undo"], ["Redo", "redo"],
];

export function RichTextEditor({ value, onChange, label = "Letter text", minHeight = 180, name }: { value: string; onChange: (value: string) => void; label?: string; minHeight?: number; name?: string }) {
  const editorRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const run = (command: string, argument?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, argument);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };
  const addImage = (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { window.alert("Choose an image smaller than 2 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const insert = (dataUrl: string) => {
        editorRef.current?.focus();
        document.execCommand("insertImage", false, dataUrl);
        if (editorRef.current) onChange(editorRef.current.innerHTML);
      };
      if (file.type === "image/png" || file.type === "image/jpeg") { insert(reader.result); return; }
      const image = new Image();
      image.onload = () => {
        const canvas = window.document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext("2d")?.drawImage(image, 0, 0);
        insert(canvas.toDataURL("image/png"));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
    if (uploadRef.current) uploadRef.current.value = "";
  };
  return <div className="rich-editor-block">
    {name && <input type="hidden" name={name} value={value} />}
    <label className="rich-editor-label">{label}</label>
    <div className="rich-toolbar" role="toolbar" aria-label={`${label} formatting`}>
      {formats.slice(0, 3).map(([title, command]) => <button key={command} type="button" title={title} aria-label={title} onMouseDown={(event) => event.preventDefault()} onClick={() => run(command)}>{title === "Bold" ? <b>B</b> : title === "Italic" ? <i>I</i> : <u>U</u>}</button>)}
      <label className="rich-toolbar-select">Size<select aria-label="Font size" defaultValue="12" onChange={(event) => run("fontSize", event.target.value === "10" ? "2" : event.target.value === "14" ? "4" : event.target.value === "16" ? "5" : event.target.value === "18" ? "6" : "3")}><option value="10">10 pt</option><option value="12">12 pt</option><option value="14">14 pt</option><option value="16">16 pt</option><option value="18">18 pt</option></select></label>
      <select aria-label="Font family" className="rich-font-family" defaultValue="Arial" onChange={(event) => run("fontName", event.target.value)}><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Tahoma">Tahoma</option><option value="Verdana">Verdana</option><option value="Times New Roman">Times New Roman</option></select>
      {formats.slice(3, 10).map(([title, command]) => <button key={command} type="button" title={title} aria-label={title} onMouseDown={(event) => event.preventDefault()} onClick={() => run(command)}>{title === "Align left" ? "←" : title === "Align center" ? "↔" : title === "Align right" ? "→" : title === "Bulleted list" ? "• List" : title === "Numbered list" ? "1. List" : title}</button>)}
      <label className="rich-color-label">Text color<input type="color" aria-label="Text color" defaultValue="#142b46" onChange={(event) => run("foreColor", event.target.value)} /></label>
      {formats.slice(10).map(([title, command]) => <button key={command} type="button" title={title} aria-label={title} onMouseDown={(event) => event.preventDefault()} onClick={() => run(command)}>{title}</button>)}
    </div>
    <div className="rich-attach-row"><button type="button" className="rich-attach-button" onClick={() => uploadRef.current?.click()}>Attach image</button><input ref={uploadRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(event) => addImage(event.target.files?.[0])} /><small>PNG, JPEG, GIF or WebP · up to 2 MB</small></div>
    <div ref={editorRef} className="rich-editable" contentEditable suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline="true" data-placeholder="Write here, or paste formatted text from another app…" style={{ minHeight }} dangerouslySetInnerHTML={{ __html: value }} onInput={(event) => onChange(event.currentTarget.innerHTML)} />
  </div>;
}

export function RichTextInput({ name, defaultValue, label, minHeight }: { name: string; defaultValue: string; label: string; minHeight?: number }) {
  const [value, setValue] = useState(defaultValue);
  return <RichTextEditor name={name} value={value} onChange={setValue} label={label} minHeight={minHeight} />;
}
