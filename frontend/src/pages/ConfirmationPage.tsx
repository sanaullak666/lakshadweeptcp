import React, { useEffect, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Check,
  Eye,
  Printer,
  ArrowRight,
  FileText,
  ShieldCheck,
  AlertCircle,
  Mail,
  Send,
  X,
  ExternalLink,
  Download
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { SubmissionResult } from '../types';
import { downloadLetterAsPdf } from '../utils/pdfDownloader';

export const ConfirmationPage: React.FC = () => {
  const location = useLocation();
  const submissionResult = location.state?.submissionResult as SubmissionResult | undefined;

  const [copied, setCopied] = useState<boolean>(false);
  const [showModal, setShowModal] = useState<boolean>(true);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);
  const [copiedSubject, setCopiedSubject] = useState<boolean>(false);
  const [downloadingNum, setDownloadingNum] = useState<number | null>(null);

  useEffect(() => {
    if (submissionResult) {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 }
      });
    }
  }, [submissionResult]);

  if (!submissionResult) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-800">No Active Submission Found</h2>
        <p className="text-xs text-slate-500">
          If you have already submitted your objections, you can track them using your Submission ID.
        </p>
        <div className="pt-4 flex justify-center gap-3">
          <Link to="/" className="px-4 py-2 bg-gov-blue text-white rounded text-sm font-semibold hover:bg-gov-navy">
            Browse Open Objections
          </Link>
          <Link to="/track" className="px-4 py-2 border border-slate-300 rounded text-sm font-semibold hover:bg-slate-50 text-slate-700">
            Track by ID
          </Link>
        </div>
      </div>
    );
  }

  const { submissionId, submissionDate, applicant, letters, campaign, zipDownloadUrl } = submissionResult;

  const campaignTitle = campaign?.title || 'Public Objection Consultation';
  const emailTarget = campaign?.targetAuthorityEmail || '';
  const emailSubject = campaign?.emailSubject || `Objections - ${submissionId} - ${applicant.fullName}`;
  const emailBody = `Respected Sir/Madam,\n\nPlease find attached my formal objection letter(s) regarding ${campaignTitle}.\n\nSubmission Reference ID: ${submissionId}\nApplicant Name: ${applicant.fullName}\nSubmission Date: ${submissionDate}\n\nKindly acknowledge receipt.\n\nYours sincerely,\n${applicant.fullName}\n${applicant.phone}`;

  const mailtoUrl = emailTarget
    ? `mailto:${emailTarget}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`
    : `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

  const handleCopyId = () => {
    navigator.clipboard.writeText(submissionId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyEmail = () => {
    if (!emailTarget) return;
    navigator.clipboard.writeText(emailTarget);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const handleCopySubject = () => {
    navigator.clipboard.writeText(emailSubject);
    setCopiedSubject(true);
    setTimeout(() => setCopiedSubject(false), 2000);
  };

  const handleDownloadPdf = async (letter: SubmissionResult['letters'][number]) => {
    setDownloadingNum(letter.letterNumber);
    try {
      const safeName = (applicant.fullName || 'Applicant').replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadLetterAsPdf(
        letter.finalHtml || letter.viewUrl,
        `Objection_Letter_${letter.letterNumber}_${submissionId}_${safeName}.pdf`,
        letter.downloadUrl
      );
    } catch {
      alert('Failed to generate PDF. Please use the Print button and choose Save as PDF.');
    } finally {
      setDownloadingNum(null);
    }
  };

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10 space-y-8">
      {/* Modal Popup Window */}
      {showModal && emailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-gov-navy to-gov-blue text-white p-5 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5 text-gov-gold" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-gov-gold block">
                    Important Statutory Action Required
                  </span>
                  <h3 className="text-base sm:text-lg font-bold">
                    Email Your Objection {letters.length === 1 ? 'Letter' : 'Letters'} to the Authority
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              <p className="text-slate-600 text-xs sm:text-sm">
                Your {letters.length} formal objection {letters.length === 1 ? 'letter has' : 'letters have'} been registered for{' '}
                <strong>{campaignTitle}</strong>. Please save/print each letter and email them directly to ensure they are officially recorded.
              </p>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 text-xs text-slate-700">
                <div>
                  <strong>1. Save Each Letter:</strong> Use <strong>Print</strong> (&ldquo;Save as PDF&rdquo;) or <strong>Download PDF</strong> below.
                </div>
                <div>
                  <strong>2. Email To:</strong>
                  <div className="mt-1 flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-slate-900 bg-white px-2.5 py-1 border border-amber-300 rounded text-xs select-all">
                      {emailTarget}
                    </span>
                    <button
                      onClick={handleCopyEmail}
                      className="px-2.5 py-1 bg-white hover:bg-amber-100 border border-amber-300 rounded text-[11px] font-semibold text-slate-700 flex items-center gap-1"
                    >
                      {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedEmail ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Recommended Email Subject:</span>
                  <button onClick={handleCopySubject} className="text-gov-blue hover:underline text-[11px] font-medium flex items-center gap-1">
                    {copiedSubject ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSubject ? 'Copied' : 'Copy Subject'}</span>
                  </button>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 break-all">
                  {emailSubject}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <a
                  href={mailtoUrl}
                  className="flex-1 py-2.5 px-4 bg-gov-blue hover:bg-gov-navy text-white text-xs sm:text-sm font-semibold rounded-lg flex items-center justify-center gap-2 shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  <span>Open Email App to Send</span>
                </a>
                <button
                  onClick={() => setShowModal(false)}
                  className="py-2.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg"
                >
                  View &amp; Print Below
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Banner */}
      <div className="bg-white rounded-xl border border-emerald-200 p-6 md:p-8 shadow-sm text-center space-y-3">
        <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          Your objection has been submitted successfully.
        </h1>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          {letters.length} formal objection {letters.length === 1 ? 'letter has' : 'letters have'} been prepared for{' '}
          <strong>{campaignTitle}</strong>.
        </p>

        <div className="bg-slate-50 border-2 border-dashed border-gov-blue/40 rounded-xl p-4 max-w-md mx-auto mt-4">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">
            Official Submission Reference ID
          </span>
          <div className="flex items-center justify-center gap-3">
            <span className="font-mono text-2xl font-extrabold text-gov-blue tracking-wider">
              {submissionId}
            </span>
            <button
              onClick={handleCopyId}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-white text-slate-600"
              title="Copy Submission ID"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Keep this Reference ID for tracking and future downloads.
          </span>
        </div>
      </div>

      {/* Authority Email Reminder */}
      {emailTarget && (
        <div className="bg-amber-50/80 border-2 border-amber-300 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200 pb-3">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <Mail className="w-4 h-4 text-amber-600" />
              <span>Email Your Saved {letters.length === 1 ? 'Letter' : 'Letters'} to the Authority</span>
            </div>
            <button
              onClick={() => setShowModal(true)}
              className="text-xs text-gov-blue hover:underline font-semibold flex items-center gap-1"
            >
              <span>View Instructions</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-white border border-amber-300 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-500 font-medium">Official Email:</span>
              <span className="font-mono font-bold text-slate-900 text-xs sm:text-sm select-all">{emailTarget}</span>
            </div>
            <button
              onClick={handleCopyEmail}
              className="px-3 py-1.5 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5"
            >
              {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedEmail ? 'Copied' : 'Copy Email'}</span>
            </button>
            <a
              href={mailtoUrl}
              className="px-3.5 py-1.5 bg-gov-blue hover:bg-gov-navy text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Compose Email</span>
            </a>
          </div>
        </div>
      )}

      {/* Dynamic Generated Documents Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-gov-blue" />
            <span>Generated Objection Letters</span>
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2.5 py-1 rounded-full">
              {letters.length} {letters.length === 1 ? 'Letter' : 'Letters'} Created
            </span>
            {letters.length > 1 && zipDownloadUrl && (
              <a
                href={zipDownloadUrl}
                download
                className="px-3 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded-full text-xs font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download ZIP</span>
              </a>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {letters.map(letter => (
            <div
              key={letter.letterNumber}
              className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 bg-blue-50 text-gov-blue rounded border border-blue-200">
                    OBJECTION LETTER {letter.letterNumber}
                  </span>
                  {letter.badgeLabel && (
                    <span className="text-xs text-slate-400 font-mono">{letter.badgeLabel}</span>
                  )}
                </div>
                <h3 className="font-bold text-slate-900 text-sm md:text-base">{letter.title}</h3>
                <p className="text-xs text-slate-500">
                  Applicant: {applicant.fullName}
                  {applicant.island ? ` | Island: ${applicant.island}` : ''} | Date: {submissionDate}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={letter.viewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5 text-gov-blue" />
                  <span>View</span>
                </a>
                <a
                  href={letter.viewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-1.5 bg-gov-blue hover:bg-gov-navy text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(letter)}
                  disabled={downloadingNum === letter.letterNumber}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingNum === letter.letterNumber ? 'Preparing...' : 'PDF'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tracking Box */}
      <div className="border border-slate-200 rounded-xl p-5 bg-white space-y-2 text-xs text-slate-600">
        <div className="flex items-center gap-2 text-slate-800 font-bold">
          <ShieldCheck className="w-4 h-4 text-gov-gold" />
          <span>Immutable Record Acknowledgment</span>
        </div>
        <p>
          {applicant.email ? (
            <>A confirmation has been sent to <strong>{applicant.email}</strong>. </>
          ) : (
            <>Registered with mobile number <strong>{applicant.phone}</strong>. </>
          )}
          Track anytime using Submission ID <strong>{submissionId}</strong>.
        </p>
        <div className="pt-2">
          <Link to={`/track?id=${submissionId}`} className="text-gov-blue hover:underline font-semibold flex items-center gap-1">
            <span>Go to public tracking page</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
