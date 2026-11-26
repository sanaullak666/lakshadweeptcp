import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  CheckCircle2,
  Eye,
  Printer,
  AlertCircle,
  Mail,
  Copy,
  Check,
  Send,
  Download
} from 'lucide-react';
import { getSubmission } from '../services/api';
import { downloadLetterAsPdf } from '../utils/pdfDownloader';

export const TrackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const idFromUrl = searchParams.get('id') || '';
  const tokenFromUrl = searchParams.get('token') || '';

  const [submissionId, setSubmissionId] = useState<string>(idFromUrl);
  const [accessToken] = useState<string>(tokenFromUrl);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [data, setData] = useState<any>(null);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);
  const [downloadingNum, setDownloadingNum] = useState<number | null>(null);

  useEffect(() => {
    if (idFromUrl) {
      handleTrack(idFromUrl, tokenFromUrl);
    }
  }, [idFromUrl, tokenFromUrl]);

  const handleTrack = async (searchId: string, tokenVal?: string) => {
    if (!searchId.trim()) {
      setError('Please enter a valid Submission ID or registered Mobile Number');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await getSubmission(searchId.trim(), tokenVal || accessToken);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Submission not found. Please verify the Submission ID or Mobile Number.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Submitted':
        return <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full font-bold text-xs">Submitted</span>;
      case 'Under Review':
        return <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full font-bold text-xs">Under Review</span>;
      case 'Reviewed':
        return <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full font-bold text-xs">Reviewed</span>;
      case 'Forwarded':
        return <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full font-bold text-xs">Forwarded to Authority</span>;
      case 'Rejected':
        return <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full font-bold text-xs">Rejected</span>;
      default:
        return <span className="px-3 py-1 bg-slate-100 text-slate-800 rounded-full font-bold text-xs">{status}</span>;
    }
  };

  const resolvedId = data?.submissionId || data?.submission?.submissionId || '';
  const resolvedDate = data?.submissionDate || data?.submission?.submissionDate || '';
  const resolvedLocation = data?.island || data?.submission?.island || 'General';
  const resolvedStatus = data?.status || data?.submission?.status || 'Submitted';
  const targetEmail = data?.campaign?.targetAuthorityEmail || '';
  const emailSubject = data?.campaign?.emailSubject || `Objection Submission - ${resolvedId}`;

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10 space-y-8">
      {/* Search Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 md:p-8 shadow-sm space-y-4">
        <div>
          <span className="text-xs font-bold text-gov-gold uppercase tracking-wider">
            Public Tracking Service
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            Track Objection Submission Status
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Enter your Submission Reference ID (e.g., LDR-2026-000001) or registered 10-digit Mobile Number.
          </p>
        </div>

        <form
          onSubmit={e => {
            e.preventDefault();
            handleTrack(submissionId);
          }}
          className="flex flex-col sm:flex-row gap-3 pt-2"
        >
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Submission ID or 10-digit Mobile Number"
              value={submissionId}
              onChange={e => setSubmissionId(e.target.value.toUpperCase())}
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue uppercase"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 bg-gov-blue hover:bg-gov-navy text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {loading ? <span>Checking...</span> : <span>Search Status</span>}
          </button>
        </form>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Multi-Campaign Switcher if phone matched multiple objections */}
      {data?.otherSubmissions && data.otherSubmissions.length > 1 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
          <p className="text-xs font-bold text-gov-navy">
            Multiple Submissions Found for This Mobile Number ({data.otherSubmissions.length}):
          </p>
          <div className="flex flex-wrap gap-2">
            {data.otherSubmissions.map((item: any) => (
              <button
                key={item.submissionId}
                onClick={() => {
                  setSubmissionId(item.submissionId);
                  handleTrack(item.submissionId);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  item.submissionId === resolvedId
                    ? 'bg-gov-blue text-white border-gov-blue'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {item.submissionId} &bull; {item.campaignTitle}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Result Display */}
      {data && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
            <div>
              <span className="text-xs text-slate-400 font-mono block">
                {data.campaign?.title || 'Submission Reference'}
              </span>
              <h2 className="text-2xl font-bold font-mono text-gov-blue">{resolvedId}</h2>
            </div>
            <div>{getStatusBadge(resolvedStatus)}</div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-lg text-xs">
            <div>
              <span className="text-slate-400 block">Submission Date</span>
              <span className="font-semibold text-slate-800">{resolvedDate}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Jurisdiction</span>
              <span className="font-semibold text-slate-800">{resolvedLocation}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Generated Letters</span>
              <span className="font-bold text-gov-blue">
                {data.letters ? `${data.letters.length} ${data.letters.length === 1 ? 'Letter' : 'Letters'}` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">System Acknowledged</span>
              <span className="font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Verified</span>
              </span>
            </div>
          </div>

          {data.letters && data.letters.length > 0 && (
            <div className="space-y-4 pt-2">
              {targetEmail && (
                <div className="bg-amber-50/85 border border-amber-300 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <Mail className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Reminder: Email Your Saved Letters to the Authority</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="font-mono font-bold text-slate-900 bg-white px-2.5 py-1 border border-amber-300 rounded text-xs select-all">
                      {targetEmail}
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(targetEmail);
                        setCopiedEmail(true);
                        setTimeout(() => setCopiedEmail(false), 2000);
                      }}
                      className="px-2.5 py-1 bg-white hover:bg-amber-100 border border-amber-300 rounded text-[11px] font-semibold text-slate-700 flex items-center gap-1"
                    >
                      {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedEmail ? 'Copied' : 'Copy Email'}</span>
                    </button>
                    <a
                      href={`mailto:${targetEmail}?subject=${encodeURIComponent(emailSubject)}`}
                      className="px-2.5 py-1 bg-gov-blue hover:bg-gov-navy text-white rounded text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>Compose Email</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border-b pb-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">Generated Objection Letters</h3>
                  <p className="text-xs text-slate-500">View, print, or download your official objection letters.</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-blue-50 text-gov-blue rounded-full border border-blue-100">
                  {data.letters.length} {data.letters.length === 1 ? 'Letter' : 'Letters'}
                </span>
              </div>

              <div className="space-y-3">
                {data.letters.map((letter: any) => (
                  <div
                    key={letter.letterNumber}
                    className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/80 transition-colors shadow-sm"
                  >
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-gov-blue block">
                        Letter {letter.letterNumber} (Version {letter.templateVersion})
                      </span>
                      <p className="font-medium text-slate-800 text-xs sm:text-sm">{letter.title}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={letter.viewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5 text-gov-blue" />
                        <span>View</span>
                      </a>

                      <a
                        href={letter.viewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 bg-gov-blue hover:bg-gov-navy text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </a>

                      <button
                        type="button"
                        disabled={downloadingNum === letter.letterNumber}
                        onClick={async () => {
                          setDownloadingNum(letter.letterNumber);
                          try {
                            await downloadLetterAsPdf(
                              letter.finalHtml || letter.viewUrl,
                              `Objection_Letter_${letter.letterNumber}_${resolvedId}.pdf`,
                              letter.downloadUrl
                            );
                          } catch {
                            alert('Failed to generate PDF. Please use Print -> Save as PDF.');
                          } finally {
                            setDownloadingNum(null);
                          }
                        }}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingNum === letter.letterNumber ? 'Preparing...' : 'PDF'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
