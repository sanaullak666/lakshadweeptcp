import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
  User,
  Calendar,
  PenTool,
  FileCheck,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  AlertCircle,
  Loader2,
  CheckCircle,
  Lock
} from 'lucide-react';
import { SignatureCapture } from '../components/SignatureCapture';
import {
  ApplicantFormData,
  CampaignItem,
  ISLANDS_LIST,
  IslandType,
  RelationshipType
} from '../types';
import {
  submitObjections,
  getPublicCampaignBySlug,
  checkApplicantDuplicate
} from '../services/api';

function escapeHtmlClient(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderClientPreview(
  templateHtml: string,
  formData: ApplicantFormData,
  signaturePreviewUrl: string
): string {
  let result = templateHtml || '';
  const parentText =
    formData.relationship && formData.parentSpouseName
      ? `${formData.relationship} ${formData.parentSpouseName}`
      : formData.parentSpouseName || '';
  const parentLineHtml = parentText
    ? `<p style="margin: 0 0 2pt 0;">${escapeHtmlClient(parentText)}</p>`
    : '';

  const addressParts: string[] = [];
  if (formData.houseName) addressParts.push(formData.houseName);
  if (formData.address && formData.address !== formData.houseName) addressParts.push(formData.address);
  if (formData.island) {
    addressParts.push(formData.island, 'Union Territory of Lakshadweep');
  } else {
    if (formData.city) addressParts.push(formData.city);
    if (formData.state) addressParts.push(formData.state);
  }
  const fullAddressLine = addressParts.join(', ') + (formData.pinCode ? ` – ${formData.pinCode}` : '');

  const customRemarksHtml = formData.customRemarks?.trim()
    ? `<div style="margin: 12pt 0; padding: 8pt 10pt; border-left: 2px solid #000;">
        <p style="margin: 0 0 4pt 0; font-weight: bold;">Additional Grounds / Remarks by the Undersigned:</p>
        <p style="margin: 0; text-align: justify; white-space: pre-line;">${escapeHtmlClient(formData.customRemarks.trim())}</p>
      </div>`
    : '';

  const sigHtml = signaturePreviewUrl
    ? `<img src="${signaturePreviewUrl}" alt="" style="max-height: 55px; max-width: 180px; object-fit: contain; vertical-align: middle;" />`
    : `<span style="color:#94a3b8;font-style:italic;font-size:11px;">[Signature Image Here]</span>`;

  result = result.replace(/\{\{PARENT_LINE_HTML\}\}/g, parentLineHtml);
  result = result.replace(/\{\{FULL_ADDRESS_LINE\}\}/g, escapeHtmlClient(fullAddressLine || '________________'));
  result = result.replace(/\{\{CUSTOM_REMARKS_BLOCK\}\}/g, customRemarksHtml);
  result = result.replace(/\{\{CUSTOM_REMARKS\}\}/g, escapeHtmlClient(formData.customRemarks || ''));
  result = result.replace(/\{\{FULL_NAME\}\}/g, escapeHtmlClient(formData.fullName || '………………………'));
  result = result.replace(/\{\{RELATIONSHIP\}\}/g, escapeHtmlClient(formData.relationship || ''));
  result = result.replace(/\{\{PARENT_SPOUSE_NAME\}\}/g, escapeHtmlClient(formData.parentSpouseName || '______________'));
  result = result.replace(/\{\{HOUSE_NAME\}\}/g, escapeHtmlClient(formData.houseName || formData.address || '______________'));
  result = result.replace(/\{\{ISLAND\}\}/g, escapeHtmlClient(formData.island || formData.city || '______________'));
  result = result.replace(/\{\{ADDRESS\}\}/g, escapeHtmlClient(formData.address || formData.houseName || '______________'));
  result = result.replace(/\{\{CITY\}\}/g, escapeHtmlClient(formData.city || formData.island || '______________'));
  result = result.replace(/\{\{STATE\}\}/g, escapeHtmlClient(formData.state || ''));
  result = result.replace(/\{\{PIN_CODE\}\}/g, escapeHtmlClient(formData.pinCode || '……'));
  result = result.replace(/\{\{EMAIL\}\}/g, escapeHtmlClient(formData.email || 'Nil'));
  result = result.replace(/\{\{PHONE\}\}/g, escapeHtmlClient(formData.phone || '………………………'));
  result = result.replace(/\{\{PLACE\}\}/g, escapeHtmlClient(formData.place || '______________'));
  result = result.replace(/\{\{DATE\}\}/g, escapeHtmlClient(formData.date || '__.__.2026'));

  if (formData.customFields) {
    for (const [k, v] of Object.entries(formData.customFields)) {
      const tok = k.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      result = result.replace(new RegExp(`\\{\\{${tok}\\}\\}`, 'g'), escapeHtmlClient(String(v || '')));
    }
  }

  result = result.replace(/\{\{SIGNATURE\}\}/g, sigHtml);
  return result;
}

export const SubmitPage: React.FC = () => {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug?: string }>();
  const targetSlug = slug || 'lakshadweep-tcp-2026';

  const [campaign, setCampaign] = useState<CampaignItem | null>(null);
  const [loadingCampaign, setLoadingCampaign] = useState<boolean>(true);
  const [campaignError, setCampaignError] = useState<string>('');

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [activePreviewIndex, setActivePreviewIndex] = useState<number>(0);

  const getFormattedToday = () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  };

  const [formData, setFormData] = useState<ApplicantFormData>({
    campaignSlug: targetSlug,
    fullName: '',
    relationship: 'S/o',
    parentSpouseName: '',
    houseName: '',
    island: '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    email: '',
    phone: '',
    place: '',
    date: getFormattedToday(),
    signatureType: 'drawn',
    signatureData: '',
    signatureFile: null,
    customRemarks: '',
    customFields: {},
    selectedLetterNumbers: [],
    idempotencyKey: ''
  });

  const [signaturePreviewUrl, setSignaturePreviewUrl] = useState<string>('');
  const [confirmedDeclaration, setConfirmedDeclaration] = useState<boolean>(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState<boolean>(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    exists: boolean;
    field?: 'phone' | 'email';
    message?: string;
    submissionId?: string;
  } | null>(null);

  useEffect(() => {
    const key = `idem_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    setFormData(prev => ({ ...prev, campaignSlug: targetSlug, idempotencyKey: key }));

    setLoadingCampaign(true);
    setCampaignError('');
    getPublicCampaignBySlug(targetSlug)
      .then(c => {
        setCampaign(c);
        const enabledNums = (c.letters || []).map(l => l.letterNumber);
        setFormData(prev => ({
          ...prev,
          campaignSlug: c.slug,
          selectedLetterNumbers: enabledNums
        }));
      })
      .catch(err => {
        setCampaignError(err.message || 'Objection topic not found');
      })
      .finally(() => setLoadingCampaign(false));
  }, [targetSlug]);

  const enabledLetters = campaign?.letters || [];
  const selectedLetters = useMemo(() => {
    if (!campaign) return [];
    if (campaign.letterSelectionMode !== 'user_selectable') return enabledLetters;
    const sel = formData.selectedLetterNumbers || [];
    return enabledLetters.filter(l => sel.includes(l.letterNumber));
  }, [campaign, enabledLetters, formData.selectedLetterNumbers]);

  const isRegistrationOpen =
    Boolean(campaign) &&
    campaign?.status === 'open' &&
    enabledLetters.length > 0 &&
    (!campaign?.closesAt || new Date(campaign.closesAt).getTime() >= Date.now());

  const isLakshadweepPreset = campaign?.formPreset === 'lakshadweep_resident';
  const allowManualDate = campaign ? campaign.allowManualDateEdit : true;

  const handlePhoneBlur = async () => {
    const cleanPhone = formData.phone.replace(/\D/g, '').trim();
    if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) return;

    setIsCheckingDuplicate(true);
    try {
      const res = await checkApplicantDuplicate(cleanPhone, '', campaign?.slug);
      if (res.exists) {
        setDuplicateInfo(res);
        setErrors(prev => ({
          ...prev,
          phone: res.message || 'This mobile number has already submitted an objection for this topic.'
        }));
      } else if (duplicateInfo?.field === 'phone') {
        setDuplicateInfo(null);
      }
    } catch {
      // Ignore background check error
    } finally {
      setIsCheckingDuplicate(false);
    }
  };

  const handleEmailBlur = async () => {
    const emailVal = formData.email.trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) return;

    setIsCheckingDuplicate(true);
    try {
      const res = await checkApplicantDuplicate('', emailVal, campaign?.slug);
      if (res.exists) {
        setDuplicateInfo(res);
        setErrors(prev => ({
          ...prev,
          email: res.message || 'This email address has already submitted an objection for this topic.'
        }));
      } else if (duplicateInfo?.field === 'email') {
        setDuplicateInfo(null);
      }
    } catch {
      // Ignore background check error
    } finally {
      setIsCheckingDuplicate(false);
    }
  };

  const handleIslandChange = (island: IslandType) => {
    setFormData(prev => ({
      ...prev,
      island,
      place: prev.place ? prev.place : island.toUpperCase()
    }));
    if (errors.island) setErrors(prev => ({ ...prev, island: '' }));
  };

  const toggleLetterSelection = (letterNum: number) => {
    setFormData(prev => {
      const current = prev.selectedLetterNumbers || [];
      const exists = current.includes(letterNum);
      const next = exists ? current.filter(n => n !== letterNum) : [...current, letterNum];
      return { ...prev, selectedLetterNumbers: next };
    });
    if (errors.letters) setErrors(prev => ({ ...prev, letters: '' }));
  };

  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.fullName.trim()) errs.fullName = 'Full Name is required';

    if (isLakshadweepPreset) {
      if (!formData.parentSpouseName.trim()) errs.parentSpouseName = 'Parent or Spouse name is required';
      if (!formData.houseName.trim()) errs.houseName = 'House Name is required';
      if (!formData.island) errs.island = 'Please select your Island';
      if (!formData.pinCode.trim()) {
        errs.pinCode = 'PIN Code is required';
      } else if (!/^\d{6}$/.test(formData.pinCode.trim())) {
        errs.pinCode = 'Must be a 6-digit PIN code (e.g. 682555)';
      }
    } else {
      if (!(formData.address || formData.houseName || '').trim()) {
        errs.address = 'Address is required';
      }
      if (formData.pinCode.trim() && !/^\d{6}$/.test(formData.pinCode.trim())) {
        errs.pinCode = 'PIN Code must be 6 digits';
      }
    }

    for (const f of campaign?.formSchema || []) {
      if (f.required && !String(formData.customFields?.[f.key] || '').trim()) {
        errs[`custom_${f.key}`] = `${f.label} is required`;
      }
    }

    if (campaign?.letterSelectionMode === 'user_selectable' && selectedLetters.length === 0) {
      errs.letters = 'Please select at least one objection letter.';
    }

    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errs.email = 'Please enter a valid email address';
    }

    const cleanPhone = formData.phone.replace(/\D/g, '').trim();
    if (!cleanPhone) {
      errs.phone = 'Mobile number is required';
    } else if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      errs.phone = 'Please enter a valid 10-digit Indian mobile number';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.place.trim()) errs.place = 'Place of signing is required';
    if (!formData.date.trim()) {
      errs.date = 'Date is required';
    } else if (!/^\d{2}\.\d{2}\.\d{4}$/.test(formData.date.trim())) {
      errs.date = 'Date must follow DD.MM.YYYY format';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep3 = (): boolean => {
    const errs: Record<string, string> = {};
    if (formData.signatureType === 'drawn' && !formData.signatureData) {
      errs.signature = 'Please draw your handwritten signature on the canvas.';
    } else if (formData.signatureType === 'uploaded') {
      if (!formData.signatureFile) {
        errs.signature = 'Please upload an image of your signature.';
      } else if (formData.signatureFile.size > 150 * 1024) {
        const sizeKb = Math.round(formData.signatureFile.size / 1024);
        errs.signature = `Signature file size is ${sizeKb} KB. Maximum allowed size is 150 KB.`;
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = async () => {
    if (!isRegistrationOpen) return;

    if (currentStep === 1) {
      if (!validateStep1()) return;

      setIsCheckingDuplicate(true);
      try {
        const res = await checkApplicantDuplicate(formData.phone, formData.email, campaign?.slug);
        if (res.exists) {
          setDuplicateInfo(res);
          if (res.field === 'phone') {
            setErrors(prev => ({
              ...prev,
              phone: res.message || 'This mobile number has already submitted an objection for this topic.'
            }));
          } else {
            setErrors(prev => ({
              ...prev,
              email: res.message || 'This email address has already submitted an objection for this topic.'
            }));
          }
          setIsCheckingDuplicate(false);
          return;
        }
      } catch {
        // Proceed on network error
      } finally {
        setIsCheckingDuplicate(false);
      }

      setCurrentStep(2);
    } else if (currentStep === 2 && validateStep2()) {
      setCurrentStep(3);
    } else if (currentStep === 3 && validateStep3()) {
      setActivePreviewIndex(0);
      setCurrentStep(4);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRegistrationOpen) {
      setSubmitError('Submissions for this topic are closed.');
      return;
    }
    if (!confirmedDeclaration) {
      setSubmitError('Please confirm the declaration checkbox before submitting.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');

    try {
      const result = await submitObjections(formData);
      navigate('/confirmation', { state: { submissionResult: result } });
    } catch (err: any) {
      setSubmitError(err.message || 'An error occurred while generating your objection letters. Please try again.');
      setIsSubmitting(false);
    }
  };

  if (loadingCampaign) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="inline-block animate-spin w-8 h-8 border-4 border-gov-blue border-t-transparent rounded-full mb-3" />
        <p className="text-xs text-slate-500">Loading objection form...</p>
      </div>
    );
  }

  if (campaignError || !campaign) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-800">Objection Topic Not Found</h2>
        <p className="text-xs text-slate-500">{campaignError || 'This consultation may have been removed.'}</p>
        <Link to="/" className="inline-block px-4 py-2 bg-gov-blue text-white rounded-lg text-xs font-semibold">
          &larr; Browse Open Objections
        </Link>
      </div>
    );
  }

  const activeLetter = selectedLetters[activePreviewIndex] || selectedLetters[0];

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      {/* Top Header Card */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link to="/" className="text-[11px] font-semibold text-gov-blue hover:underline">
                &larr; All Objections
              </Link>
              <span className="text-slate-300">|</span>
              <span className="text-xs font-bold text-gov-gold uppercase tracking-wider">
                {campaign.category}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {campaign.title}
            </h1>
            {campaign.statutoryNotice && (
              <p className="text-xs text-slate-500 mt-1">{campaign.statutoryNotice}</p>
            )}
          </div>

          <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-xs text-gov-navy max-w-xs shrink-0">
            <span className="font-bold block text-gov-blue">
              Single Form = {selectedLetters.length} {selectedLetters.length === 1 ? 'Letter' : 'Letters'}
            </span>
            Your submission will automatically generate {selectedLetters.length} formal objection{' '}
            {selectedLetters.length === 1 ? 'letter' : 'letters'}.
          </div>
        </div>

        {/* Closed / No Active Letters Notice */}
        {!isRegistrationOpen && (
          <div className="mt-4 p-4 sm:p-5 bg-red-50 border-2 border-red-300 rounded-xl text-slate-900 shadow-xs">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-red-900">
                  {campaign.status !== 'open'
                    ? 'Submissions Are Closed for This Topic'
                    : 'No Active Letters Currently Enabled'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  New submissions are currently unavailable for "{campaign.title}". Existing submissions remain accessible for tracking and download.
                </p>
                <div className="pt-1.5 flex flex-wrap items-center gap-2">
                  <Link
                    to="/"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-white px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50"
                  >
                    &larr; Browse Other Open Objections
                  </Link>
                  <Link
                    to="/track"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-gov-blue bg-white px-3.5 py-2 rounded-lg border border-slate-300 hover:border-gov-blue"
                  >
                    Track Existing Submission &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step Indicator */}
        <div className="grid grid-cols-4 gap-2 pt-6">
          {[
            { num: 1, title: 'Applicant Details', icon: User },
            { num: 2, title: 'Place & Date', icon: Calendar },
            { num: 3, title: 'Signature', icon: PenTool },
            { num: 4, title: 'Review & Submit', icon: FileCheck }
          ].map(step => {
            const isCompleted = currentStep > step.num;
            const isActive = currentStep === step.num;
            return (
              <div
                key={step.num}
                className={`flex flex-col items-center text-center p-2 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-gov-blue font-bold border border-blue-200'
                    : isCompleted
                    ? 'text-emerald-700 font-medium'
                    : 'text-slate-400'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs mb-1 ${
                    isActive
                      ? 'bg-gov-blue text-white shadow'
                      : isCompleted
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {isCompleted ? <CheckCircle className="w-4 h-4" /> : step.num}
                </div>
                <span className="text-xs hidden sm:block">{step.title}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Form Container */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 md:p-8">
        {/* STEP 1 */}
        {currentStep === 1 && (
          <div className="space-y-6">
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <User className="w-5 h-5 text-gov-blue" />
                <span>Step 1: Applicant Information</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Enter your details once. These will be inserted automatically into your objection letter(s).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Full Name */}
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name of Applicant <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="E.G. MOHAMMED KASIM"
                  value={formData.fullName}
                  onChange={e => setFormData({ ...formData, fullName: e.target.value.toUpperCase() })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.fullName ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.fullName && <p className="text-xs text-red-500 mt-1">{errors.fullName}</p>}
              </div>

              {/* Relationship & Parent/Spouse */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Relationship {isLakshadweepPreset && <span className="text-red-500">*</span>}
                </label>
                <select
                  value={formData.relationship}
                  onChange={e => setFormData({ ...formData, relationship: e.target.value as RelationshipType })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue bg-white"
                >
                  <option value="S/o">S/o (Son of)</option>
                  <option value="D/o">D/o (Daughter of)</option>
                  <option value="W/o">W/o (Wife of)</option>
                  <option value="C/o">C/o (Care of)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Parent / Spouse Name {isLakshadweepPreset && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="text"
                  placeholder="PARENT OR SPOUSE NAME"
                  value={formData.parentSpouseName}
                  onChange={e => setFormData({ ...formData, parentSpouseName: e.target.value.toUpperCase() })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.parentSpouseName ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.parentSpouseName && <p className="text-xs text-red-500 mt-1">{errors.parentSpouseName}</p>}
              </div>

              {isLakshadweepPreset ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      House Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="E.G. BEACH VIEW"
                      value={formData.houseName}
                      onChange={e => setFormData({ ...formData, houseName: e.target.value.toUpperCase() })}
                      className={`w-full px-3 py-2 text-sm border rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                        errors.houseName ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                      }`}
                    />
                    {errors.houseName && <p className="text-xs text-red-500 mt-1">{errors.houseName}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Island (Union Territory of Lakshadweep) <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={formData.island}
                      onChange={e => handleIslandChange(e.target.value as IslandType)}
                      className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue bg-white ${
                        errors.island ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                      }`}
                    >
                      <option value="">-- Select Island --</option>
                      {ISLANDS_LIST.map(isl => (
                        <option key={isl} value={isl}>
                          {isl}
                        </option>
                      ))}
                    </select>
                    {errors.island && <p className="text-xs text-red-500 mt-1">{errors.island}</p>}
                  </div>
                </>
              ) : (
                <>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Address / House &amp; Street <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="HOUSE NAME / STREET / LOCALITY"
                      value={formData.address || ''}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          address: e.target.value.toUpperCase(),
                          houseName: e.target.value.toUpperCase()
                        })
                      }
                      className={`w-full px-3 py-2 text-sm border rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                        errors.address ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                      }`}
                    />
                    {errors.address && <p className="text-xs text-red-500 mt-1">{errors.address}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      City / Town / Village
                    </label>
                    <input
                      type="text"
                      placeholder="CITY OR VILLAGE"
                      value={formData.city || ''}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          city: e.target.value.toUpperCase(),
                          place: formData.place ? formData.place : e.target.value.toUpperCase()
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      State / Union Territory
                    </label>
                    <input
                      type="text"
                      placeholder="STATE OR UT"
                      value={formData.state || ''}
                      onChange={e => setFormData({ ...formData, state: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue"
                    />
                  </div>
                </>
              )}

              {/* PIN Code */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIN Code {isLakshadweepPreset && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="e.g. 682555"
                  value={formData.pinCode}
                  onChange={e => setFormData({ ...formData, pinCode: e.target.value.replace(/\D/g, '') })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.pinCode ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.pinCode && <p className="text-xs text-red-500 mt-1">{errors.pinCode}</p>}
              </div>

              {/* Mobile Number */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  {isCheckingDuplicate && (
                    <span className="text-[11px] text-gov-blue flex items-center gap-1 font-medium">
                      <Loader2 className="w-3 h-3 animate-spin" /> Verifying...
                    </span>
                  )}
                </div>
                <input
                  type="tel"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={formData.phone}
                  onBlur={handlePhoneBlur}
                  onChange={e => {
                    const cleaned = e.target.value.replace(/\D/g, '');
                    setFormData({ ...formData, phone: cleaned });
                    if (errors.phone) setErrors(prev => ({ ...prev, phone: '' }));
                    if (duplicateInfo?.field === 'phone') setDuplicateInfo(null);
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.phone ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.phone && (
                  <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold text-red-800">Duplicate Submission Detected</p>
                      <p>{errors.phone}</p>
                      {duplicateInfo?.submissionId && (
                        <p className="pt-1 text-slate-700">
                          Reference ID: <span className="font-mono font-bold">{duplicateInfo.submissionId}</span>{' '}
                          <Link to={`/track?id=${duplicateInfo.submissionId}`} className="text-gov-blue font-semibold underline">
                            Track status &rarr;
                          </Link>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="email"
                  placeholder="e.g. applicant@example.com (optional)"
                  value={formData.email}
                  onBlur={handleEmailBlur}
                  onChange={e => {
                    setFormData({ ...formData, email: e.target.value.toLowerCase() });
                    if (errors.email) setErrors(prev => ({ ...prev, email: '' }));
                    if (duplicateInfo?.field === 'email') setDuplicateInfo(null);
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.email ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
              </div>

              {/* Dynamic Custom Form Fields */}
              {(campaign.formSchema || []).map(f => (
                <div key={f.key} className={f.type === 'textarea' ? 'md:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {f.label} {f.required && <span className="text-red-500">*</span>}
                  </label>
                  {f.type === 'select' ? (
                    <select
                      value={formData.customFields?.[f.key] || ''}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          customFields: { ...(formData.customFields || {}), [f.key]: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-gov-blue"
                    >
                      <option value="">-- Select --</option>
                      {(f.options || []).map(opt => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : f.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      placeholder={f.placeholder || ''}
                      value={formData.customFields?.[f.key] || ''}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          customFields: { ...(formData.customFields || {}), [f.key]: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
                    />
                  ) : (
                    <input
                      type="text"
                      placeholder={f.placeholder || ''}
                      value={formData.customFields?.[f.key] || ''}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          customFields: { ...(formData.customFields || {}), [f.key]: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
                    />
                  )}
                  {errors[`custom_${f.key}`] && (
                    <p className="text-xs text-red-500 mt-1">{errors[`custom_${f.key}`]}</p>
                  )}
                </div>
              ))}

              {/* Optional Personal Remarks */}
              {campaign.allowCustomRemarks && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Personal Remarks / Additional Objection Points <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Add any personal grounds or local observations you want included in your objection letter..."
                    value={formData.customRemarks || ''}
                    onChange={e => setFormData({ ...formData, customRemarks: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue"
                  />
                </div>
              )}

              {/* User-Selectable Letters Checkboxes (if configured) */}
              {campaign.letterSelectionMode === 'user_selectable' && enabledLetters.length > 1 && (
                <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                  <p className="text-xs font-bold text-slate-800">Select Letters to Generate:</p>
                  <div className="space-y-1.5">
                    {enabledLetters.map(l => (
                      <label key={l.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(formData.selectedLetterNumbers || []).includes(l.letterNumber)}
                          onChange={() => toggleLetterSelection(l.letterNumber)}
                          className="w-4 h-4 text-gov-blue rounded"
                        />
                        <span>
                          <strong>Letter {l.letterNumber}:</strong> {l.title}
                        </span>
                      </label>
                    ))}
                  </div>
                  {errors.letters && <p className="text-xs text-red-500">{errors.letters}</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: PLACE & DATE */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-gov-blue" />
                <span>Step 2: Place &amp; Date of Signing</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Place of Signing <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="E.G. KAVARATTI / KOCHI"
                  value={formData.place}
                  onChange={e => setFormData({ ...formData, place: e.target.value.toUpperCase() })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    errors.place ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                  }`}
                />
                {errors.place && <p className="text-xs text-red-500 mt-1">{errors.place}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date of Submission (DD.MM.YYYY) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.date}
                  disabled={!allowManualDate}
                  onChange={e => setFormData({ ...formData, date: e.target.value })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-gov-blue ${
                    !allowManualDate ? 'bg-slate-100 cursor-not-allowed text-slate-600' : 'bg-white'
                  } ${errors.date ? 'border-red-400 bg-red-50/30' : 'border-slate-300'}`}
                />
                {errors.date && <p className="text-xs text-red-500 mt-1">{errors.date}</p>}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">Preview of Date and Place block:</p>
              <p className="font-serif">Place: {formData.place || '____________'}</p>
              <p className="font-serif">Date: {formData.date || '__.__.2026'}</p>
            </div>
          </div>
        )}

        {/* STEP 3: SIGNATURE */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <PenTool className="w-5 h-5 text-gov-blue" />
                <span>Step 3: Signature Capture</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Your signature will be placed in all generated objection letters for this topic.
              </p>
            </div>

            <SignatureCapture
              signatureType={formData.signatureType}
              onTypeChange={type => setFormData({ ...formData, signatureType: type })}
              onDrawnSignatureChange={dataUrl => {
                setFormData(prev => ({ ...prev, signatureData: dataUrl }));
                setSignaturePreviewUrl(dataUrl);
                if (errors.signature) setErrors(prev => ({ ...prev, signature: '' }));
              }}
              onUploadedFileChange={(file, previewUrl) => {
                setFormData(prev => ({ ...prev, signatureFile: file }));
                setSignaturePreviewUrl(previewUrl);
                if (errors.signature) setErrors(prev => ({ ...prev, signature: '' }));
              }}
              initialSignatureData={signaturePreviewUrl}
            />

            {errors.signature && <p className="text-xs text-red-500 font-medium">{errors.signature}</p>}
          </div>
        )}

        {/* STEP 4: LIVE PREVIEW & DECLARATION */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-gov-blue" />
                <span>Step 4: Live Letter Inspection &amp; Confirmation</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Inspect your {selectedLetters.length} objection {selectedLetters.length === 1 ? 'letter' : 'letters'} below before submitting.
              </p>
            </div>

            {/* Dynamic Letter Tabs */}
            <div className="flex border-b border-slate-200 overflow-x-auto">
              {selectedLetters.map((l, idx) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setActivePreviewIndex(idx)}
                  className={`flex-1 min-w-[140px] py-3 px-3 text-xs sm:text-sm font-bold text-center border-b-2 transition-colors ${
                    activePreviewIndex === idx
                      ? 'border-gov-blue text-gov-blue bg-blue-50/50'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Letter {l.letterNumber}</span>
                  {l.badgeLabel && (
                    <span className="text-[11px] font-normal text-slate-500 block sm:inline sm:ml-1">
                      ({l.badgeLabel})
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Live Rendered HTML Preview */}
            {activeLetter && (
              <div className="border border-slate-300 rounded-lg bg-white p-6 md:p-8 max-h-[500px] overflow-y-auto shadow-inner">
                <div
                  className="font-serif text-xs md:text-sm leading-normal text-black space-y-3"
                  dangerouslySetInnerHTML={{
                    __html: renderClientPreview(activeLetter.contentHtml || '', formData, signaturePreviewUrl)
                  }}
                />
              </div>
            )}

            {/* Declaration */}
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedDeclaration}
                  onChange={e => {
                    setConfirmedDeclaration(e.target.checked);
                    if (submitError) setSubmitError('');
                  }}
                  className="mt-1 w-4 h-4 text-gov-blue border-slate-300 rounded focus:ring-gov-blue"
                />
                <span className="text-xs sm:text-sm text-slate-800 font-medium">
                  I confirm that the personal information and signature provided by me are correct and that I wish to submit{' '}
                  {selectedLetters.length === 1 ? 'this objection letter' : `these ${selectedLetters.length} objection letters`}.
                </span>
              </label>
            </div>

            {submitError && (
              <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg text-xs flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block text-sm">Submission Blocked</span>
                  <p className="mt-0.5">{submitError}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex justify-between items-center mt-8 pt-4 border-t border-slate-100">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {currentStep < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              disabled={!isRegistrationOpen}
              className={`px-6 py-2.5 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 transition-colors shadow ${
                !isRegistrationOpen
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  : 'bg-gov-blue hover:bg-gov-navy text-white'
              }`}
            >
              <span>{!isRegistrationOpen ? 'Closed' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || !confirmedDeclaration || !isRegistrationOpen}
              className="px-8 py-3 text-sm sm:text-base font-bold rounded-lg flex items-center gap-2 transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed bg-gov-emerald hover:bg-emerald-700 text-white"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Submitting &amp; Generating Letters...</span>
                </>
              ) : (
                <>
                  <FileCheck className="w-5 h-5" />
                  <span>
                    Submit {selectedLetters.length === 1 ? 'Objection' : `All ${selectedLetters.length} Objections`}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
