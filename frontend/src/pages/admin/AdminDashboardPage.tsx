import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Clock,
  Calendar,
  TrendingUp,
  MapPin,
  ArrowRight,
  Power,
  Plus,
  Layers,
  AlertTriangle,
  Trash2,
  KeyRound
} from 'lucide-react';
import {
  getDashboardStats,
  getAdminCampaigns,
  updateCampaignStatus,
  toggleCampaignLetter,
  deleteCampaign
} from '../../services/api';
import { CampaignItem, DashboardStats } from '../../types';
import { ChangePasswordModal } from '../../components/ChangePasswordModal';

export const AdminDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('All');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [actionMsg, setActionMsg] = useState<string>('');
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignItem | null>(null);
  const [confirmDeleteChecked, setConfirmDeleteChecked] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [showChangePassword, setShowChangePassword] = useState<boolean>(false);

  const loadData = async (campFilter: string = selectedCampaignId) => {
    setLoading(true);
    setError('');
    try {
      const [s, cList] = await Promise.all([
        getDashboardStats(campFilter),
        getAdminCampaigns()
      ]);
      setStats(s);
      setCampaigns(cList);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(selectedCampaignId);
  }, [selectedCampaignId]);

  const handleToggleTopic = async (c: CampaignItem) => {
    const nextStatus = c.status === 'open' ? 'closed' : 'open';
    const confirmMsg =
      nextStatus === 'open'
        ? `Open "${c.title}" for public submissions?`
        : `Close "${c.title}"? Public users will no longer be able to submit new objections to this topic.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await updateCampaignStatus(c.id, nextStatus);
      setActionMsg(`"${c.title}" is now ${nextStatus.toUpperCase()}`);
      setTimeout(() => setActionMsg(''), 4000);
      await loadData(selectedCampaignId);
    } catch (err: any) {
      alert(err.message || 'Failed to update topic status');
    }
  };

  const handleToggleLetter = async (letterId: number, currentEnabled: boolean, letterTitle: string) => {
    const next = !currentEnabled;
    try {
      await toggleCampaignLetter(letterId, next);
      setActionMsg(`"${letterTitle}" toggled ${next ? 'ON' : 'OFF'}`);
      setTimeout(() => setActionMsg(''), 4000);
      await loadData(selectedCampaignId);
    } catch (err: any) {
      alert(err.message || 'Failed to toggle letter');
    }
  };

  const handleConfirmDeleteCampaign = async () => {
    if (!deletingCampaign || !confirmDeleteChecked) return;
    setIsDeleting(true);
    try {
      await deleteCampaign(deletingCampaign.id);
      setActionMsg(`Deleted topic "${deletingCampaign.title}" permanently`);
      setTimeout(() => setActionMsg(''), 4000);
      if (selectedCampaignId === String(deletingCampaign.id)) {
        setSelectedCampaignId('All');
      }
      setDeletingCampaign(null);
      setConfirmDeleteChecked(false);
      await loadData('All');
    } catch (err: any) {
      alert(err.message || 'Failed to delete topic');
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="py-20 text-center">
        <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
        <p className="text-xs text-slate-500">Loading dashboard metrics...</p>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
        {error || 'Error loading dashboard statistics'}
      </div>
    );
  }

  const statCards = [
    { label: 'Total Submissions', value: stats.total, icon: FileText, color: 'text-gov-blue', bg: 'bg-blue-50' },
    { label: "Today's Submissions", value: stats.today, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'This Week', value: stats.thisWeek, icon: Calendar, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: 'This Month', value: stats.thisMonth, icon: TrendingUp, color: 'text-emerald-600', bg: 'bg-emerald-50' }
  ];

  const statusCards = [
    { label: 'Submitted (New)', count: stats.statusCounts.Submitted || 0, color: 'bg-blue-100 text-blue-800' },
    { label: 'Under Review', count: stats.statusCounts['Under Review'] || 0, color: 'bg-amber-100 text-amber-800' },
    { label: 'Reviewed', count: stats.statusCounts.Reviewed || 0, color: 'bg-purple-100 text-purple-800' },
    { label: 'Forwarded to Dept', count: stats.statusCounts.Forwarded || 0, color: 'bg-emerald-100 text-emerald-800' },
    { label: 'Rejected', count: stats.statusCounts.Rejected || 0, color: 'bg-red-100 text-red-800' }
  ];

  return (
    <div className="space-y-6">
      {/* Top Welcome + Create Objection CTA + Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Administration Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create objection topics, toggle individual letters ON/OFF, and monitor submissions across all consultations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCampaignId}
            onChange={e => setSelectedCampaignId(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-gov-blue"
          >
            <option value="All">All Objection Topics ({campaigns.length})</option>
            {campaigns.map(c => (
              <option key={c.id} value={String(c.id)}>
                {c.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowChangePassword(true)}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-2xs"
          >
            <KeyRound className="w-3.5 h-3.5 text-gov-blue" />
            <span>Change Password</span>
          </button>

          <Link
            to="/admin/campaigns?create=1"
            className="px-4 py-2 bg-gov-blue hover:bg-gov-navy text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Objection</span>
          </Link>
        </div>
      </div>

      {actionMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg">
          ✓ {actionMsg}
        </div>
      )}

      {/* Objection Topics & Per-Letter Separate Toggles Panel */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-gov-blue" />
            <h2 className="text-sm font-bold text-slate-900">
              Active Objection Topics &amp; Individual Letter Toggles
            </h2>
          </div>
          <Link to="/admin/campaigns" className="text-xs font-semibold text-gov-blue hover:underline flex items-center gap-1">
            <span>Manage Topics &amp; Edit Letter Content</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="space-y-3">
          {campaigns.map(c => {
            const isOpen = c.status === 'open';
            const letters = c.letters || [];
            const enabledCount = letters.filter(l => l.isEnabled).length;

            return (
              <div
                key={c.id}
                className={`p-4 rounded-xl border ${
                  isOpen ? 'bg-emerald-50/30 border-emerald-200' : 'bg-slate-50 border-slate-200'
                } space-y-3`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{c.title}</span>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isOpen ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isOpen ? '● OPEN' : c.status.toUpperCase()}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {c.submissionCount || 0} submissions
                      </span>
                    </div>
                    {isOpen && enabledCount === 0 && (
                      <p className="text-[11px] text-amber-700 font-semibold mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>0 letters enabled — toggle at least 1 letter ON below to display publicly.</span>
                      </p>
                    )}
                    {!isOpen && enabledCount > 0 && (
                      <p className="text-[11px] text-amber-700 font-semibold mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Topic is {c.status.toUpperCase()} — click &ldquo;Open Topic&rdquo; to make its {enabledCount} enabled letter(s) visible to the public.</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTopic(c)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                        isOpen
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isOpen ? 'Close Topic' : 'Open Topic'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeletingCampaign(c);
                        setConfirmDeleteChecked(false);
                      }}
                      className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white border border-red-200 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                      title="Delete entire topic and all its letters/submissions"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* Per-Letter Independent ON/OFF Switches */}
                {letters.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/70">
                    {letters.map(l => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => handleToggleLetter(l.id, l.isEnabled, l.title)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-2 transition-colors ${
                          l.isEnabled
                            ? 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-50'
                            : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-slate-200'
                        }`}
                        title={`Click to toggle Letter ${l.letterNumber} ${l.isEnabled ? 'OFF' : 'ON'}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${l.isEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`}
                        />
                        <span>
                          L{l.letterNumber}: {l.badgeLabel || l.title}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                            l.isEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {l.isEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map((c, i) => {
          const Icon = c.icon;
          return (
            <div key={i} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl ${c.bg} flex items-center justify-center ${c.color} shrink-0`}>
                <Icon className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-400 font-medium block">{c.label}</span>
                <span className="text-2xl font-extrabold text-slate-900">{c.value}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Status Breakdown Pills */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-slate-800">Status Distribution</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {statusCards.map((sc, idx) => (
            <div key={idx} className={`p-3 rounded-lg border ${sc.color} flex flex-col justify-between`}>
              <span className="text-xs font-semibold">{sc.label}</span>
              <span className="text-xl font-bold mt-2">{sc.count}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gov-blue" />
              <span>Submissions by Jurisdiction / Island</span>
            </h2>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {stats.islandCounts && stats.islandCounts.length > 0 ? (
              stats.islandCounts.map((isl, idx) => {
                const percentage = stats.total > 0 ? Math.round((isl.count / stats.total) * 100) : 0;
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{isl.island}</span>
                      <span className="text-slate-500 font-semibold">{isl.count} ({percentage}%)</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-gov-blue h-2 rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(percentage, 3)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 italic py-4 text-center">No submissions recorded yet.</p>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Submission Trend (Recent Days)</span>
            </h2>
            <Link to="/admin/submissions" className="text-xs text-gov-blue hover:underline font-semibold flex items-center gap-1">
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto">
            {stats.timeline && stats.timeline.length > 0 ? (
              stats.timeline.map((t, idx) => {
                const dateClean = String(t.date || '').split('T')[0];
                const parts = dateClean.split('-');
                const displayDate = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateClean;
                return (
                  <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg text-xs">
                    <span className="font-mono text-slate-600">{displayDate}</span>
                    <span className="font-bold text-gov-blue bg-white px-2.5 py-1 rounded border border-slate-200 shadow-2xs">
                      {t.count} Submissions
                    </span>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 italic py-4 text-center">No timeline activity to display.</p>
            )}
          </div>
        </div>
      </div>

      {/* Delete Topic Modal */}
      {deletingCampaign && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-red-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-red-100 text-red-600 rounded-lg shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-slate-900 text-base">Delete Objection Topic Permanently?</h3>
                <p className="text-xs text-slate-600">
                  Deletes <strong>{deletingCampaign.title}</strong> ({deletingCampaign.status.toUpperCase()}) along with all{' '}
                  {deletingCampaign.letters?.length || 0} letter(s) and {deletingCampaign.submissionCount || 0} submission(s).
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer bg-red-50/70 border border-red-200 rounded-lg p-3">
              <input
                type="checkbox"
                checked={confirmDeleteChecked}
                onChange={e => setConfirmDeleteChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-red-600 rounded"
              />
              <span>I understand this permanent deletion cannot be undone.</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setDeletingCampaign(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmDeleteChecked || isDeleting}
                onClick={handleConfirmDeleteCampaign}
                className="px-4 py-2 text-xs bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        onSuccess={msg => {
          setActionMsg(msg);
          setTimeout(() => setActionMsg(''), 4000);
        }}
      />
    </div>
  );
};
