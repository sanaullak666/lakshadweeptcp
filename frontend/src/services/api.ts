import {
  ApplicantFormData,
  SubmissionResult,
  SubmissionDetailData,
  DashboardStats,
  SubmissionListItem,
  LetterTemplateItem,
  AuditLogItem,
  CampaignItem
} from '../types';

function getApiBase(): string {
  const envUrl = (import.meta as any).env?.VITE_API_URL;
  if (!envUrl) return '/api';
  const trimmed = envUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

const API_BASE = getApiBase();

async function parseJson<T = any>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!res.ok) {
      throw new Error(`Server returned status ${res.status}: ${res.statusText || 'Unable to connect to backend'}. Please verify backend server is running.`);
    }
    throw new Error('Received non-JSON response from server.');
  }

  if (!res.ok) {
    const err: any = new Error(data.message || `Request failed with status ${res.status} (${res.statusText})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data as T;
}

export function getAdminToken(): string | null {
  return localStorage.getItem('lakshadweep_admin_token');
}

export function setAdminToken(token: string) {
  localStorage.setItem('lakshadweep_admin_token', token);
}

export function clearAdminToken() {
  localStorage.removeItem('lakshadweep_admin_token');
}

export function getAuthHeaders(): Record<string, string> {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Public Campaigns API
export async function getPublicCampaigns(): Promise<CampaignItem[]> {
  const res = await fetch(`${API_BASE}/campaigns`);
  const data = await parseJson<any>(res);
  return data.campaigns || [];
}

export async function getPublicCampaignBySlug(slug: string): Promise<CampaignItem> {
  const res = await fetch(`${API_BASE}/campaigns/${encodeURIComponent(slug)}`);
  const data = await parseJson<any>(res);
  return data.campaign;
}

// Public Submissions API
export async function submitObjections(data: ApplicantFormData): Promise<SubmissionResult> {
  const formData = new FormData();
  if (data.campaignSlug) formData.append('campaignSlug', data.campaignSlug);
  formData.append('fullName', data.fullName);
  if (data.relationship) formData.append('relationship', data.relationship);
  if (data.parentSpouseName) formData.append('parentSpouseName', data.parentSpouseName);
  if (data.houseName) formData.append('houseName', data.houseName);
  if (data.island) formData.append('island', data.island);
  if (data.address) formData.append('address', data.address);
  if (data.city) formData.append('city', data.city);
  if (data.state) formData.append('state', data.state);
  if (data.pinCode) formData.append('pinCode', data.pinCode);
  formData.append('email', data.email);
  formData.append('phone', data.phone);
  formData.append('place', data.place);
  formData.append('date', data.date);
  formData.append('signatureType', data.signatureType);

  if (data.customRemarks) formData.append('customRemarks', data.customRemarks);
  if (data.customFields) formData.append('customFields', JSON.stringify(data.customFields));
  if (data.selectedLetterNumbers && data.selectedLetterNumbers.length > 0) {
    formData.append('selectedLetterNumbers', JSON.stringify(data.selectedLetterNumbers));
  }
  if (data.idempotencyKey) {
    formData.append('idempotencyKey', data.idempotencyKey);
  }

  if (data.signatureType === 'drawn' && data.signatureData) {
    formData.append('signatureData', data.signatureData);
  } else if (data.signatureType === 'uploaded' && data.signatureFile) {
    formData.append('signatureFile', data.signatureFile);
  }

  const response = await fetch(`${API_BASE}/submissions`, {
    method: 'POST',
    body: formData
  });

  return parseJson<SubmissionResult>(response);
}

export async function getPublicSettings(): Promise<Record<string, string>> {
  try {
    const res = await fetch(`${API_BASE}/submissions/settings`);
    const data = await parseJson<any>(res);
    return data.settings || {};
  } catch {
    return {};
  }
}

export async function checkApplicantDuplicate(
  phone: string,
  email?: string,
  campaignSlug?: string
): Promise<{ exists: boolean; field?: 'phone' | 'email'; message?: string; submissionId?: string }> {
  try {
    const cleanPhone = phone.replace(/\D/g, '').trim();
    const cleanEmail = (email || '').trim();

    if (!cleanPhone && !cleanEmail) return { exists: false };

    const params = new URLSearchParams();
    if (cleanPhone) params.append('phone', cleanPhone);
    if (cleanEmail) params.append('email', cleanEmail);
    if (campaignSlug) params.append('campaignSlug', campaignSlug);

    const res = await fetch(`${API_BASE}/submissions/check-duplicate?${params.toString()}`);
    const data = await parseJson<any>(res);
    return {
      exists: Boolean(data.exists),
      field: data.field,
      message: data.message,
      submissionId: data.submissionId
    };
  } catch {
    return { exists: false };
  }
}

export async function checkEmailExists(email: string): Promise<{ exists: boolean; message?: string; submissionId?: string }> {
  return checkApplicantDuplicate('', email);
}

export async function getSubmission(id: string, token?: string) {
  const url = `${API_BASE}/submissions/${id}${token ? `?token=${token}` : ''}`;
  const res = await fetch(url);
  return parseJson<any>(res);
}

// Admin Auth
export async function adminLogin(username: string, password: string) {
  const res = await fetch(`${API_BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  const data = await parseJson<any>(res);
  if (data.token) {
    setAdminToken(data.token);
  }
  return data;
}

export async function adminLogout() {
  try {
    await fetch(`${API_BASE}/admin/logout`, {
      method: 'POST',
      headers: { ...getAuthHeaders() }
    });
  } finally {
    clearAdminToken();
  }
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
) {
  const res = await fetch(`${API_BASE}/admin/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
  });
  return parseJson<any>(res);
}

// Admin Campaigns & Per-Letter Toggles API
export async function getAdminCampaigns(): Promise<CampaignItem[]> {
  const res = await fetch(`${API_BASE}/admin/campaigns`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await parseJson<any>(res);
  return data.campaigns || [];
}

export async function createCampaign(payload: any) {
  const res = await fetch(`${API_BASE}/admin/campaigns`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(payload)
  });
  return parseJson<any>(res);
}

export async function updateCampaign(id: number, payload: any) {
  const res = await fetch(`${API_BASE}/admin/campaigns/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(payload)
  });
  return parseJson<any>(res);
}

export async function updateCampaignStatus(id: number, status: 'draft' | 'open' | 'closed' | 'archived') {
  const res = await fetch(`${API_BASE}/admin/campaigns/${id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ status })
  });
  return parseJson<any>(res);
}

export async function addCampaignLetter(campaignId: number, payload: any) {
  const res = await fetch(`${API_BASE}/admin/campaigns/${campaignId}/letters`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(payload)
  });
  return parseJson<any>(res);
}

export async function toggleCampaignLetter(letterId: number, isEnabled?: boolean) {
  const res = await fetch(`${API_BASE}/admin/letters/${letterId}/toggle`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(isEnabled !== undefined ? { isEnabled } : {})
  });
  return parseJson<any>(res);
}

export async function updateCampaignLetterMeta(letterId: number, payload: any) {
  const res = await fetch(`${API_BASE}/admin/letters/${letterId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(payload)
  });
  return parseJson<any>(res);
}

export async function deleteCampaign(id: number) {
  const res = await fetch(`${API_BASE}/admin/campaigns/${id}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });
  return parseJson<any>(res);
}

export async function deleteCampaignLetter(letterId: number, force: boolean = false) {
  const query = force ? '?force=true' : '';
  const res = await fetch(`${API_BASE}/admin/letters/${letterId}${query}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });
  return parseJson<any>(res);
}

// Admin Dashboard & Submissions
export async function getDashboardStats(campaignId?: number | string): Promise<DashboardStats> {
  const query = campaignId && campaignId !== 'All' ? `?campaignId=${campaignId}` : '';
  const res = await fetch(`${API_BASE}/admin/dashboard-stats${query}`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await parseJson<any>(res);
  return data.stats;
}

export async function getSubmissionsList(params: {
  page?: number;
  limit?: number;
  search?: string;
  island?: string;
  status?: string;
  campaignId?: string;
  dateRange?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<{ submissions: SubmissionListItem[]; pagination: any }> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  if (params.search) query.set('search', params.search);
  if (params.island) query.set('island', params.island);
  if (params.status) query.set('status', params.status);
  if (params.campaignId) query.set('campaignId', params.campaignId);
  if (params.dateRange) query.set('dateRange', params.dateRange);
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);

  const res = await fetch(`${API_BASE}/admin/submissions?${query.toString()}`, {
    headers: { ...getAuthHeaders() }
  });
  return parseJson<{ submissions: SubmissionListItem[]; pagination: any }>(res);
}

export async function getSubmissionDetail(id: string): Promise<SubmissionDetailData> {
  const res = await fetch(`${API_BASE}/admin/submissions/${id}`, {
    headers: { ...getAuthHeaders() }
  });
  return parseJson<SubmissionDetailData>(res);
}

export async function updateSubmissionStatus(id: string, status: string, remarks?: string) {
  const res = await fetch(`${API_BASE}/admin/submissions/${id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ status, remarks })
  });
  return parseJson<any>(res);
}

export async function addAdminNote(id: string, note: string) {
  const res = await fetch(`${API_BASE}/admin/submissions/${id}/notes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ note })
  });
  return parseJson<any>(res);
}

export async function updateSubmission(id: string, data: any) {
  const res = await fetch(`${API_BASE}/admin/submissions/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(data)
  });
  return parseJson<any>(res);
}

export async function deleteSubmission(id: string) {
  const res = await fetch(`${API_BASE}/admin/submissions/${id}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });
  return parseJson<any>(res);
}

export function getExportCsvUrl(island?: string, status?: string, campaignId?: string): string {
  const query = new URLSearchParams();
  if (island && island !== 'All') query.set('island', island);
  if (status && status !== 'All') query.set('status', status);
  if (campaignId && campaignId !== 'All') query.set('campaignId', campaignId);
  const token = getAdminToken();
  if (token) query.set('admin_token', token);
  return `${API_BASE}/admin/export?${query.toString()}`;
}

export async function getTemplates(campaignId?: number, campaignLetterId?: number): Promise<LetterTemplateItem[]> {
  const query = new URLSearchParams();
  if (campaignId) query.set('campaignId', String(campaignId));
  if (campaignLetterId) query.set('campaignLetterId', String(campaignLetterId));
  const qs = query.toString() ? `?${query.toString()}` : '';
  const res = await fetch(`${API_BASE}/templates${qs}`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await parseJson<any>(res);
  return data.templates;
}

export async function getTemplateById(id: number | string): Promise<LetterTemplateItem> {
  const res = await fetch(`${API_BASE}/templates/${id}`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await parseJson<any>(res);
  return data.template;
}

export async function previewTemplate(payload: string | {
  contentHtml?: string;
  bodyHtml?: string;
  title?: string;
  toBlock?: string;
  subject?: string;
  reference?: string;
  copyTo?: string[] | string;
  autoWrapper?: boolean;
  allowCustomRemarks?: boolean;
}) {
  const body = typeof payload === 'string' ? { contentHtml: payload } : payload;
  const res = await fetch(`${API_BASE}/templates/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await parseJson<any>(res);
  return data.previewHtml;
}

export async function createTemplateVersion(payload: {
  campaignId?: number;
  campaignLetterId?: number;
  letterNumber?: number;
  title: string;
  version: string;
  subject?: string;
  reference?: string;
  toBlock?: string;
  copyTo?: string[] | string;
  bodyHtml?: string;
  contentHtml?: string;
  editorMode?: 'rich_text' | 'raw_html';
  autoWrapper?: boolean;
  activateImmediately?: boolean;
}) {
  const res = await fetch(`${API_BASE}/templates`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(payload)
  });
  return parseJson<any>(res);
}

export async function activateTemplateVersion(id: number | string) {
  const res = await fetch(`${API_BASE}/templates/${id}/activate`, {
    method: 'POST',
    headers: { ...getAuthHeaders() }
  });
  return parseJson<any>(res);
}

export async function getAuditLogs(page: number = 1, limit: number = 30): Promise<{ logs: AuditLogItem[]; pagination: any }> {
  const res = await fetch(`${API_BASE}/admin/audit-logs?page=${page}&limit=${limit}`, {
    headers: { ...getAuthHeaders() }
  });
  return parseJson<{ logs: AuditLogItem[]; pagination: any }>(res);
}

export async function updateAppSetting(key: string, value: string) {
  const res = await fetch(`${API_BASE}/admin/settings`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ key, value })
  });
  return parseJson<any>(res);
}
