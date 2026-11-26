import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import pool from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth';
import { logAudit } from '../services/auditService';
import { replacePlaceholders } from '../services/templateService';

function getClientIp(req: Request): string | undefined {
  const ip = req.ip || req.socket.remoteAddress;
  return Array.isArray(ip) ? ip[0] : ip;
}

export async function adminLogin(req: Request, res: Response) {
  try {
    const { username, password } = req.body;

    const [admins]: any = await pool.query(
      'SELECT * FROM admins WHERE (username = ? OR email = ?) AND is_active = TRUE',
      [username, username]
    );

    if (admins.length === 0) {
      await logAudit({
        action: 'FAILED_LOGIN',
        details: `Failed login attempt for username/email: ${username}`,
        ipAddress: getClientIp(req)
      });
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    const admin = admins[0];
    const isMatch = await bcrypt.compare(password, admin.password_hash);

    if (!isMatch) {
      await logAudit({
        action: 'FAILED_LOGIN',
        adminUsername: admin.username,
        details: 'Incorrect password entered',
        ipAddress: getClientIp(req)
      });
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    const secret = process.env.JWT_SECRET || 'lakshadweep_town_country_planning_secure_jwt_secret_2026_super_key';
    const token = jwt.sign(
      { id: admin.id, username: admin.username, email: admin.email, role: admin.role },
      secret,
      { expiresIn: '24h' }
    );

    await logAudit({
      action: 'LOGIN',
      adminUsername: admin.username,
      details: 'Admin logged in successfully',
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      admin: {
        id: admin.id,
        username: admin.username,
        email: admin.email,
        fullName: admin.full_name,
        role: admin.role
      }
    });
  } catch (err: any) {
    console.error('[adminLogin Error]:', err);
    return res.status(500).json({ success: false, message: 'Server error during authentication' });
  }
}

export async function adminLogout(req: AuthenticatedRequest, res: Response) {
  if (req.admin) {
    await logAudit({
      action: 'LOGOUT',
      adminUsername: req.admin.username,
      details: 'Admin logged out',
      ipAddress: getClientIp(req)
    });
  }
  return res.status(200).json({ success: true, message: 'Logged out successfully' });
}

export async function changeAdminPassword(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.admin) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required.'
      });
    }

    if (String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.'
      });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation password do not match.'
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password.'
      });
    }

    const [admins]: any = await pool.query(
      'SELECT * FROM admins WHERE (id = ? OR username = ?) AND is_active = TRUE LIMIT 1',
      [req.admin.id, req.admin.username]
    );

    if (!admins || admins.length === 0) {
      return res.status(404).json({ success: false, message: 'Admin account not found' });
    }

    const admin = admins[0];
    const isMatch = await bcrypt.compare(String(currentPassword), admin.password_hash);
    if (!isMatch) {
      await logAudit({
        action: 'FAILED_PASSWORD_CHANGE',
        adminUsername: admin.username,
        details: 'Incorrect current password provided during password change attempt',
        ipAddress: getClientIp(req)
      });
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(String(newPassword), 10);
    await pool.query(
      'UPDATE admins SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [newHash, admin.id]
    );

    await logAudit({
      action: 'CHANGE_PASSWORD',
      adminUsername: admin.username,
      targetType: 'Admin',
      targetId: String(admin.id),
      details: 'Admin password updated successfully',
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      message: 'Admin password updated successfully.'
    });
  } catch (err: any) {
    console.error('[changeAdminPassword Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update admin password' });
  }
}

export async function getDashboardStats(req: AuthenticatedRequest, res: Response) {
  try {
    const campaignId = req.query.campaignId ? parseInt(String(req.query.campaignId), 10) : null;
    const campWhere = campaignId ? 'WHERE campaign_id = ?' : '';
    const campAnd = campaignId ? 'AND campaign_id = ?' : '';
    const campParams = campaignId ? [campaignId] : [];

    const [[{ total }]]: any = await pool.query(`SELECT COUNT(*) AS total FROM submissions ${campWhere}`, campParams);
    const [[{ today }]]: any = await pool.query(
      `SELECT COUNT(*) AS today FROM submissions WHERE DATE(created_at) = CURDATE() ${campAnd}`,
      campParams
    );
    const [[{ thisWeek }]]: any = await pool.query(
      `SELECT COUNT(*) AS thisWeek FROM submissions WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) ${campAnd}`,
      campParams
    );
    const [[{ thisMonth }]]: any = await pool.query(
      `SELECT COUNT(*) AS thisMonth FROM submissions WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) ${campAnd}`,
      campParams
    );

    const [statusCounts]: any = await pool.query(
      `SELECT status, COUNT(*) AS count FROM submissions ${campWhere} GROUP BY status`,
      campParams
    );

    const [islandCounts]: any = await pool.query(
      `SELECT COALESCE(NULLIF(TRIM(island), ''), 'General') AS island, COUNT(*) AS count
       FROM submissions ${campWhere}
       GROUP BY COALESCE(NULLIF(TRIM(island), ''), 'General')
       ORDER BY count DESC`,
      campParams
    );

    const [timeline]: any = await pool.query(
      `SELECT DATE(created_at) as date, COUNT(*) as count
       FROM submissions
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) ${campAnd}
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      campParams
    );

    return res.status(200).json({
      success: true,
      stats: {
        total,
        today,
        thisWeek,
        thisMonth,
        statusCounts: (statusCounts || []).reduce(
          (acc: any, cur: any) => {
            if (cur && cur.status) acc[cur.status] = Number(cur.count) || 0;
            return acc;
          },
          { Submitted: 0, 'Under Review': 0, Reviewed: 0, Forwarded: 0, Rejected: 0 }
        ),
        islandCounts: (islandCounts || []).map((cur: any) => ({
          island: String(cur.island || 'General').trim(),
          count: Number(cur.count) || 0
        })),
        timeline: (timeline || []).map((cur: any) => {
          let dateStr = '';
          if (cur.date instanceof Date) {
            dateStr = cur.date.toISOString().split('T')[0];
          } else if (typeof cur.date === 'string') {
            dateStr = cur.date.split('T')[0];
          } else {
            dateStr = String(cur.date || '');
          }
          return {
            date: dateStr,
            count: Number(cur.count) || 0
          };
        })
      }
    });
  } catch (err: any) {
    console.error('[getDashboardStats Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve dashboard statistics' });
  }
}

export async function getSubmissions(req: AuthenticatedRequest, res: Response) {
  try {
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = parseInt((req.query.limit as string) || '15', 10);
    const offset = (page - 1) * limit;

    const search = ((req.query.search as string) || '').trim();
    const island = req.query.island as string;
    const status = req.query.status as string;
    const campaignId = req.query.campaignId as string;
    const dateRange = req.query.dateRange as string;
    const dateFrom = req.query.dateFrom as string;
    const dateTo = req.query.dateTo as string;

    const conditions: string[] = [];
    const params: any[] = [];

    if (campaignId && campaignId !== 'All') {
      conditions.push('s.campaign_id = ?');
      params.push(parseInt(campaignId, 10));
    }

    if (search) {
      conditions.push('(s.submission_id LIKE ? OR s.full_name LIKE ? OR s.house_name LIKE ? OR s.phone LIKE ? OR s.email LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term, term);
    }

    if (island && island !== 'All') {
      conditions.push('s.island = ?');
      params.push(island);
    }

    if (status && status !== 'All') {
      conditions.push('s.status = ?');
      params.push(status);
    }

    if (dateRange === 'today') {
      conditions.push('DATE(s.created_at) = CURDATE()');
    } else if (dateRange === 'yesterday') {
      conditions.push('DATE(s.created_at) = DATE_SUB(CURDATE(), INTERVAL 1 DAY)');
    } else if (dateRange === '7days') {
      conditions.push('s.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)');
    } else if (dateRange === '30days') {
      conditions.push('s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)');
    } else if (dateRange === 'custom' && dateFrom && dateTo) {
      conditions.push('DATE(s.created_at) BETWEEN ? AND ?');
      params.push(dateFrom, dateTo);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRows]: any = await pool.query(
      `SELECT COUNT(*) AS total FROM submissions s ${whereClause}`,
      params
    );
    const total = countRows[0].total;

    const [rows]: any = await pool.query(
      `SELECT s.id, s.campaign_id, c.title AS campaign_title, c.slug AS campaign_slug,
              s.submission_id, s.full_name, s.relationship, s.parent_spouse_name,
              s.house_name, s.island, s.pin_code, s.email, s.phone, s.place, s.submission_date,
              s.status, s.created_at, s.access_token
       FROM submissions s
       LEFT JOIN campaigns c ON c.id = s.campaign_id
       ${whereClause}
       ORDER BY s.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    // Attach generated letter numbers per submission
    const subIds = (rows || []).map((r: any) => r.submission_id);
    const lettersBySub = new Map<string, number[]>();
    if (subIds.length > 0) {
      const placeholders = subIds.map(() => '?').join(',');
      const [letterRows]: any = await pool.query(
        `SELECT submission_id, letter_number FROM objection_letters WHERE submission_id IN (${placeholders}) ORDER BY letter_number ASC`,
        subIds
      );
      for (const lr of letterRows || []) {
        const list = lettersBySub.get(lr.submission_id) || [];
        list.push(Number(lr.letter_number));
        lettersBySub.set(lr.submission_id, list);
      }
    }

    const enrichedRows = (rows || []).map((r: any) => ({
      ...r,
      letter_numbers: lettersBySub.get(r.submission_id) || []
    }));

    return res.status(200).json({
      success: true,
      submissions: enrichedRows,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err: any) {
    console.error('[getSubmissions Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve submissions' });
  }
}

export async function getSubmissionDetail(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;

    const [subs]: any = await pool.query(
      `SELECT s.*, c.title AS campaign_title, c.slug AS campaign_slug,
              c.target_authority_name, c.target_authority_email
       FROM submissions s
       LEFT JOIN campaigns c ON c.id = s.campaign_id
       WHERE s.submission_id = ?
       ORDER BY s.id DESC`,
      [id]
    );
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    const sub = subs[0];
    const actualSubId = sub.submission_id;

    const [sigs]: any = await pool.query('SELECT * FROM signatures WHERE submission_id = ? LIMIT 1', [actualSubId]);
    let signatureUrl = '';
    if (sigs.length > 0) {
      const sig = sigs[0];
      const relPath = path.relative(path.resolve(__dirname, '../../uploads'), sig.file_path).replace(/\\/g, '/');
      signatureUrl = `/uploads/${relPath}`;
    }

    const [letters]: any = await pool.query(
      'SELECT id, letter_number, template_version, letter_title, final_html, created_at FROM objection_letters WHERE submission_id = ? ORDER BY letter_number ASC',
      [actualSubId]
    );

    const [history]: any = await pool.query(
      'SELECT * FROM submission_status_history WHERE submission_id = ? ORDER BY id ASC',
      [actualSubId]
    );

    const [notes]: any = await pool.query(
      'SELECT * FROM admin_notes WHERE submission_id = ? ORDER BY id DESC',
      [actualSubId]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'VIEW_SUBMISSION',
      targetType: 'Submission',
      targetId: String(id),
      details: `Viewed details for submission ${id}`,
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      submission: {
        id: sub.id,
        campaignId: sub.campaign_id,
        campaignTitle: sub.campaign_title || 'Objection Submission',
        campaignSlug: sub.campaign_slug || '',
        targetAuthorityName: sub.target_authority_name || '',
        submissionId: sub.submission_id,
        fullName: sub.full_name,
        relationship: sub.relationship,
        parentSpouseName: sub.parent_spouse_name,
        houseName: sub.house_name,
        island: sub.island,
        pinCode: sub.pin_code,
        email: sub.email,
        phone: sub.phone,
        place: sub.place,
        submissionDate: sub.submission_date,
        customData: sub.custom_data ? JSON.parse(sub.custom_data) : {},
        status: sub.status,
        submittedAt: sub.created_at,
        accessToken: sub.access_token,
        signatureUrl,
        signatureType: sigs.length > 0 ? sigs[0].signature_type : null
      },
      letters: letters.map((l: any) => ({
        letterNumber: l.letter_number,
        title: l.letter_title,
        templateVersion: l.template_version,
        finalHtml: l.final_html,
        createdAt: l.created_at,
        viewUrl: `/api/submissions/${id}/letters/${l.letter_number}/view?token=${sub.access_token}`,
        downloadUrl: `/api/submissions/${id}/letters/${l.letter_number}/download?token=${sub.access_token}`
      })),
      zipDownloadUrl: `/api/submissions/${id}/download-both?token=${sub.access_token}`,
      statusHistory: history,
      notes
    });
  } catch (err: any) {
    console.error('[getSubmissionDetail Error]:', err);
    return res.status(500).json({ success: false, message: 'Server error retrieving submission detail' });
  }
}

export async function updateSubmissionStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;
    const { status, remarks } = req.body;

    const validStatuses = ['Submitted', 'Under Review', 'Reviewed', 'Forwarded', 'Rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value' });
    }

    const [subs]: any = await pool.query('SELECT status FROM submissions WHERE submission_id = ?', [id]);
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }

    const oldStatus = subs[0].status;

    await pool.query('UPDATE submissions SET status = ? WHERE submission_id = ?', [status, id]);

    await pool.query(
      `INSERT INTO submission_status_history (submission_id, old_status, new_status, changed_by, remarks)
       VALUES (?, ?, ?, ?, ?)`,
      [id, oldStatus, status, req.admin?.username || 'Admin', remarks || null]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_STATUS',
      targetType: 'Submission',
      targetId: String(id),
      details: `Status changed from ${oldStatus} to ${status}. Remarks: ${remarks || 'None'}`,
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      message: `Status updated successfully to ${status}`,
      oldStatus,
      newStatus: status
    });
  } catch (err: any) {
    console.error('[updateSubmissionStatus Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update status' });
  }
}

export async function addAdminNote(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;
    const { note } = req.body;

    if (!note || note.trim().length === 0) {
      return res.status(400).json({ success: false, message: 'Note content cannot be empty' });
    }

    await pool.query(
      `INSERT INTO admin_notes (submission_id, admin_name, note)
       VALUES (?, ?, ?)`,
      [id, req.admin?.username || 'Admin', note.trim()]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'ADD_NOTE',
      targetType: 'Submission',
      targetId: String(id),
      details: `Added private note to submission ${id}`,
      ipAddress: getClientIp(req)
    });

    return res.status(201).json({
      success: true,
      message: 'Note added successfully'
    });
  } catch (err: any) {
    console.error('[addAdminNote Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to save admin note' });
  }
}

export async function exportSubmissionsCsv(req: AuthenticatedRequest, res: Response) {
  try {
    const island = req.query.island as string;
    const status = req.query.status as string;
    const campaignId = req.query.campaignId as string;

    const conditions: string[] = [];
    const params: any[] = [];

    if (campaignId && campaignId !== 'All') {
      conditions.push('s.campaign_id = ?');
      params.push(parseInt(campaignId, 10));
    }
    if (island && island !== 'All') {
      conditions.push('s.island = ?');
      params.push(island);
    }
    if (status && status !== 'All') {
      conditions.push('s.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows]: any = await pool.query(
      `SELECT s.submission_id, c.title AS campaign_title, s.full_name, s.relationship, s.parent_spouse_name,
              s.house_name, s.island, s.pin_code, s.email, s.phone, s.place, s.submission_date, s.status, s.created_at
       FROM submissions s
       LEFT JOIN campaigns c ON c.id = s.campaign_id
       ${whereClause}
       ORDER BY s.id ASC`,
      params
    );

    const headers = [
      'Submission ID',
      'Objection Topic',
      'Full Name',
      'Relationship',
      'Parent/Spouse Name',
      'House/Address',
      'Island/City',
      'PIN Code',
      'Email',
      'Phone',
      'Place',
      'Submission Date',
      'Submission Time',
      'Status'
    ];

    const csvLines = [headers.map(h => `"${h}"`).join(',')];

    for (const r of rows) {
      const createdDate = new Date(r.created_at);
      const timeStr = createdDate.toTimeString().split(' ')[0];
      const values = [
        r.submission_id,
        r.campaign_title || 'TCP Rules 2026',
        r.full_name,
        r.relationship,
        r.parent_spouse_name,
        r.house_name,
        r.island,
        r.pin_code,
        r.email,
        r.phone,
        r.place,
        r.submission_date,
        timeStr,
        r.status
      ];
      csvLines.push(values.map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(','));
    }

    const csvContent = csvLines.join('\r\n');

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'EXPORT_CSV',
      details: `Exported ${rows.length} submissions to CSV`,
      ipAddress: getClientIp(req)
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Objections_Export_${Date.now()}.csv"`);
    return res.send(csvContent);
  } catch (err: any) {
    console.error('[exportSubmissionsCsv Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate CSV export' });
  }
}

export async function getAuditLogs(req: AuthenticatedRequest, res: Response) {
  try {
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = parseInt((req.query.limit as string) || '30', 10);
    const offset = (page - 1) * limit;

    const [[{ total }]]: any = await pool.query('SELECT COUNT(*) AS total FROM audit_logs');
    const [logs]: any = await pool.query(
      'SELECT * FROM audit_logs ORDER BY id DESC LIMIT ? OFFSET ?',
      [limit, offset]
    );

    return res.status(200).json({
      success: true,
      logs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve audit logs' });
  }
}

export async function updateAppSetting(req: AuthenticatedRequest, res: Response) {
  try {
    const { key, value } = req.body;
    if (!key) {
      return res.status(400).json({ success: false, message: 'Setting key is required' });
    }

    const [existing]: any = await pool.query(
      'SELECT setting_key FROM app_settings WHERE setting_key = ?',
      [key]
    );

    if (existing && existing.length > 0) {
      await pool.query(
        'UPDATE app_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = ?',
        [String(value), key]
      );
    } else {
      await pool.query(
        'INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)',
        [key, String(value)]
      );
    }

    // Keep Campaign #1 synced if registration_open is modified directly
    if (key === 'registration_open') {
      await pool.query(
        "UPDATE campaigns SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE slug = 'lakshadweep-tcp-2026'",
        [String(value) === 'true' ? 'open' : 'closed']
      );
    }

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_SETTING',
      details: `Updated setting ${key} = ${value}`,
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({ success: true, message: `Setting ${key} updated successfully` });
  } catch (err: any) {
    console.error('[updateAppSetting error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update setting' });
  }
}

export async function updateSubmission(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;
    const {
      fullName,
      relationship,
      parentSpouseName,
      houseName,
      island,
      pinCode,
      email,
      phone,
      place,
      submissionDate,
      status
    } = req.body;

    const [subs]: any = await pool.query('SELECT * FROM submissions WHERE submission_id = ?', [id]);
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    const current = subs[0];

    const updatedFullName = fullName !== undefined ? String(fullName).trim() : current.full_name;
    const updatedRelationship = relationship !== undefined ? String(relationship).trim() : current.relationship;
    const updatedParentSpouse = parentSpouseName !== undefined ? String(parentSpouseName).trim() : current.parent_spouse_name;
    const updatedHouseName = houseName !== undefined ? String(houseName).trim() : current.house_name;
    const updatedIsland = island !== undefined ? String(island).trim() : current.island;
    const updatedPinCode = pinCode !== undefined ? String(pinCode).trim() : current.pin_code;
    const updatedEmail = email !== undefined ? (String(email).trim().toLowerCase() || null) : current.email;
    const updatedPhone = phone !== undefined ? String(phone).replace(/\D/g, '').trim() : current.phone;
    const updatedPlace = place !== undefined ? String(place).trim() : current.place;
    const updatedDate = submissionDate !== undefined ? String(submissionDate).trim() : current.submission_date;
    const updatedStatus = status !== undefined ? String(status).trim() : current.status;

    await pool.query(
      `UPDATE submissions SET
        full_name = ?,
        relationship = ?,
        parent_spouse_name = ?,
        house_name = ?,
        island = ?,
        pin_code = ?,
        email = ?,
        phone = ?,
        place = ?,
        submission_date = ?,
        status = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE submission_id = ?`,
      [
        updatedFullName,
        updatedRelationship,
        updatedParentSpouse,
        updatedHouseName,
        updatedIsland,
        updatedPinCode,
        updatedEmail,
        updatedPhone,
        updatedPlace,
        updatedDate,
        updatedStatus,
        id
      ]
    );

    // Re-render only against the exact campaign + template_version originally submitted (preserves immutability)
    try {
      const [existingLetters]: any = await pool.query(
        'SELECT letter_number, template_version, campaign_letter_id FROM objection_letters WHERE submission_id = ?',
        [id]
      );
      const [signatures]: any = await pool.query('SELECT * FROM signatures WHERE submission_id = ? LIMIT 1', [id]);
      let sigHtml = '';
      if (signatures.length > 0 && signatures[0].file_path && fs.existsSync(signatures[0].file_path)) {
        const sigBuf = fs.readFileSync(signatures[0].file_path);
        const base64Data = `data:${signatures[0].mime_type};base64,${sigBuf.toString('base64')}`;
        sigHtml = `<img src="${base64Data}" alt="" style="max-height: 55px; max-width: 180px; object-fit: contain; vertical-align: middle;" />`;
      }

      const customData = current.custom_data ? JSON.parse(current.custom_data) : {};
      const replacementData = {
        fullName: updatedFullName,
        relationship: updatedRelationship || '',
        parentSpouseName: updatedParentSpouse || '',
        houseName: updatedHouseName || '',
        island: updatedIsland || '',
        address: customData.address || updatedHouseName || '',
        city: customData.city || updatedIsland || '',
        state: customData.state || '',
        pinCode: updatedPinCode || '',
        email: updatedEmail || 'Nil',
        phone: updatedPhone,
        place: updatedPlace,
        date: updatedDate,
        signatureHtml: sigHtml,
        customRemarks: customData.customRemarks || '',
        customFields: customData
      };

      for (const objLetter of existingLetters || []) {
        let tmpls: any[] = [];
        if (objLetter.campaign_letter_id) {
          const [rows]: any = await pool.query(
            'SELECT content_html FROM letter_templates WHERE campaign_letter_id = ? AND version = ? LIMIT 1',
            [objLetter.campaign_letter_id, objLetter.template_version]
          );
          tmpls = rows;
        } else {
          const [rows]: any = await pool.query(
            'SELECT content_html FROM letter_templates WHERE campaign_id = ? AND letter_number = ? AND version = ? LIMIT 1',
            [current.campaign_id, objLetter.letter_number, objLetter.template_version]
          );
          tmpls = rows;
        }
        if (tmpls && tmpls.length > 0) {
          const finalHtml = replacePlaceholders(tmpls[0].content_html, replacementData);
          await pool.query(
            'UPDATE objection_letters SET final_html = ? WHERE submission_id = ? AND letter_number = ?',
            [finalHtml, id, objLetter.letter_number]
          );
        }
      }
    } catch (tmplErr) {
      console.warn('[updateSubmission] Re-render warning:', tmplErr);
    }

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_SUBMISSION',
      targetType: 'Submission',
      targetId: String(id),
      details: `Submission ${id} details updated by ${req.admin?.username}`,
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      message: `Submission ${id} updated successfully`
    });
  } catch (err: any) {
    console.error('[updateSubmission Error]:', err);
    return res.status(500).json({ success: false, message: err.message || 'Failed to update submission' });
  }
}

export async function deleteSubmission(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;

    const [subs]: any = await pool.query('SELECT * FROM submissions WHERE submission_id = ?', [id]);
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    const sub = subs[0];

    try {
      const [sigs]: any = await pool.query('SELECT file_path FROM signatures WHERE submission_id = ?', [id]);
      for (const sig of sigs) {
        if (sig.file_path && fs.existsSync(sig.file_path)) {
          fs.unlinkSync(sig.file_path);
        }
      }
    } catch (fErr) {
      console.warn('[deleteSubmission] File cleanup warning:', fErr);
    }

    await pool.query('DELETE FROM signatures WHERE submission_id = ?', [id]);
    await pool.query('DELETE FROM objection_letters WHERE submission_id = ?', [id]);
    await pool.query('DELETE FROM submission_status_history WHERE submission_id = ?', [id]);
    await pool.query('DELETE FROM admin_notes WHERE submission_id = ?', [id]);
    await pool.query('DELETE FROM submissions WHERE submission_id = ?', [id]);

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'DELETE_SUBMISSION',
      targetType: 'Submission',
      targetId: String(id),
      details: `Submission ${id} (${sub.full_name}, ${sub.phone}) was deleted by admin ${req.admin?.username}`,
      ipAddress: getClientIp(req)
    });

    return res.status(200).json({
      success: true,
      message: `Submission ${id} has been permanently deleted from database.`
    });
  } catch (err: any) {
    console.error('[deleteSubmission Error]:', err);
    return res.status(500).json({ success: false, message: err.message || 'Failed to delete submission' });
  }
}
