import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Eye,
  User,
  MessageSquare,
  History
} from 'lucide-react';
import { getSubmissionDetail, updateSubmissionStatus, addAdminNote } from '../../services/api';
import { SubmissionDetailData } from '../../types';
import { downloadLetterAsPdf } from '../../utils/pdfDownloader';

export const AdminSubmissionDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SubmissionDetailData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [downloading, setDownloading] = useState<number | null>(null);

  const [newStatus, setNewStatus] = useState<string>('');
  const [statusRemarks, setStatusRemarks] = useState<string>('');
  const [statusUpdating, setStatusUpdating] = useState<boolean>(false);

  const [newNote, setNewNote] = useState<string>('');
  const [noteAdding, setNoteAdding] = useState<boolean>(false);

  const fetchDetail = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await getSubmissionDetail(id);
      setData(res);
      setNewStatus(res.submission.status);
    } catch (err: any) {
      setError(err.message || 'Failed to load submission details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  const handleDownloadLetter = async (letterIndex: number) => {
    if (!data?.letters) return;
    const l = data.letters[letterIndex];
    if (!l) return;
    setDownloading(l.letterNumber);
    try {
      const safeName = (data.submission?.fullName || 'Applicant').replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadLetterAsPdf(
        l.finalHtml || l.viewUrl,
        `Objection_Letter_${l.letterNumber}_${data.submission.submissionId}_${safeName}.pdf`,
        l.downloadUrl
      );
    } catch (err) {
      console.error('Download error:', err);
      if (l.downloadUrl) {
        const a = document.createElement('a');
        a.href = l.downloadUrl;
        a.download = `Objection_Letter_${l.letterNumber}_${data.submission.submissionId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadAll = async () => {
    if (!data?.letters) return;
    setDownloading(999);
    try {
      for (let i = 0; i < data.letters.length; i++) {
        await handleDownloadLetter(i);
        await new Promise(r => setTimeout(r, 600));
      }
    } finally {
      setDownloading(null);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !newStatus) return;
    setStatusUpdating(true);
    try {
      await updateSubmissionStatus(id, newStatus, statusRemarks);
      setStatusRemarks('');
      await fetchDetail();
    } catch (err: any) {
      alert(err.message || 'Failed to update status');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !newNote.trim()) return;
    setNoteAdding(true);
    try {
      await addAdminNote(id, newNote.trim());
      setNewNote('');
      await fetchDetail();
    } catch (err: any) {
      alert(err.message || 'Failed to add note');
    } finally {
      setNoteAdding(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center">
        <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
        <p className="text-xs text-slate-500">Loading full submission record...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">
        <p className="font-bold">Error loading submission</p>
        <p className="text-xs mt-1">{error || 'Submission could not be found'}</p>
        <Link to="/admin/submissions" className="inline-block mt-4 text-xs font-semibold underline">
          &larr; Back to all submissions
        </Link>
      </div>
    );
  }

  const { submission, letters, statusHistory, notes } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/submissions"
            className="p-2 border border-slate-300 hover:bg-white rounded-lg text-slate-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xl font-extrabold text-gov-blue">
                {submission.submissionId}
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                {submission.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {submission.campaignTitle || 'Objection Submission'} &bull; Submitted on {submission.submissionDate} at{' '}
              {new Date(submission.submittedAt).toLocaleTimeString('en-IN')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadAll}
            disabled={downloading === 999 || letters.length === 0}
            className="px-4 py-2 bg-gov-emerald hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {downloading === 999
                ? 'Generating...'
                : `Download All ${letters.length} ${letters.length === 1 ? 'Letter' : 'Letters'} (PDF)`}
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-2">
              <User className="w-4 h-4 text-gov-blue" />
              <span>Applicant Information</span>
            </h2>

            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-slate-400 block">Full Name:</span>
                <span className="font-bold text-slate-900 text-sm">{submission.fullName}</span>
              </div>
              {(submission.relationship || submission.parentSpouseName) && (
                <div>
                  <span className="text-slate-400 block">Relationship / Parent / Spouse:</span>
                  <span className="font-medium text-slate-800">
                    {submission.relationship} {submission.parentSpouseName}
                  </span>
                </div>
              )}
              {submission.houseName && (
                <div>
                  <span className="text-slate-400 block">House / Address:</span>
                  <span className="font-medium text-slate-800">{submission.houseName}</span>
                </div>
              )}
              {(submission.island || submission.pinCode) && (
                <div>
                  <span className="text-slate-400 block">Jurisdiction &amp; PIN:</span>
                  <span className="font-bold text-gov-blue">
                    {submission.island || 'General'} {submission.pinCode ? `– ${submission.pinCode}` : ''}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-400 block">Mobile Number:</span>
                <span className="font-mono text-slate-800">{submission.phone}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Email Address:</span>
                <span className="font-mono text-slate-800 break-all">{submission.email || 'Nil'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t">
                <div>
                  <span className="text-slate-400 block">Place of Signing:</span>
                  <span className="font-medium text-slate-800">{submission.place}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Date of Signing:</span>
                  <span className="font-medium text-slate-800">{submission.submissionDate}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <h2 className="text-sm font-bold text-slate-900">Captured Signature</h2>
              <span className="text-[11px] text-slate-400 uppercase">{submission.signatureType || 'Image'}</span>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-center min-h-[90px]">
              {submission.signatureUrl ? (
                <img src={submission.signatureUrl} alt={`Signature of ${submission.fullName}`} className="max-h-16 max-w-[200px] object-contain" />
              ) : (
                <span className="text-xs text-slate-400 italic">Signature embedded in letters</span>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-2">
              <History className="w-4 h-4 text-gov-blue" />
              <span>Status History</span>
            </h2>
            <div className="space-y-3 max-h-56 overflow-y-auto text-xs">
              {statusHistory.map((h, i) => (
                <div key={i} className="border-l-2 border-gov-blue pl-3 py-0.5 space-y-0.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-800">{h.new_status}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(h.created_at).toLocaleDateString('en-GB')}
                    </span>
                  </div>
                  <p className="text-slate-500">By: {h.changed_by}</p>
                  {h.remarks && <p className="text-slate-600 italic">&ldquo;{h.remarks}&rdquo;</p>}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 2 Columns: Dynamic Stored Immutable Objection Letters */}
        <div className="lg:col-span-2 space-y-6">
          {letters.map((letter, idx) => (
            <div key={letter.letterNumber} className="bg-white rounded-xl border-2 border-blue-200 shadow-xs p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                <div>
                  <span className="text-xs font-bold px-2 py-0.5 bg-blue-50 text-gov-blue rounded border border-blue-200">
                    OBJECTION LETTER {letter.letterNumber}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">{letter.title}</h3>
                  <span className="text-xs text-slate-400">
                    Stored Submission Version: {letter.templateVersion || '1.0'} (Immutable)
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={letter.viewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded text-xs font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Stored Letter</span>
                  </a>
                  <button
                    onClick={() => handleDownloadLetter(idx)}
                    disabled={downloading === letter.letterNumber}
                    className="px-3.5 py-1.5 bg-gov-blue hover:bg-gov-navy text-white rounded text-xs font-semibold flex items-center gap-1 shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloading === letter.letterNumber ? 'Generating...' : 'Download PDF'}</span>
                  </button>
                </div>
              </div>

              <p className="text-slate-400 text-[11px]">
                This letter is frozen and stored permanently. Modifying templates or toggling letters in admin will never alter this submitted record.
              </p>
            </div>
          ))}

          {/* Status Update Form */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <h3 className="font-bold text-slate-900 text-sm">Update Submission Status</h3>
            <form onSubmit={handleStatusSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Select New Status:</label>
                  <select
                    value={newStatus}
                    onChange={e => setNewStatus(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Submitted">Submitted</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Reviewed">Reviewed</option>
                    <option value="Forwarded">Forwarded to Authority</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks / Audit Trail Reason:</label>
                  <input
                    type="text"
                    placeholder="e.g. Verified and forwarded."
                    value={statusRemarks}
                    onChange={e => setStatusRemarks(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="text-right">
                <button
                  type="submit"
                  disabled={statusUpdating}
                  className="px-4 py-2 bg-gov-blue hover:bg-gov-navy text-white text-xs font-bold rounded-lg disabled:opacity-50"
                >
                  {statusUpdating ? 'Updating Status...' : 'Save Status Change'}
                </button>
              </div>
            </form>
          </div>

          {/* Private Admin Notes */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-gov-blue" />
                <span>Internal Officer Notes (Private)</span>
              </h3>
              <span className="text-[11px] text-slate-400">Never visible to applicant</span>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {notes && notes.length > 0 ? (
                notes.map(n => (
                  <div key={n.id} className="p-3 bg-slate-50 border rounded-lg text-xs space-y-1">
                    <div className="flex justify-between items-center text-slate-500 text-[11px]">
                      <span className="font-semibold text-slate-700">{n.admin_name}</span>
                      <span>{new Date(n.created_at).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="text-slate-800">{n.note}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-400 italic py-2">No internal notes added yet.</p>
              )}
            </div>

            <form onSubmit={handleAddNote} className="space-y-2 pt-2 border-t">
              <textarea
                rows={2}
                placeholder="Write an internal note..."
                value={newNote}
                onChange={e => setNewNote(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <div className="text-right">
                <button
                  type="submit"
                  disabled={noteAdding || !newNote.trim()}
                  className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  {noteAdding ? 'Adding Note...' : 'Add Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
