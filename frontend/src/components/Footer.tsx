import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Shield, FileCheck2 } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-slate-900 text-slate-400 text-xs sm:text-sm mt-auto border-t border-slate-800">
      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-white font-bold text-sm">
              <Shield className="w-4 h-4 text-gov-gold" />
              <span>Dedicated Public Objections Platform</span>
            </div>
            <p className="text-slate-400 text-xs leading-relaxed">
              A unified civic platform enabling citizens and residents to generate, sign, and submit formal
              statutory objection letters for all active public consultations and draft notifications.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="text-white font-bold text-sm">Quick Navigation</h4>
            <div className="text-xs space-y-1.5 text-slate-300 flex flex-col">
              <Link to="/" className="hover:text-sky-400 transition-colors flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-gov-gold" />
                <span>Browse Open Objection Topics</span>
              </Link>
              <Link to="/track" className="hover:text-sky-400 transition-colors flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-gov-gold" />
                <span>Track Existing Submission &amp; Print Letters</span>
              </Link>
              <Link to="/admin/login" className="hover:text-sky-400 transition-colors flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-gov-gold" />
                <span>Administrator Console</span>
              </Link>
            </div>
          </div>

          <div className="space-y-2 bg-slate-800/50 p-3.5 rounded border border-slate-700">
            <div className="flex items-center space-x-1.5 text-gov-gold font-semibold text-xs uppercase tracking-wide">
              <AlertCircle className="w-4 h-4" />
              <span>Immutable Record Guarantee</span>
            </div>
            <p className="text-xs text-slate-300 leading-normal">
              Enter your details once per consultation. All active objection letters for that topic are generated,
              signed, timestamped, and permanently preserved without alteration.
            </p>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-800 flex flex-col md:flex-row justify-between items-center text-xs text-slate-400 gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center -space-x-2 shrink-0">
              <img
                src="/lsalogo.jpeg"
                alt="Lakshadweep Students Association Logo"
                className="w-10 h-10 rounded-full border-2 border-gov-gold object-cover shadow-sm bg-white z-10"
              />
              <img
                src="/lsaflag.png"
                alt="Lakshadweep Students Association Flag"
                className="w-8 h-8 rounded-full border-2 border-slate-700 object-cover shadow-sm bg-white"
              />
            </div>
            <div>
              <p className="text-white font-bold text-sm tracking-wide">
                Lakshadweep Students Association Central Committee
              </p>
              <p className="text-slate-400 text-xs">
                &copy; {new Date().getFullYear()} Lakshadweep Students Association Central Committee. All rights reserved.
              </p>
            </div>
          </div>

          <div className="text-center md:text-right text-xs space-y-0.5">
            <p className="text-slate-300 font-medium">Public Pre-Legislative Consultation Initiative</p>
            <p className="text-slate-500 text-[11px]">Dedicated Objections Platform &bull; End-to-End Immutability</p>
          </div>
        </div>
      </div>
    </footer>
  );
};
