import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Plus,
  FileText,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Code,
  Sparkles,
  Power,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  getAdminCampaigns,
  createCampaign,
  updateCampaign,
  updateCampaignStatus,
  addCampaignLetter,
  toggleCampaignLetter,
  deleteCampaignLetter,
  createTemplateVersion,
  previewTemplate
} from '../../services/api';
import { CampaignItem, CampaignLetterItem } from '../../types';
import { RichTextEditor } from '../../components/RichTextEditor';

export const AdminCampaignsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Create / Edit Campaign Modal
  const [showCampaignModal, setShowCampaignModal] = useState<boolean>(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignItem | null>(null);
  const [campForm, setCampForm] = useState({
    title: '',
    slug: '',
    shortDescription: '',
    category: 'General',
    statutoryNotice: '',
    targetAuthorityName: '',
    targetAuthorityEmail: '',
    emailSubjectTemplate: '',
    idPrefix: 'OBJ',
    status: 'draft' as 'draft' | 'open' | 'closed' | 'archived',
    letterSelectionMode: 'all_enabled' as 'all_enabled' | 'user_selectable',
    duplicatePolicy: 'one_per_phone' as 'one_per_phone' | 'one_per_email' | 'one_per_phone_or_email' | 'unlimited',
    formPreset: 'general_citizen' as 'lakshadweep_resident' | 'general_citizen' | 'custom',
    allowManualDateEdit: true,
    allowCustomRemarks: true
  });
  const [savingCampaign, setSavingCampaign] = useState<boolean>(false);

  // Add / Edit Letter Modal
  const [showLetterModal, setShowLetterModal] = useState<boolean>(false);
  const [letterTargetCampaign, setLetterTargetCampaign] = useState<CampaignItem | null>(null);
  const [editingLetter, setEditingLetter] = useState<CampaignLetterItem | null>(null);
  const [letterForm, setLetterForm] = useState({
    title: '',
    badgeLabel: '',
    targetEmailOverride: '',
    subject: '',
    reference: '',
    toBlock: '',
    copyToText: '',
    bodyHtml: '',
    contentHtml: '',
    editorMode: 'rich_text' as 'rich_text' | 'raw_html',
    autoWrapper: true,
    isEnabled: true,
    version: '1.0'
  });
  const [savingLetter, setSavingLetter] = useState<boolean>(false);

  // Live Preview Modal
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);

  const loadCampaigns = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getAdminCampaigns();
      setCampaigns(list);
      if (expandedId === null && list.length > 0) {
        setExpandedId(list[0].id);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load objection topics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
    if (searchParams.get('create') === '1') {
      openCreateCampaign();
    }
  }, []);

  const openCreateCampaign = () => {
    setEditingCampaign(null);
    setCampForm({
      title: '',
      slug: '',
      shortDescription: '',
      category: 'General',
      statutoryNotice: '',
      targetAuthorityName: '',
      targetAuthorityEmail: '',
      emailSubjectTemplate: '',
      idPrefix: 'OBJ',
      status: 'open',
      letterSelectionMode: 'all_enabled',
      duplicatePolicy: 'one_per_phone',
      formPreset: 'general_citizen',
      allowManualDateEdit: true,
      allowCustomRemarks: true
    });
    setShowCampaignModal(true);
  };

  const openEditCampaign = (c: CampaignItem) => {
    setEditingCampaign(c);
    setCampForm({
      title: c.title,
      slug: c.slug,
      shortDescription: c.shortDescription || '',
      category: c.category || 'General',
      statutoryNotice: c.statutoryNotice || '',
      targetAuthorityName: c.targetAuthorityName || '',
      targetAuthorityEmail: c.targetAuthorityEmail || '',
      emailSubjectTemplate: c.emailSubjectTemplate || '',
      idPrefix: c.idPrefix || 'OBJ',
      status: c.status,
      letterSelectionMode: c.letterSelectionMode,
      duplicatePolicy: c.duplicatePolicy,
      formPreset: c.formPreset,
      allowManualDateEdit: c.allowManualDateEdit,
      allowCustomRemarks: c.allowCustomRemarks
    });
    setShowCampaignModal(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campForm.title.trim()) return;
    setSavingCampaign(true);
    try {
      if (editingCampaign) {
        await updateCampaign(editingCampaign.id, campForm);
      } else {
        const res = await createCampaign(campForm);
        if (res.campaignId) setExpandedId(res.campaignId);
      }
      setShowCampaignModal(false);
      await loadCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to save objection topic');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleCampaignStatus = async (c: CampaignItem) => {
    const nextStatus = c.status === 'open' ? 'closed' : 'open';
    const msg =
      nextStatus === 'open'
        ? `Open "${c.title}" for the public? Any enabled letters inside it will become clickable on the homepage.`
        : `Close "${c.title}"? New public submissions will stop, while existing submissions remain trackable.`;
    if (!window.confirm(msg)) return;
    try {
      await updateCampaignStatus(c.id, nextStatus);
      await loadCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to update status');
    }
  };

  const handleToggleLetter = async (letter: CampaignLetterItem) => {
    const next = !letter.isEnabled;
    try {
      await toggleCampaignLetter(letter.id, next);
      await loadCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle letter');
    }
  };

  const openAddLetterModal = (c: CampaignItem) => {
    setLetterTargetCampaign(c);
    setEditingLetter(null);
    const nextNum = (c.letters?.length || 0) + 1;
    setLetterForm({
      title: '',
      badgeLabel: `Letter ${nextNum}`,
      targetEmailOverride: '',
      subject: `Objections and suggestions regarding ${c.title}`,
      reference: c.statutoryNotice || '',
      toBlock: c.targetAuthorityName || '',
      copyToText: '',
      bodyHtml:
        '<p>1. The undersigned submits these formal objections and suggestions for your kind consideration.</p><p>2. [Enter your objection points here...]</p>',
      contentHtml: '',
      editorMode: 'rich_text',
      autoWrapper: true,
      isEnabled: true,
      version: '1.0'
    });
    setShowLetterModal(true);
  };

  const openEditLetterModal = (c: CampaignItem, l: CampaignLetterItem) => {
    setLetterTargetCampaign(c);
    setEditingLetter(l);
    const parts = (l.activeVersion || '1.0').split('.');
    const nextVer = `${parts[0]}.${parseInt(parts[1] || '0', 10) + 1}`;
    const isRich = l.editorMode === 'rich_text' || Boolean(l.autoWrapper);
    setLetterForm({
      title: l.title,
      badgeLabel: l.badgeLabel || '',
      targetEmailOverride: l.targetEmailOverride || '',
      subject: l.subject || '',
      reference: l.reference || '',
      toBlock: l.toBlock || c.targetAuthorityName || '',
      copyToText: (l.copyTo || []).join('\n'),
      bodyHtml: l.bodyHtml || (isRich ? l.contentHtml || '' : ''),
      contentHtml: l.contentHtml || '',
      editorMode: l.editorMode || 'raw_html',
      autoWrapper: Boolean(l.autoWrapper),
      isEnabled: l.isEnabled,
      version: nextVer
    });
    setShowLetterModal(true);
  };

  const handleSaveLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!letterTargetCampaign) return;
    const isRaw = letterForm.editorMode === 'raw_html';
    if (!letterForm.title.trim() || (isRaw ? !letterForm.contentHtml.trim() : !letterForm.bodyHtml.trim())) {
      alert('Letter title and content are required.');
      return;
    }

    setSavingLetter(true);
    try {
      const copyToArr = letterForm.copyToText
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);

      if (editingLetter) {
        await createTemplateVersion({
          campaignId: letterTargetCampaign.id,
          campaignLetterId: editingLetter.id,
          letterNumber: editingLetter.letterNumber,
          title: letterForm.title.trim(),
          version: letterForm.version || '1.1',
          subject: letterForm.subject,
          reference: letterForm.reference,
          toBlock: letterForm.toBlock,
          copyTo: copyToArr,
          bodyHtml: letterForm.bodyHtml,
          contentHtml: isRaw ? letterForm.contentHtml : letterForm.bodyHtml,
          editorMode: letterForm.editorMode,
          autoWrapper: isRaw ? false : letterForm.autoWrapper,
          activateImmediately: true
        });
      } else {
        await addCampaignLetter(letterTargetCampaign.id, {
          title: letterForm.title.trim(),
          badgeLabel: letterForm.badgeLabel,
          targetEmailOverride: letterForm.targetEmailOverride || null,
          isEnabled: letterForm.isEnabled,
          subject: letterForm.subject,
          reference: letterForm.reference,
          toBlock: letterForm.toBlock,
          copyTo: copyToArr,
          bodyHtml: letterForm.bodyHtml,
          contentHtml: isRaw ? letterForm.contentHtml : letterForm.bodyHtml,
          editorMode: letterForm.editorMode,
          autoWrapper: isRaw ? false : letterForm.autoWrapper
        });
      }

      setShowLetterModal(false);
      await loadCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to save letter');
    } finally {
      setSavingLetter(false);
    }
  };

  const handlePreviewDraftLetter = async () => {
    try {
      const isRaw = letterForm.editorMode === 'raw_html';
      const html = await previewTemplate({
        title: letterForm.title || 'Draft Objection Letter',
        toBlock: letterForm.toBlock,
        subject: letterForm.subject,
        reference: letterForm.reference,
        copyTo: letterForm.copyToText,
        bodyHtml: letterForm.bodyHtml,
        contentHtml: isRaw ? letterForm.contentHtml : letterForm.bodyHtml,
        autoWrapper: isRaw ? false : letterForm.autoWrapper,
        allowCustomRemarks: letterTargetCampaign?.allowCustomRemarks
      });
      setPreviewHtml(html);
      setShowPreviewModal(true);
    } catch (err: any) {
      alert(err.message || 'Preview failed');
    }
  };

  const handlePreviewExistingLetter = async (l: CampaignLetterItem) => {
    try {
      const html = await previewTemplate(l.contentHtml || l.bodyHtml || '');
      setPreviewHtml(html);
      setShowPreviewModal(true);
    } catch (err: any) {
      alert(err.message || 'Preview failed');
    }
  };

  const handleDeleteLetter = async (l: CampaignLetterItem) => {
    if (!window.confirm(`Delete Letter ${l.letterNumber} ("${l.title}")?`)) return;
    try {
      await deleteCampaignLetter(l.id);
      await loadCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to delete letter');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Objection Topics &amp; Letter Controls
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create objection topics, manually author letter content, and toggle each topic or individual letter ON/OFF.
          </p>
        </div>

        <button
          onClick={openCreateCampaign}
          className="px-4 py-2.5 bg-gov-blue hover:bg-gov-navy text-white text-xs sm:text-sm font-bold rounded-lg flex items-center gap-2 shadow-sm self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Objection</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center bg-white rounded-xl border border-slate-200">
          <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
          <p className="text-xs text-slate-500">Loading objection topics...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {campaigns.map(c => {
            const isExpanded = expandedId === c.id;
            const isOpen = c.status === 'open';
            const letters = c.letters || [];
            const enabledCount = letters.filter(l => l.isEnabled).length;

            return (
              <div
                key={c.id}
                className={`bg-white rounded-xl border-2 transition-all shadow-xs overflow-hidden ${
                  isOpen ? 'border-emerald-300' : 'border-slate-200'
                }`}
              >
                {/* Campaign Header Row */}
                <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                          isOpen
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                        }`}
                      >
                        {isOpen ? '● OPEN FOR PUBLIC' : c.status.toUpperCase()}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 bg-blue-50 text-gov-blue rounded border border-blue-200">
                        {c.category}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        ID Prefix: {c.idPrefix} &bull; {c.submissionCount || 0} submissions
                      </span>
                    </div>

                    <h2 className="text-base sm:text-lg font-bold text-slate-900">{c.title}</h2>
                    {c.shortDescription && (
                      <p className="text-xs text-slate-600 max-w-3xl">{c.shortDescription}</p>
                    )}

                    {isOpen && enabledCount === 0 && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-300 rounded text-[11px] font-semibold text-amber-800 mt-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Topic is OPEN, but 0 letters are toggled ON. Add or enable at least 1 letter to show it to the public.</span>
                      </div>
                    )}
                  </div>

                  {/* Topic Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleToggleCampaignStatus(c)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                        isOpen
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isOpen ? 'Close Topic' : 'Open for Public'}</span>
                    </button>

                    <button
                      onClick={() => openEditCampaign(c)}
                      className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Topic</span>
                    </button>

                    {isOpen && enabledCount > 0 && (
                      <Link
                        to={`/submit/${c.slug}`}
                        target="_blank"
                        className="px-3 py-1.5 border border-blue-200 bg-blue-50 text-gov-blue hover:bg-blue-100 rounded-lg text-xs font-semibold flex items-center gap-1"
                      >
                        <span>Public Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}

                    <button
                      onClick={() => setExpandedId(isExpanded ? null : c.id)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-bold text-slate-700 flex items-center gap-1"
                    >
                      <span>Letters ({enabledCount}/{letters.length} ON)</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Nested Per-Letter Management & Individual ON/OFF Toggles */}
                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/70 p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Added Letters ({letters.length}) &mdash; Separate Toggle Per Letter
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Turn individual letters ON or OFF for future public submissions without affecting past records.
                        </p>
                      </div>

                      <button
                        onClick={() => openAddLetterModal(c)}
                        className="px-3.5 py-1.5 bg-gov-blue hover:bg-gov-navy text-white text-xs font-bold rounded-lg flex items-center gap-1.5 self-start sm:self-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Letter Manually</span>
                      </button>
                    </div>

                    {letters.length === 0 ? (
                      <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
                        <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">No letters added to this objection topic yet.</p>
                        <button
                          onClick={() => openAddLetterModal(c)}
                          className="px-4 py-2 bg-gov-blue text-white rounded-lg text-xs font-bold"
                        >
                          + Add First Letter
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {letters.map(l => (
                          <div
                            key={l.id}
                            className={`bg-white rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                              l.isEnabled ? 'border-emerald-200' : 'border-slate-200 opacity-80'
                            }`}
                          >
                            <div className="space-y-1 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 bg-blue-50 text-gov-blue border border-blue-200 rounded text-[11px] font-bold">
                                  LETTER {l.letterNumber}
                                </span>
                                {l.badgeLabel && (
                                  <span className="text-[11px] text-slate-500 font-medium">{l.badgeLabel}</span>
                                )}
                                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 rounded text-slate-600">
                                  v{l.activeVersion || '1.0'}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 rounded text-slate-600">
                                  {l.editorMode === 'rich_text' ? 'Rich Text' : 'HTML'}
                                </span>
                              </div>
                              <p className="font-bold text-sm text-slate-900">{l.title}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                              {/* Separate Per-Letter Toggle Switch */}
                              <button
                                type="button"
                                onClick={() => handleToggleLetter(l)}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 border transition-colors ${
                                  l.isEnabled
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                                }`}
                                title="Toggle this individual letter ON or OFF for public"
                              >
                                <span
                                  className={`w-2.5 h-2.5 rounded-full ${
                                    l.isEnabled ? 'bg-emerald-600' : 'bg-slate-400'
                                  }`}
                                />
                                <span>{l.isEnabled ? 'ON (Active)' : 'OFF (Hidden)'}</span>
                              </button>

                              <button
                                onClick={() => handlePreviewExistingLetter(l)}
                                className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Preview</span>
                              </button>

                              <button
                                onClick={() => openEditLetterModal(c, l)}
                                className="px-2.5 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-lg text-xs font-semibold flex items-center gap-1"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>Edit Content</span>
                              </button>

                              <button
                                onClick={() => handleDeleteLetter(l)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200"
                                title="Delete unused letter"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Campaign Modal */}
      {showCampaignModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-slate-900 text-base border-b pb-2">
              {editingCampaign ? `Edit Objection Topic: ${editingCampaign.title}` : 'Create New Objection Topic'}
            </h3>

            <form onSubmit={handleSaveCampaign} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Objection Against (Title) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Draft Coastal Zone Management Plan 2026"
                  value={campForm.title}
                  onChange={e => setCampForm({ ...campForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    placeholder="e.g. Urban Planning, Environment, Civic"
                    value={campForm.category}
                    onChange={e => setCampForm({ ...campForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Submission ID Prefix</label>
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="e.g. CZMP, OBJ"
                    value={campForm.idPrefix}
                    onChange={e => setCampForm({ ...campForm, idPrefix: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Initial Status</label>
                  <select
                    value={campForm.status}
                    onChange={e => setCampForm({ ...campForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="open">Open (Show to Public)</option>
                    <option value="draft">Draft (Hidden)</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Short Description (Shown on Public Card)</label>
                <textarea
                  rows={2}
                  placeholder="Explain briefly what this objection is about..."
                  value={campForm.shortDescription}
                  onChange={e => setCampForm({ ...campForm, shortDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Public Notice / Reference (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Public Notice F.No. ... dated ..."
                  value={campForm.statutoryNotice}
                  onChange={e => setCampForm({ ...campForm, statutoryNotice: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Authority Name</label>
                  <input
                    type="text"
                    placeholder="e.g. The Director (Urban Development)"
                    value={campForm.targetAuthorityName}
                    onChange={e => setCampForm({ ...campForm, targetAuthorityName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Authority Email (For Mailto)</label>
                  <input
                    type="email"
                    placeholder="e.g. authority@gov.in"
                    value={campForm.targetAuthorityEmail}
                    onChange={e => setCampForm({ ...campForm, targetAuthorityEmail: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Applicant Form Fields</label>
                  <select
                    value={campForm.formPreset}
                    onChange={e => setCampForm({ ...campForm, formPreset: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="general_citizen">General Citizen (Address, City, State)</option>
                    <option value="lakshadweep_resident">Lakshadweep Resident (House, Island)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Letter Selection Mode</label>
                  <select
                    value={campForm.letterSelectionMode}
                    onChange={e => setCampForm({ ...campForm, letterSelectionMode: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all_enabled">Include All Enabled Letters</option>
                    <option value="user_selectable">Let Citizen Choose Letters</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duplicate Check</label>
                  <select
                    value={campForm.duplicatePolicy}
                    onChange={e => setCampForm({ ...campForm, duplicatePolicy: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="one_per_phone">1 per Mobile Number (This Topic)</option>
                    <option value="one_per_phone_or_email">1 per Mobile or Email</option>
                    <option value="unlimited">Allow Multiple</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={campForm.allowCustomRemarks}
                    onChange={e => setCampForm({ ...campForm, allowCustomRemarks: e.target.checked })}
                    className="w-4 h-4 rounded text-gov-blue"
                  />
                  <span className="font-medium text-slate-700">Allow citizens to add optional personal remarks</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={campForm.allowManualDateEdit}
                    onChange={e => setCampForm({ ...campForm, allowManualDateEdit: e.target.checked })}
                    className="w-4 h-4 rounded text-gov-blue"
                  />
                  <span className="font-medium text-slate-700">Allow editing date of signing</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowCampaignModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCampaign}
                  className="px-5 py-2 bg-gov-blue hover:bg-gov-navy text-white font-bold rounded-lg"
                >
                  {savingCampaign ? 'Saving...' : editingCampaign ? 'Save Changes' : 'Create Topic & Add Letters'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Letter Content Modal (Rich Text + Raw HTML) */}
      {showLetterModal && letterTargetCampaign && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-3xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {editingLetter
                    ? `Edit Letter ${editingLetter.letterNumber} (Saves as v${letterForm.version})`
                    : `Add New Letter to "${letterTargetCampaign.title}"`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Author the letter manually using the Rich Text Editor or switch to Raw HTML.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLetterForm({
                      ...letterForm,
                      editorMode: letterForm.editorMode === 'rich_text' ? 'raw_html' : 'rich_text'
                    })
                  }
                  className="px-2.5 py-1 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                >
                  <Code className="w-3.5 h-3.5" />
                  <span>{letterForm.editorMode === 'rich_text' ? 'Switch to Raw HTML' : 'Switch to Rich Text'}</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveLetter} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Letter Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Objections to Proposed Rules 2026"
                    value={letterForm.title}
                    onChange={e => setLetterForm({ ...letterForm, title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Short Badge Label</label>
                  <input
                    type="text"
                    placeholder="e.g. Board Rules"
                    value={letterForm.badgeLabel}
                    onChange={e => setLetterForm({ ...letterForm, badgeLabel: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {letterForm.editorMode === 'rich_text' ? (
                <>
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-gov-navy">
                      <Sparkles className="w-4 h-4 text-gov-blue shrink-0" />
                      <span>
                        <strong>Auto-Wrapper Enabled:</strong> Automatically adds the applicant&rsquo;s <em>From:</em> header, <em>Place/Date</em>, and <em>Signature</em> around your letter body.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={letterForm.autoWrapper}
                      onChange={e => setLetterForm({ ...letterForm, autoWrapper: e.target.checked })}
                      className="w-4 h-4 text-gov-blue rounded"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">To (Recipient Block)</label>
                      <textarea
                        rows={3}
                        placeholder="Line 1: Designation&#10;Line 2: Department&#10;Line 3: Address / Email"
                        value={letterForm.toBlock}
                        onChange={e => setLetterForm({ ...letterForm, toBlock: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Copy To (CC) — One per line (Optional)</label>
                      <textarea
                        rows={3}
                        placeholder="The Administrator...&#10;The Secretary..."
                        value={letterForm.copyToText}
                        onChange={e => setLetterForm({ ...letterForm, copyToText: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Subject Line</label>
                    <input
                      type="text"
                      value={letterForm.subject}
                      onChange={e => setLetterForm({ ...letterForm, subject: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Reference Line (Optional)</label>
                    <input
                      type="text"
                      value={letterForm.reference}
                      onChange={e => setLetterForm({ ...letterForm, reference: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Letter Body Content <span className="text-red-500">*</span>
                    </label>
                    <RichTextEditor
                      value={letterForm.bodyHtml}
                      onChange={html => setLetterForm({ ...letterForm, bodyHtml: html })}
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Full HTML Content (with Placeholders like {'{{FULL_NAME}}'}, {'{{SIGNATURE}}'})
                  </label>
                  <textarea
                    rows={12}
                    value={letterForm.contentHtml}
                    onChange={e => setLetterForm({ ...letterForm, contentHtml: e.target.value })}
                    className="w-full p-3 font-mono border border-slate-300 rounded-lg bg-slate-50"
                  />
                </div>
              )}

              {!editingLetter && (
                <label className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={letterForm.isEnabled}
                    onChange={e => setLetterForm({ ...letterForm, isEnabled: e.target.checked })}
                    className="w-4 h-4 text-emerald-600 rounded"
                  />
                  <span className="font-semibold text-emerald-900">
                    Turn this letter ON immediately for public submissions
                  </span>
                </label>
              )}

              <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={handlePreviewDraftLetter}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Formatted Letter</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLetterModal(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingLetter}
                    className="px-5 py-2 bg-gov-blue hover:bg-gov-navy text-white font-bold rounded-lg"
                  >
                    {savingLetter ? 'Saving...' : editingLetter ? 'Save New Version' : 'Add Letter'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-slate-900 text-sm">Live Formatted Preview (Sample Applicant)</h3>
              <button onClick={() => setShowPreviewModal(false)} className="text-xs text-slate-500 hover:text-slate-800 font-bold">
                ✕ Close
              </button>
            </div>
            <div
              className="p-6 bg-white border rounded-lg font-serif text-xs leading-relaxed space-y-4"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
