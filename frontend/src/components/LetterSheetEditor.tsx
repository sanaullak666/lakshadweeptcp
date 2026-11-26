import React from 'react';
import { RichTextEditor } from './RichTextEditor';

export interface LetterSheetValue {
  title: string;
  badgeLabel: string;
  toBlock: string;
  subject: string;
  reference: string;
  bodyHtml: string;
  copyToText: string;
  autoWrapper: boolean;
}

interface LetterSheetEditorProps {
  value: LetterSheetValue;
  onChange: (next: LetterSheetValue) => void;
}

export const LetterSheetEditor: React.FC<LetterSheetEditorProps> = ({ value, onChange }) => {
  return (
    <div className="bg-slate-100 p-3 sm:p-5 rounded-xl border border-slate-200 space-y-4">
      {/* Top Meta Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white p-3.5 rounded-lg border border-slate-200">
        <div className="sm:col-span-2">
          <label className="block font-semibold text-slate-700 mb-1">
            Letter Heading / Title <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            required
            placeholder="e.g. Objections to the Draft Rules, 2026"
            value={value.title}
            onChange={e => onChange({ ...value, title: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Short Label (Tab/Badge)</label>
          <input
            type="text"
            placeholder="e.g. Board Rules"
            value={value.badgeLabel}
            onChange={e => onChange({ ...value, badgeLabel: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
          />
        </div>
      </div>

      {/* A4 Paper Letter Sheet */}
      <div className="bg-white border border-slate-300 rounded-lg shadow-sm p-5 sm:p-8 font-serif text-sm text-black space-y-4">
        {value.autoWrapper ? (
          <>
            {/* Centered Official Heading */}
            <div className="text-center border-b border-slate-200 pb-3 space-y-1">
              <p className="font-bold text-base uppercase tracking-wide m-0">OBJECTIONS AND SUGGESTIONS</p>
              <p className="font-bold text-sm text-slate-800 m-0">
                {value.title || 'Enter Letter Title Above'}
              </p>
            </div>

            {/* Auto-Filled From Block */}
            <div className="bg-blue-50/50 border border-dashed border-blue-300 rounded-lg p-3 text-xs font-sans text-slate-600 space-y-0.5">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-gov-blue uppercase text-[10px] tracking-wider">
                  From: (Automatically Filled From Applicant Form)
                </span>
              </div>
              <p className="font-serif text-slate-800">[Applicant Full Name]</p>
              <p className="font-serif text-slate-700">[Relationship &amp; Parent / Spouse Name]</p>
              <p className="font-serif text-slate-700">[House / Address, Island / City – PIN Code]</p>
              <p className="font-serif text-slate-700">Email: [Applicant Email] &bull; Phone: [Applicant Mobile]</p>
            </div>

            {/* To Block */}
            <div className="space-y-1">
              <label className="block font-bold text-xs uppercase tracking-wide text-slate-700 font-sans">
                To: (Recipient Authority Address)
              </label>
              <textarea
                rows={3}
                placeholder="The Director (Urban Development)&#10;Department of Urban Development&#10;Kavaratti – 682 555 (email: ...)"
                value={value.toBlock}
                onChange={e => onChange({ ...value, toBlock: e.target.value })}
                className="w-full px-3 py-2 text-sm font-serif border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
              />
            </div>

            {/* Mode, Subject & Reference */}
            <div className="space-y-2.5 text-xs sm:text-sm">
              <p className="text-slate-800">
                <strong>Mode:</strong> By email and by registered post with acknowledgment due
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <strong className="shrink-0">Subject:</strong>
                <input
                  type="text"
                  placeholder="Enter formal subject line..."
                  value={value.subject}
                  onChange={e => onChange({ ...value, subject: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-sm font-serif border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-gov-blue"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <strong className="shrink-0">Reference:</strong>
                <input
                  type="text"
                  placeholder="Public notice / notification reference (optional)"
                  value={value.reference}
                  onChange={e => onChange({ ...value, reference: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-sm font-serif border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-gov-blue"
                />
              </div>
            </div>

            <p className="pt-1 font-serif">Sir/Madam,</p>

            {/* Letter Body Rich Text Editor */}
            <div>
              <RichTextEditor
                value={value.bodyHtml}
                onChange={html => onChange({ ...value, bodyHtml: html })}
                showPlaceholders={true}
                placeholder="Type or paste the numbered paragraphs and grounds of your objection letter here..."
              />
            </div>

            {/* Auto-Filled Closing & Signature */}
            <div className="bg-blue-50/50 border border-dashed border-blue-300 rounded-lg p-3 grid grid-cols-2 gap-4 text-xs text-slate-700">
              <div className="space-y-1 font-serif">
                <p>Place: [Applicant Place]</p>
                <p>Date: [Submission Date]</p>
              </div>
              <div className="space-y-1 font-serif">
                <p>Yours faithfully,</p>
                <p className="italic text-slate-500 py-1">[Applicant Digital Signature]</p>
                <p className="font-bold">([Applicant Full Name])</p>
              </div>
            </div>

            {/* Copy To Block */}
            <div className="space-y-1 pt-2 border-t border-slate-200">
              <label className="block font-bold text-xs uppercase tracking-wide text-slate-700 font-sans">
                Copy to: (Optional &mdash; One recipient per line)
              </label>
              <textarea
                rows={2}
                placeholder="1. The Administrator...&#10;2. The Secretary..."
                value={value.copyToText}
                onChange={e => onChange({ ...value, copyToText: e.target.value })}
                className="w-full px-3 py-2 text-sm font-serif border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
              />
            </div>
          </>
        ) : (
          /* Visual Full-Letter Editor (for legacy full-document templates — still ZERO raw HTML!) */
          <div className="space-y-2">
            <p className="text-xs font-sans text-slate-500 bg-slate-50 p-2 rounded border border-slate-200">
              Edit the full formatted letter directly below (applicant details and signature placeholders are preserved automatically).
            </p>
            <RichTextEditor
              value={value.bodyHtml}
              onChange={html => onChange({ ...value, bodyHtml: html })}
              showPlaceholders={true}
              minHeightClass="min-h-[360px]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
