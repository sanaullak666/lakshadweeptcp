import React, { useEffect, useRef } from 'react';
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  AlignLeft,
  AlignJustify,
  Heading2,
  Table,
  RemoveFormatting
} from 'lucide-react';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  showPlaceholders?: boolean;
  customFieldKeys?: string[];
  minHeightClass?: string;
}

const DEFAULT_PLACEHOLDERS = [
  { label: 'Full Name', token: '{{FULL_NAME}}' },
  { label: 'Relationship', token: '{{RELATIONSHIP}}' },
  { label: 'Parent/Spouse', token: '{{PARENT_SPOUSE_NAME}}' },
  { label: 'Address', token: '{{ADDRESS}}' },
  { label: 'Island/City', token: '{{CITY}}' },
  { label: 'PIN Code', token: '{{PIN_CODE}}' },
  { label: 'Phone', token: '{{PHONE}}' },
  { label: 'Email', token: '{{EMAIL}}' },
  { label: 'Place', token: '{{PLACE}}' },
  { label: 'Date', token: '{{DATE}}' },
  { label: 'Signature', token: '{{SIGNATURE}}' }
];

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write or paste your formal objection paragraphs here...',
  showPlaceholders = true,
  customFieldKeys = [],
  minHeightClass = 'min-h-[240px]'
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const initializedRef = useRef<boolean>(false);
  const lastEmittedRef = useRef<string>('');

  useEffect(() => {
    if (!editorRef.current) return;
    if (!initializedRef.current) {
      editorRef.current.innerHTML = value || '';
      lastEmittedRef.current = value || '';
      initializedRef.current = true;
      return;
    }
    if (value !== lastEmittedRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || '';
      lastEmittedRef.current = value || '';
    }
  }, [value]);

  const emitChange = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    lastEmittedRef.current = html;
    onChange(html);
  };

  const exec = (command: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, val);
    emitChange();
  };

  const insertToken = (token: string) => {
    editorRef.current?.focus();
    document.execCommand('insertText', false, token);
    emitChange();
  };

  const insertSampleTable = () => {
    editorRef.current?.focus();
    const tableHtml = `
      <table class="content-table" style="width:100%; border-collapse:collapse; margin:10pt 0;">
        <thead>
          <tr>
            <th style="border:1px solid #000; padding:5pt;">Rule / Clause</th>
            <th style="border:1px solid #000; padding:5pt;">Objection</th>
            <th style="border:1px solid #000; padding:5pt;">Amendment Sought</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border:1px solid #000; padding:5pt;">Rule ...</td>
            <td style="border:1px solid #000; padding:5pt;">Enter objection...</td>
            <td style="border:1px solid #000; padding:5pt;">Enter suggestion...</td>
          </tr>
        </tbody>
      </table><p><br/></p>`;
    document.execCommand('insertHTML', false, tableHtml);
    emitChange();
  };

  return (
    <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
      {/* Formatting Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1.5 flex flex-wrap items-center gap-1">
        <button type="button" onClick={() => exec('bold')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Bold">
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('italic')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Italic">
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('underline')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Underline">
          <Underline className="w-3.5 h-3.5" />
        </button>
        <span className="w-px h-4 bg-slate-300 mx-1" />
        <button type="button" onClick={() => exec('formatBlock', '<h4>')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Section Heading">
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertUnorderedList')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Bullet List">
          <List className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertOrderedList')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Numbered List">
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={insertSampleTable} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Insert Amendment Table">
          <Table className="w-3.5 h-3.5" />
        </button>
        <span className="w-px h-4 bg-slate-300 mx-1" />
        <button type="button" onClick={() => exec('justifyLeft')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Align Left">
          <AlignLeft className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyFull')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Justify Text">
          <AlignJustify className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('removeFormat')} className="p-1.5 rounded hover:bg-slate-200 text-slate-700" title="Clear Formatting">
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Optional Applicant Field Chips */}
      {showPlaceholders && (
        <div className="bg-blue-50/60 border-b border-slate-200 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Insert Applicant Field:</span>
          {DEFAULT_PLACEHOLDERS.map(p => (
            <button
              key={p.token}
              type="button"
              onClick={() => insertToken(p.token)}
              className="px-2 py-0.5 bg-white hover:bg-gov-blue hover:text-white border border-slate-300 rounded text-[10px] font-semibold text-slate-700 transition-colors"
            >
              + {p.label}
            </button>
          ))}
          {customFieldKeys.map(k => {
            const tok = `{{${k.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}}}`;
            return (
              <button
                key={tok}
                type="button"
                onClick={() => insertToken(tok)}
                className="px-2 py-0.5 bg-amber-50 hover:bg-amber-600 hover:text-white border border-amber-300 rounded text-[10px] font-semibold text-amber-800 transition-colors"
              >
                + {k}
              </button>
            );
          })}
        </div>
      )}

      {/* Editable Letter Canvas */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emitChange}
        className={`${minHeightClass} max-h-[420px] overflow-y-auto p-4 text-[14px] font-serif leading-relaxed text-black focus:outline-none [&_p]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-black [&_th]:p-1.5 [&_td]:border [&_td]:border-black [&_td]:p-1.5 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400`}
      />
    </div>
  );
};
