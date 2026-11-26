import { Router } from 'express';
import {
  adminLogin,
  adminLogout,
  changeAdminPassword,
  getDashboardStats,
  getSubmissions,
  getSubmissionDetail,
  updateSubmissionStatus,
  addAdminNote,
  updateSubmission,
  deleteSubmission,
  exportSubmissionsCsv,
  getAuditLogs,
  updateAppSetting
} from '../controllers/adminController';
import {
  getAdminCampaigns,
  createCampaign,
  updateCampaign,
  updateCampaignStatus,
  deleteCampaign,
  addCampaignLetter,
  toggleCampaignLetter,
  updateCampaignLetterMeta,
  deleteCampaignLetter
} from '../controllers/campaignController';
import { authenticateAdmin } from '../middleware/auth';
import { adminLoginLimiter } from '../middleware/rateLimiter';
import { validateAdminLogin } from '../middleware/validator';

const router = Router();

// Authentication
router.post('/login', adminLoginLimiter, validateAdminLogin, adminLogin);
router.post('/logout', authenticateAdmin, adminLogout);
router.post('/change-password', authenticateAdmin, changeAdminPassword);

// Dashboard
router.get('/dashboard-stats', authenticateAdmin, getDashboardStats);

// Campaigns / Objection Topics & Per-Letter Toggles
router.get('/campaigns', authenticateAdmin, getAdminCampaigns);
router.post('/campaigns', authenticateAdmin, createCampaign);
router.put('/campaigns/:id', authenticateAdmin, updateCampaign);
router.patch('/campaigns/:id/status', authenticateAdmin, updateCampaignStatus);
router.delete('/campaigns/:id', authenticateAdmin, deleteCampaign);
router.post('/campaigns/:id/letters', authenticateAdmin, addCampaignLetter);
router.patch('/letters/:letterId/toggle', authenticateAdmin, toggleCampaignLetter);
router.put('/letters/:letterId', authenticateAdmin, updateCampaignLetterMeta);
router.delete('/letters/:letterId', authenticateAdmin, deleteCampaignLetter);

// Submissions management
router.get('/submissions', authenticateAdmin, getSubmissions);
router.get('/submissions/:id', authenticateAdmin, getSubmissionDetail);
router.put('/submissions/:id', authenticateAdmin, updateSubmission);
router.delete('/submissions/:id', authenticateAdmin, deleteSubmission);
router.patch('/submissions/:id/status', authenticateAdmin, updateSubmissionStatus);
router.post('/submissions/:id/notes', authenticateAdmin, addAdminNote);

// Export
router.get('/export', authenticateAdmin, exportSubmissionsCsv);

// Audit logs
router.get('/audit-logs', authenticateAdmin, getAuditLogs);

// System settings
router.patch('/settings', authenticateAdmin, updateAppSetting);

export default router;
