export interface ReplacementData {
  fullName: string;
  relationship?: string;
  parentSpouseName?: string;
  houseName?: string;
  island?: string;
  pinCode?: string;
  address?: string;
  city?: string;
  state?: string;
  email: string;
  phone: string;
  place: string;
  date: string;
  signatureHtml: string;
  customRemarks?: string;
  customFields?: Record<string, string>;
}

export interface WrappedLetterOptions {
  title: string;
  toBlock: string;
  subject: string;
  reference?: string;
  bodyHtml: string;
  copyTo?: string[];
  allowCustomRemarks?: boolean;
}

export function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Wraps an admin-authored letter body with standard formal From, To, Subject,
 * Reference, Signature, and Copy-To blocks so admins don't need to write HTML boilerplate.
 */
export function assembleWrappedLetterHtml(options: WrappedLetterOptions): string {
  const toLines = (options.toBlock || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => `<p style="margin: 0 0 2pt 0;">${escapeHtml(l)}</p>`)
    .join('\n');

  const copyToList = (options.copyTo || []).map(c => c.trim()).filter(Boolean);
  const copyToSection =
    copyToList.length > 0
      ? `
  <div style="margin-top: 20pt; border-top: 1px solid #e2e8f0; padding-top: 10pt;">
    <p style="margin: 0 0 4pt 0; font-weight: bold;">Copy to:</p>
    ${copyToList
      .map((item, idx) => `<p style="margin: 0 0 2pt 0;">${idx + 1}. ${escapeHtml(item)}</p>`)
      .join('\n')}
  </div>`
      : '';

  const refBlock = options.reference?.trim()
    ? `<p style="margin: 0 0 14pt 0; text-align: justify;"><strong>Reference:</strong> ${escapeHtml(options.reference.trim())}</p>`
    : '';

  const remarksBlock = options.allowCustomRemarks ? `\n  {{CUSTOM_REMARKS_BLOCK}}\n` : '';

  return `
<div class="legal-doc" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.45; color: #000;">
  <style>
    .letter-body-content p, .letter-body-content div { margin: 0 0 8pt 0; }
    .letter-body-content ul, .letter-body-content ol { margin: 0 0 10pt 0; padding-left: 22pt; }
    .letter-body-content li { margin-bottom: 4pt; }
    .letter-body-content table { width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10.5pt; }
    .letter-body-content th, .letter-body-content td { border: 1px solid #000; padding: 5pt 6pt; text-align: left; vertical-align: top; }
  </style>
  <div style="text-align: center; margin-bottom: 18pt;">
    <p style="font-weight: bold; font-size: 14pt; margin: 0 0 4pt 0; text-transform: uppercase;">OBJECTIONS AND SUGGESTIONS</p>
    <p style="font-weight: bold; font-size: 12pt; margin: 0;">${escapeHtml(options.title)}</p>
  </div>

  <p style="margin: 0 0 2pt 0; font-weight: bold;">From:</p>
  <p style="margin: 0 0 2pt 0;">{{FULL_NAME}}</p>
  {{PARENT_LINE_HTML}}
  <p style="margin: 0 0 2pt 0;">{{FULL_ADDRESS_LINE}}</p>
  <p style="margin: 0 0 2pt 0;">Email: {{EMAIL}}</p>
  <p style="margin: 0 0 14pt 0;">Phone: {{PHONE}}</p>

  ${toLines ? `<p style="margin: 0 0 2pt 0; font-weight: bold;">To:</p>\n  <div style="margin: 0 0 14pt 0;">${toLines}</div>` : ''}

  <p style="margin: 0 0 6pt 0;"><strong>Mode:</strong> By email and by registered post with acknowledgment due</p>
  <p style="margin: 0 0 6pt 0; text-align: justify;"><strong>Subject:</strong> ${escapeHtml(options.subject || options.title)}</p>
  ${refBlock}

  <p style="margin: 0 0 8pt 0;">Sir/Madam,</p>

  <div class="letter-body-content" style="text-align: justify;">
    ${options.bodyHtml || ''}
  </div>
  ${remarksBlock}

  <table style="width: 100%; margin-top: 24pt; border-collapse: collapse;">
    <tr>
      <td style="width: 50%; vertical-align: bottom; text-align: left;">
        <p style="margin: 0 0 4pt 0;">Place: {{PLACE}}</p>
        <p style="margin: 0;">Date: {{DATE}}</p>
      </td>
      <td style="width: 50%; vertical-align: bottom; text-align: left; padding-left: 20pt;">
        <p style="margin: 0 0 6pt 0;">Yours faithfully,</p>
        <div class="signature-container" style="height: 55px; margin: 4pt 0;">
          {{SIGNATURE}}
        </div>
        <p style="margin: 4pt 0 0 0; font-weight: bold;">({{FULL_NAME}})</p>
      </td>
    </tr>
  </table>
  ${copyToSection}
</div>`.trim();
}

export function replacePlaceholders(templateHtml: string, data: ReplacementData): string {
  let result = templateHtml || '';

  const parentLineText =
    data.relationship && data.parentSpouseName
      ? `${data.relationship} ${data.parentSpouseName}`
      : data.parentSpouseName || '';

  const parentLineHtml = parentLineText
    ? `<p style="margin: 0 0 2pt 0;">${escapeHtml(parentLineText)}</p>`
    : '';

  const addressParts: string[] = [];
  if (data.houseName) addressParts.push(data.houseName);
  if (data.address && data.address !== data.houseName) addressParts.push(data.address);
  if (data.island) {
    addressParts.push(data.island);
    addressParts.push('Union Territory of Lakshadweep');
  } else {
    if (data.city) addressParts.push(data.city);
    if (data.state) addressParts.push(data.state);
  }
  const fullAddressLine =
    addressParts.join(', ') + (data.pinCode ? ` – ${data.pinCode}` : '');

  const customRemarksHtml = data.customRemarks?.trim()
    ? `<div style="margin: 12pt 0; padding: 8pt 10pt; border-left: 2px solid #000;">
        <p style="margin: 0 0 4pt 0; font-weight: bold;">Additional Grounds / Remarks by the Undersigned:</p>
        <p style="margin: 0; text-align: justify; white-space: pre-line;">${escapeHtml(data.customRemarks.trim())}</p>
      </div>`
    : '';

  result = result.replace(/\{\{PARENT_LINE_HTML\}\}/g, parentLineHtml);
  result = result.replace(/\{\{FULL_ADDRESS_LINE\}\}/g, escapeHtml(fullAddressLine));
  result = result.replace(/\{\{CUSTOM_REMARKS_BLOCK\}\}/g, customRemarksHtml);
  result = result.replace(/\{\{CUSTOM_REMARKS\}\}/g, escapeHtml(data.customRemarks || ''));

  result = result.replace(/\{\{FULL_NAME\}\}/g, escapeHtml(data.fullName));
  result = result.replace(/\{\{RELATIONSHIP\}\}/g, escapeHtml(data.relationship || ''));
  result = result.replace(/\{\{PARENT_SPOUSE_NAME\}\}/g, escapeHtml(data.parentSpouseName || ''));
  result = result.replace(/\{\{HOUSE_NAME\}\}/g, escapeHtml(data.houseName || data.address || ''));
  result = result.replace(/\{\{ISLAND\}\}/g, escapeHtml(data.island || data.city || ''));
  result = result.replace(/\{\{PIN_CODE\}\}/g, escapeHtml(data.pinCode || ''));
  result = result.replace(/\{\{ADDRESS\}\}/g, escapeHtml(data.address || data.houseName || ''));
  result = result.replace(/\{\{CITY\}\}/g, escapeHtml(data.city || data.island || ''));
  result = result.replace(/\{\{STATE\}\}/g, escapeHtml(data.state || ''));
  result = result.replace(/\{\{EMAIL\}\}/g, escapeHtml(data.email));
  result = result.replace(/\{\{PHONE\}\}/g, escapeHtml(data.phone));
  result = result.replace(/\{\{PLACE\}\}/g, escapeHtml(data.place));
  result = result.replace(/\{\{DATE\}\}/g, escapeHtml(data.date));

  // Replace any dynamic custom field placeholders {{KEY}}
  if (data.customFields && typeof data.customFields === 'object') {
    for (const [key, val] of Object.entries(data.customFields)) {
      const normalizedKey = key.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const regex = new RegExp(`\\{\\{${normalizedKey}\\}\\}`, 'g');
      result = result.replace(regex, escapeHtml(String(val ?? '')));
    }
  }

  // Note: signatureHtml is safe HTML (an img tag with base64 data)
  result = result.replace(/\{\{SIGNATURE\}\}/g, data.signatureHtml);

  return result;
}
