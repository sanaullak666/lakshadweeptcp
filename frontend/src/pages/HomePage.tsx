import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Scale,
  Building2,
  CheckCircle,
  Search,
  FileText,
  Lock,
  Sparkles,
  Users
} from 'lucide-react';
import { CampaignItem } from '../types';
import { getPublicCampaigns } from '../services/api';

export const HomePage: React.FC = () => {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  useEffect(() => {
    getPublicCampaigns()
      .then(list => setCampaigns(list))
      .catch(() => setCampaigns([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => {
    const cats = new Set<string>(['All']);
    campaigns.forEach(c => {
      if (c.category) cats.add(c.category);
    });
    return Array.from(cats);
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter(c => {
      const matchesCat = selectedCategory === 'All' || c.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        c.title.toLowerCase().includes(q) ||
        (c.shortDescription || '').toLowerCase().includes(q) ||
        (c.targetAuthorityName || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [campaigns, selectedCategory, searchQuery]);

  return (
    <div className="space-y-12 pb-16">
      {/* Hero Banner */}
      <section className="bg-gradient-to-b from-gov-navy to-gov-blue text-white py-12 md:py-16 px-4 border-b-4 border-gov-gold relative overflow-hidden">
        <div className="container mx-auto max-w-5xl relative z-10">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="inline-flex items-center gap-2 bg-gov-gold/20 text-gov-gold border border-gov-gold/40 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider">
              <Scale className="w-3.5 h-3.5" />
              <span>Dedicated Public Objections Platform</span>
            </div>
            <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 pl-1 pr-3 py-1 rounded-full text-xs text-white">
              <div className="flex items-center -space-x-1.5 shrink-0">
                <img src="/lsalogo.jpeg" alt="LSA" className="w-4 h-4 rounded-full border border-gov-gold object-cover z-10" />
                <img src="/lsaflag.png" alt="LSA Flag" className="w-3.5 h-3.5 rounded-full border border-white object-cover" />
              </div>
              <span className="font-medium text-slate-100">Lakshadweep Students Association Central Committee</span>
            </div>
          </div>

          <h1 className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight text-white mb-4">
            Create &amp; Submit Formal Objections for Public Consultations
          </h1>

          <p className="text-base sm:text-lg text-slate-200 max-w-3xl leading-relaxed mb-6">
            Select any active objection drive below, enter your details once, sign digitally, and instantly
            generate properly formatted statutory objection letters ready to print and email to the concerned authority.
          </p>

          <div className="bg-white/10 backdrop-blur-sm border border-white/20 p-4 rounded-xl max-w-2xl mb-8 flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-gov-gold text-slate-950 flex items-center justify-center font-bold text-sm shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="text-sm">
              <span className="font-bold text-gov-gold uppercase tracking-wide text-xs block mb-0.5">
                Single Form &bull; Multi-Letter Automation
              </span>
              <p className="text-slate-100">
                Enter your details <strong>once</strong> per consultation. All active objection letters configured for
                that topic are generated, signed, and timestamped automatically.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {campaigns.length > 0 && (
              <a
                href="#active-objections"
                className="px-6 py-3.5 bg-gov-gold hover:bg-yellow-400 text-slate-950 font-bold rounded-lg shadow-lg hover:shadow-xl transition-all flex items-center gap-2 text-sm sm:text-base group"
              >
                <span>Browse Open Objections ({campaigns.length})</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </a>
            )}

            <Link
              to="/track"
              className="px-5 py-3.5 bg-white/15 hover:bg-white/25 text-white font-medium rounded-lg border border-white/30 transition-colors text-sm sm:text-base"
            >
              Track Existing Submission
            </Link>
          </div>
        </div>

        <div className="absolute right-0 bottom-0 opacity-10 pointer-events-none transform translate-x-1/4 translate-y-1/4">
          <Building2 className="w-96 h-96 text-white" />
        </div>
      </section>

      {/* Active Objections Directory */}
      <section id="active-objections" className="container mx-auto max-w-5xl px-4 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Open Objection Topics
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Click any open consultation below to review the letters and submit your formal objection.
            </p>
          </div>

          {campaigns.length > 0 && (
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search objection topics..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
              />
            </div>
          )}
        </div>

        {/* Category Filter Pills */}
        {categories.length > 2 && (
          <div className="flex flex-wrap gap-2">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  selectedCategory === cat
                    ? 'bg-gov-blue text-white border-gov-blue'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
            <p className="text-xs text-slate-500">Loading active objection topics...</p>
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
            <Lock className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-800">
              {campaigns.length === 0
                ? 'No Open Objection Topics Right Now'
                : 'No Matching Objection Topics Found'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {campaigns.length === 0
                ? 'All consultations are currently closed or in preparation. If you have already submitted an objection, you can track and print your letters anytime.'
                : 'Try clearing your search or selecting a different category.'}
            </p>
            <div className="pt-2">
              <Link
                to="/track"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-gov-blue text-white rounded-lg text-xs font-semibold hover:bg-gov-navy"
              >
                <span>Track Existing Submission</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredCampaigns.map(camp => {
              const activeLetters = camp.letters || [];
              return (
                <div
                  key={camp.id}
                  className="bg-white rounded-xl border-2 border-slate-200 hover:border-gov-blue transition-all shadow-sm hover:shadow-md p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 bg-blue-50 text-gov-blue font-bold text-[11px] rounded-full border border-blue-200">
                        {camp.category || 'General'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 font-bold text-[11px] rounded-full border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>OPEN &bull; {activeLetters.length} {activeLetters.length === 1 ? 'Letter' : 'Letters'}</span>
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-slate-900 leading-snug">
                      {camp.title}
                    </h3>

                    {camp.shortDescription && (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {camp.shortDescription}
                      </p>
                    )}

                    {camp.targetAuthorityName && (
                      <p className="text-[11px] text-slate-500">
                        <strong>Addressed To:</strong> {camp.targetAuthorityName}
                      </p>
                    )}

                    {/* Active Letters Preview Box */}
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 space-y-1.5">
                      <p className="font-semibold text-slate-700 text-[11px] uppercase tracking-wide flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-gov-blue" />
                        <span>Included Active Objection Letters:</span>
                      </p>
                      <ul className="space-y-1 text-slate-600 text-xs">
                        {activeLetters.map(l => (
                          <li key={l.id} className="flex items-start gap-1.5">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                            <span>
                              <strong className="text-slate-800">Letter {l.letterNumber}:</strong> {l.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>{camp.submissionCount || 0} submissions</span>
                    </div>

                    <Link
                      to={`/submit/${camp.slug}`}
                      className="px-4 py-2.5 bg-gov-blue hover:bg-gov-navy text-white text-xs sm:text-sm font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5 group"
                    >
                      <span>Submit Objection</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* How it Works / 3 Step Process */}
      <section className="bg-slate-100 py-10 px-4">
        <div className="container mx-auto max-w-5xl">
          <h2 className="text-xl font-bold text-center text-slate-900 mb-8">
            How the Objection Submission Process Works
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm text-center">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-gov-blue font-bold flex items-center justify-center mx-auto mb-3">
                1
              </div>
              <h3 className="font-bold text-slate-900 text-sm mb-1">Choose Topic &amp; Enter Details Once</h3>
              <p className="text-xs text-slate-600">
                Select any open objection above and enter your personal information once—no repeating yourself across multiple letters.
              </p>
            </div>

            <div className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm text-center">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-gov-blue font-bold flex items-center justify-center mx-auto mb-3">
                2
              </div>
              <h3 className="font-bold text-slate-900 text-sm mb-1">Sign &amp; Inspect Live Preview</h3>
              <p className="text-xs text-slate-600">
                Draw or upload your signature and preview every generated objection letter with your details filled in.
              </p>
            </div>

            <div className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm text-center">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-gov-blue font-bold flex items-center justify-center mx-auto mb-3">
                3
              </div>
              <h3 className="font-bold text-slate-900 text-sm mb-1">Print, Download &amp; Email</h3>
              <p className="text-xs text-slate-600">
                Get your Submission Reference ID, save A4 PDFs or a combined ZIP, and email them directly to the authority.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
