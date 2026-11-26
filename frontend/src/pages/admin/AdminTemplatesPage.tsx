import React, { useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  Eye,
  ShieldCheck,
  Power
} from 'lucide-react';
import {
  getAdminCampaigns,
  getTemplates,
  getTemplateById,
  createTemplateVersion,
  activateTemplateVersion,
  toggleCampaignLetter,
  previewTemplate
} from '../../services/api';
import { CampaignItem, CampaignLetterItem, LetterTemplateItem } from '../../types';
import { LetterSheetEditor, LetterSheetValue } from '../../components/LetterSheetEditor';

export const AdminTemplatesPage: React.FC = () => {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);
  const [selectedLetter, setSelectedLetter] = useState<CampaignLetterItem | null>(null);

  const [templates, setTemplates] = useState<LetterTemplateItem[]>([]);
  const [activeTemplateDetails, setActiveTemplateDetails] = useState<LetterTemplateItem | null>(null);
  const [formattedLetterHtml, setFormattedLetterHtml] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  // New Version Modal (Pure Letter Sheet Format)
  const [showNewVersionModal, setShowNewVersionModal] = useState<boolean>(false);
  const [newVersion, setNewVersion] = useState<string>('');
  const [letterSheet, setLetterSheet] = useState<LetterSheetValue>({
    title: '',
    badgeLabel: '',
    toBlock: '',
    subject: '',
    reference: '',
    bodyHtml: '',
    copyToText: '',
    autoWrapper: true
  });
  const [activateImmediately, setActivateImmediately] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Preview Modal
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);

  const inspectFormattedTemplate = async (detail: LetterTemplateItem) => {
    setActiveTemplateDetails(detail);
    try {
      const rendered = await previewTemplate(detail.content_html || detail.body_html || '');
      setFormattedLetterHtml(rendered);
    } catch {
      setFormattedLetterHtml(detail.content_html || detail.body_html || '');
    }
  };

  const loadCampaignsAndTemplates = async (campIdToSelect?: number | null, letterIdToSelect?: number | null) => {
    setLoading(true);
    setError('');
    try {
      const cList = await getAdminCampaigns();
      setCampaigns(cList);
      if (cList.length === 0) {
        setLoading(false);
        return;
      }

      const targetCampId = campIdToSelect || selectedCampaignId || cList[0].id;
      const camp = cList.find(c => c.id === targetCampId) || cList[0];
      setSelectedCampaignId(camp.id);

      const letters = camp.letters || [];
      const targetLetter =
        (letterIdToSelect && letters.find(l => l.id === letterIdToSelect)) ||
        (selectedLetter && letters.find(l => l.id === selectedLetter.id)) ||
        letters[0] ||
        null;
      setSelectedLetter(targetLetter);

      if (targetLetter) {
        const list = await getTemplates(camp.id, targetLetter.id);
        setTemplates(list);
        const active = list.find(t => t.is_active === 1 || t.is_active === true) || list[0];
        if (active) {
          const fullDetail = await getTemplateById(active.id);
          await inspectFormattedTemplate(fullDetail);
        } else {
          setActiveTemplateDetails(null);
          setFormattedLetterHtml('');
        }
      } else {
        setTemplates([]);
        setActiveTemplateDetails(null);
        setFormattedLetterHtml('');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch templates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaignsAndTemplates();
  }, []);

  const currentCampaign = campaigns.find(c => c.id === selectedCampaignId) || null;
  const currentLetters = currentCampaign?.letters || [];

  const handleSelectCampaign = async (campId: number) => {
    setSelectedCampaignId(campId);
    const camp = campaigns.find(c => c.id === campId);
    const firstLetter = camp?.letters?.[0] || null;
    await loadCampaignsAndTemplates(campId, firstLetter?.id || null);
  };

  const handleSelectLetter = async (letter: CampaignLetterItem) => {
    setSelectedLetter(letter);
    await loadCampaignsAndTemplates(selectedCampaignId, letter.id);
  };

  const handleToggleLetter = async (letter: CampaignLetterItem) => {
    try {
      await toggleCampaignLetter(letter.id, !letter.isEnabled);
      await loadCampaignsAndTemplates(selectedCampaignId, letter.id);
    } catch (err: any) {
      alert(err.message || 'Failed to toggle letter');
    }
  };

  const handleOpenNewVersion = () => {
    if (!activeTemplateDetails || !selectedLetter) return;
    const currentVerParts = activeTemplateDetails.version.split('.');
    const nextVer = `${currentVerParts[0]}.${parseInt(currentVerParts[1] || '0', 10) + 1}`;
    const wrapper = Boolean(activeTemplateDetails.auto_wrapper);
    let copyArr: string[] = [];
    try {
      copyArr = activeTemplateDetails.copy_to ? JSON.parse(activeTemplateDetails.copy_to) : [];
    } catch {
      copyArr = [];
    }

    setNewVersion(nextVer);
    setLetterSheet({
      title: activeTemplateDetails.title,
      badgeLabel: selectedLetter.badgeLabel || '',
      toBlock: activeTemplateDetails.to_block || currentCampaign?.targetAuthorityName || '',
      subject: activeTemplateDetails.subject || '',
      reference: activeTemplateDetails.reference || '',
      bodyHtml: wrapper
        ? (activeTemplateDetails.body_html || '')
        : (activeTemplateDetails.content_html || activeTemplateDetails.body_html || ''),
      copyToText: Array.isArray(copyArr) ? copyArr.join('\n') : '',
      autoWrapper: wrapper
    });
    setActivateImmediately(true);
    setShowNewVersionModal(true);
  };

  const handleSaveNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLetter || !selectedCampaignId) return;
    if (!newVersion || !letterSheet.title.trim() || !letterSheet.bodyHtml.trim()) {
      alert('Version, title, and letter content are required');
      return;
    }

    setIsSaving(true);
    try {
      await createTemplateVersion({
        campaignId: selectedCampaignId,
        campaignLetterId: selectedLetter.id,
        letterNumber: selectedLetter.letterNumber,
        title: letterSheet.title.trim(),
        version: newVersion,
        subject: letterSheet.subject,
        reference: letterSheet.reference,
        toBlock: letterSheet.toBlock,
        copyTo: letterSheet.copyToText,
        bodyHtml: letterSheet.bodyHtml,
        contentHtml: letterSheet.bodyHtml,
        editorMode: 'rich_text',
        autoWrapper: letterSheet.autoWrapper,
        activateImmediately
      });
      setShowNewVersionModal(false);
      await loadCampaignsAndTemplates(selectedCampaignId, selectedLetter.id);
      alert(`Version ${newVersion} created! (Existing historical submissions remain frozen)`);
    } catch (err: any) {
      alert(err.message || 'Failed to save new letter version');
    } finally {
      setIsSaving(false);
    }
  };

  const handleActivate = async (id: number) => {
    if (!confirm('Activate this letter version for FUTURE submissions? Past submissions remain unchanged.')) {
      return;
    }
    try {
      await activateTemplateVersion(id);
      await loadCampaignsAndTemplates(selectedCampaignId, selectedLetter?.id || null);
    } catch (err: any) {
      alert(err.message || 'Failed to activate version');
    }
  };

  const handleLivePreview = async (htmlToPreview: string) => {
    try {
      const preview = await previewTemplate(htmlToPreview);
      setPreviewHtml(preview);
      setShowPreviewModal(true);
    } catch (err: any) {
      alert(err.message || 'Preview generation failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Letter Format &amp; Versions</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            View or edit letter content in formal letter format. Existing submitted letters remain permanently immutable.
          </p>
        </div>

        <select
          value={selectedCampaignId || ''}
          onChange={e => handleSelectCampaign(Number(e.target.value))}
          className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
        >
          {campaigns.map(c => (
            <option key={c.id} value={c.id}>
              {c.title} ({c.status.toUpperCase()})
            </option>
          ))}
        </select>
      </div>

      <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-gov-blue shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 space-y-1">
          <p className="font-bold text-gov-blue">Strict Submission Immutability Guarantee</p>
          <p>
            Creating or activating a new letter version—or toggling a letter ON/OFF—only applies to future submissions.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">{error}</div>
      )}

      {/* Dynamic Letter Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        {currentLetters.map(l => {
          const isSelected = selectedLetter?.id === l.id;
          return (
            <button
              key={l.id}
              onClick={() => handleSelectLetter(l)}
              className={`py-3 px-5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
                isSelected
                  ? 'border-gov-blue text-gov-blue bg-blue-50/50'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>
                Letter {l.letterNumber}: {l.badgeLabel || l.title}
              </span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                  l.isEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {l.isEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-16 text-center bg-white rounded-xl border border-slate-200">
          <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
          <p className="text-xs text-slate-500">Loading letter details...</p>
        </div>
      ) : !selectedLetter ? (
        <div className="py-16 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
          No letters found in this topic yet. Add letters in &ldquo;Objections &amp; Letters&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Versions List */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Version History</h2>
              <button
                onClick={handleOpenNewVersion}
                className="px-3 py-1 bg-gov-blue hover:bg-gov-navy text-white text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Edit / New Version</span>
              </button>
            </div>

            <div className="space-y-2">
              {templates.map(tmpl => {
                const isActive = tmpl.is_active === 1 || tmpl.is_active === true;
                return (
                  <div
                    key={tmpl.id}
                    className={`p-3 rounded-lg border text-xs space-y-2 ${
                      isActive ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold font-mono text-slate-800">Version {tmpl.version}</span>
                      {isActive ? (
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">
                          ACTIVE
                        </span>
                      ) : (
                        <button
                          onClick={() => handleActivate(tmpl.id)}
                          className="text-[11px] text-gov-blue hover:underline font-semibold"
                        >
                          Activate for Future
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Created: {new Date(tmpl.created_at).toLocaleDateString('en-GB')} by {tmpl.created_by || 'system'}
                    </p>
                    <div className="flex gap-2 pt-1 border-t border-slate-200/60">
                      <button
                        onClick={async () => {
                          const detail = await getTemplateById(tmpl.id);
                          await inspectFormattedTemplate(detail);
                        }}
                        className="text-slate-600 hover:text-gov-blue font-medium text-[11px]"
                      >
                        View Letter
                      </button>
                      <span>•</span>
                      <button
                        onClick={async () => {
                          const detail = await getTemplateById(tmpl.id);
                          if (detail.content_html) handleLivePreview(detail.content_html);
                        }}
                        className="text-slate-600 hover:text-gov-blue font-medium text-[11px]"
                      >
                        Full Screen Preview
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Formatted A4 Letter View (No Raw HTML Source Code!) */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs">
            {activeTemplateDetails ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{activeTemplateDetails.title}</h2>
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 font-bold">
                        v{activeTemplateDetails.version}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Letter {selectedLetter.letterNumber} &bull; Formatted Letter View
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleToggleLetter(selectedLetter)}
                      className={`px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 border ${
                        selectedLetter.isEnabled
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{selectedLetter.isEnabled ? 'Letter ON' : 'Letter OFF'}</span>
                    </button>

                    <button
                      onClick={() => {
                        if (activeTemplateDetails.content_html) {
                          handleLivePreview(activeTemplateDetails.content_html);
                        }
                      }}
                      className="px-3 py-1.5 border border-slate-300 rounded text-xs font-semibold hover:bg-slate-50 text-slate-700 flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Full Preview</span>
                    </button>
                  </div>
                </div>

                {/* Actual Formatted Letter Paper */}
                <div className="bg-slate-100 p-4 rounded-lg border border-slate-200 max-h-[520px] overflow-y-auto">
                  <div
                    className="bg-white border border-slate-300 shadow-xs p-6 sm:p-8 rounded font-serif text-xs sm:text-sm leading-relaxed text-black"
                    dangerouslySetInnerHTML={{ __html: formattedLetterHtml }}
                  />
                </div>
              </div>
            ) : (
              <div className="py-20 text-center text-xs text-slate-400">Select a letter to view its formatted document</div>
            )}
          </div>
        </div>
      )}

      {/* New Version Modal (Letter Format Editor) */}
      {showNewVersionModal && selectedLetter && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                Edit Letter {selectedLetter.letterNumber} (Save as Version {newVersion})
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Version:</span>
                <input
                  type="text"
                  value={newVersion}
                  onChange={e => setNewVersion(e.target.value)}
                  required
                  className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                />
              </div>
            </div>

            <form onSubmit={handleSaveNewVersion} className="space-y-4 text-xs">
              <LetterSheetEditor value={letterSheet} onChange={setLetterSheet} />

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activateImmediately}
                    onChange={e => setActivateImmediately(e.target.checked)}
                    className="w-4 h-4 text-gov-blue rounded"
                  />
                  <span className="font-semibold text-amber-900">
                    Activate immediately for all FUTURE submissions
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowNewVersionModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 bg-gov-blue hover:bg-gov-navy text-white font-bold rounded-lg"
                >
                  {isSaving ? 'Saving...' : 'Save Letter Version'}
                </button>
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
              <h3 className="font-bold text-slate-900 text-sm">Formatted Letter Preview (With Sample Applicant)</h3>
              <button onClick={() => setShowPreviewModal(false)} className="text-xs text-slate-500 hover:text-slate-800 font-bold">
                ✕ Close
              </button>
            </div>
            <div
              className="p-6 bg-white border border-slate-300 rounded-lg font-serif text-xs leading-relaxed space-y-4"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
