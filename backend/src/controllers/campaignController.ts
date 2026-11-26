import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import pool from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth';
import { logAudit } from '../services/auditService';
import { assembleWrappedLetterHtml } from '../services/templateService';

function toBool(v: any): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function slugify(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 100);
}

function parseJsonSafe<T>(val: any, fallback: T): T {
  if (!val) return fallback;
  if (typeof val === 'object') return val as T;
  try {
    return JSON.parse(String(val)) as T;
  } catch {
    return fallback;
  }
}

function formatCampaignRow(row: any) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description || '',
    category: row.category || 'General',
    statutoryNotice: row.statutory_notice || '',
    targetAuthorityName: row.target_authority_name || '',
    targetAuthorityEmail: row.target_authority_email || '',
    emailSubjectTemplate: row.email_subject_template || 'Objection Submission - {{SUBMISSION_ID}} - {{FULL_NAME}}',
    idPrefix: row.id_prefix || 'OBJ',
    status: row.status || 'draft',
    letterSelectionMode: row.letter_selection_mode || 'all_enabled',
    duplicatePolicy: row.duplicate_policy || 'one_per_phone',
    formPreset: row.form_preset || 'general_citizen',
    formSchema: parseJsonSafe(row.form_schema, []),
    allowManualDateEdit: toBool(row.allow_manual_date_edit),
    allowCustomRemarks: toBool(row.allow_custom_remarks),
    closesAt: row.closes_at || null,
    createdBy: row.created_by || 'admin',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// ==========================================
// PUBLIC CAMPAIGN ENDPOINTS
// ==========================================

export async function getPublicCampaigns(_req: Request, res: Response) {
  try {
    const [campaigns]: any = await pool.query(
      `SELECT * FROM campaigns WHERE status = 'open' ORDER BY id ASC`
    );

    const [letters]: any = await pool.query(
      `SELECT cl.id, cl.campaign_id, cl.letter_number, cl.title, cl.badge_label, cl.target_email_override,
              cl.is_enabled, cl.sort_order, lt.version AS active_version, lt.subject, lt.reference
       FROM campaign_letters cl
       LEFT JOIN letter_templates lt ON lt.campaign_letter_id = cl.id AND lt.is_active = TRUE
       WHERE cl.is_enabled = TRUE
       ORDER BY cl.sort_order ASC, cl.letter_number ASC`
    );

    const [counts]: any = await pool.query(
      `SELECT campaign_id, COUNT(*) AS count FROM submissions GROUP BY campaign_id`
    );
    const countMap = new Map<number, number>();
    for (const c of counts || []) {
      if (c.campaign_id != null) {
        countMap.set(Number(c.campaign_id), Number(c.count) || 0);
      }
    }

    const result = (campaigns || [])
      .map((c: any) => {
        const enabledLetters = (letters || [])
          .filter((l: any) => Number(l.campaign_id) === Number(c.id))
          .map((l: any) => ({
            id: l.id,
            letterNumber: l.letter_number,
            title: l.title,
            badgeLabel: l.badge_label || `Letter ${l.letter_number}`,
            targetEmailOverride: l.target_email_override || null,
            activeVersion: l.active_version || '1.0',
            subject: l.subject || '',
            reference: l.reference || '',
            isEnabled: true
          }));

        return {
          ...formatCampaignRow(c),
          submissionCount: countMap.get(Number(c.id)) || 0,
          enabledLetterCount: enabledLetters.length,
          letters: enabledLetters
        };
      })
      // Only expose open campaigns that actually have at least 1 enabled letter
      .filter((c: any) => c.enabledLetterCount > 0);

    return res.status(200).json({ success: true, campaigns: result });
  } catch (err: any) {
    console.error('[getPublicCampaigns Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load active objection topics' });
  }
}

export async function getPublicCampaignBySlug(req: Request, res: Response) {
  try {
    const slug = String(req.params.slug || '').trim();
    const [rows]: any = await pool.query('SELECT * FROM campaigns WHERE slug = ? LIMIT 1', [slug]);

    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection topic not found' });
    }

    const camp = rows[0];

    const [letters]: any = await pool.query(
      `SELECT cl.id, cl.campaign_id, cl.letter_number, cl.title, cl.badge_label, cl.target_email_override,
              cl.is_enabled, cl.sort_order,
              lt.id AS template_id, lt.version AS active_version, lt.subject, lt.reference,
              lt.to_block, lt.copy_to, lt.body_html, lt.content_html, lt.editor_mode, lt.auto_wrapper
       FROM campaign_letters cl
       JOIN letter_templates lt ON lt.campaign_letter_id = cl.id AND lt.is_active = TRUE
       WHERE cl.campaign_id = ? AND cl.is_enabled = TRUE
       ORDER BY cl.sort_order ASC, cl.letter_number ASC`,
      [camp.id]
    );

    const formattedLetters = (letters || []).map((l: any) => ({
      id: l.id,
      letterNumber: l.letter_number,
      title: l.title,
      badgeLabel: l.badge_label || `Letter ${l.letter_number}`,
      targetEmailOverride: l.target_email_override || null,
      isEnabled: toBool(l.is_enabled),
      activeVersion: l.active_version || '1.0',
      subject: l.subject || '',
      reference: l.reference || '',
      copyTo: parseJsonSafe<string[]>(l.copy_to, []),
      contentHtml: l.content_html || ''
    }));

    return res.status(200).json({
      success: true,
      campaign: {
        ...formatCampaignRow(camp),
        letters: formattedLetters
      }
    });
  } catch (err: any) {
    console.error('[getPublicCampaignBySlug Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load objection topic' });
  }
}

// ==========================================
// ADMIN CAMPAIGN & PER-LETTER MANAGEMENT
// ==========================================

export async function getAdminCampaigns(_req: AuthenticatedRequest, res: Response) {
  try {
    const [campaigns]: any = await pool.query('SELECT * FROM campaigns ORDER BY id DESC');
    const [letters]: any = await pool.query(
      `SELECT cl.*, lt.id AS template_id, lt.version AS active_version, lt.subject, lt.reference,
              lt.to_block, lt.copy_to, lt.body_html, lt.content_html, lt.editor_mode, lt.auto_wrapper
       FROM campaign_letters cl
       LEFT JOIN letter_templates lt ON lt.campaign_letter_id = cl.id AND lt.is_active = TRUE
       ORDER BY cl.sort_order ASC, cl.letter_number ASC`
    );

    const [subCounts]: any = await pool.query(
      `SELECT campaign_id, COUNT(*) AS count FROM submissions GROUP BY campaign_id`
    );
    const subCountMap = new Map<number, number>();
    for (const r of subCounts || []) {
      if (r.campaign_id != null) {
        subCountMap.set(Number(r.campaign_id), Number(r.count) || 0);
      }
    }

    const result = (campaigns || []).map((c: any) => {
      const campLetters = (letters || [])
        .filter((l: any) => Number(l.campaign_id) === Number(c.id))
        .map((l: any) => ({
          id: l.id,
          campaignId: l.campaign_id,
          letterNumber: l.letter_number,
          title: l.title,
          badgeLabel: l.badge_label || `Letter ${l.letter_number}`,
          targetEmailOverride: l.target_email_override || '',
          isEnabled: toBool(l.is_enabled),
          sortOrder: l.sort_order,
          templateId: l.template_id,
          activeVersion: l.active_version || '1.0',
          subject: l.subject || '',
          reference: l.reference || '',
          toBlock: l.to_block || '',
          copyTo: parseJsonSafe<string[]>(l.copy_to, []),
          bodyHtml: l.body_html || '',
          contentHtml: l.content_html || '',
          editorMode: l.editor_mode || 'raw_html',
          autoWrapper: toBool(l.auto_wrapper),
          createdAt: l.created_at,
          updatedAt: l.updated_at
        }));

      return {
        ...formatCampaignRow(c),
        submissionCount: subCountMap.get(Number(c.id)) || 0,
        enabledLetterCount: campLetters.filter((l: any) => l.isEnabled).length,
        totalLetterCount: campLetters.length,
        letters: campLetters
      };
    });

    return res.status(200).json({ success: true, campaigns: result });
  } catch (err: any) {
    console.error('[getAdminCampaigns Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve objection topics' });
  }
}

export async function createCampaign(req: AuthenticatedRequest, res: Response) {
  try {
    const {
      title,
      slug: rawSlug,
      shortDescription,
      category,
      statutoryNotice,
      targetAuthorityName,
      targetAuthorityEmail,
      emailSubjectTemplate,
      idPrefix,
      status,
      letterSelectionMode,
      duplicatePolicy,
      formPreset,
      formSchema,
      allowManualDateEdit,
      allowCustomRemarks,
      closesAt,
      letters
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Objection title is required' });
    }

    let finalSlug = slugify(rawSlug || title);
    if (!finalSlug) finalSlug = `objection-${Date.now()}`;

    const [existingSlug]: any = await pool.query('SELECT id FROM campaigns WHERE slug = ?', [finalSlug]);
    if (existingSlug && existingSlug.length > 0) {
      finalSlug = `${finalSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const cleanPrefix = (idPrefix || 'OBJ').toUpperCase().replace(/[^A-Z0-9]/g, '').substring(0, 10) || 'OBJ';
    const validStatuses = ['draft', 'open', 'closed', 'archived'];
    const finalStatus = validStatuses.includes(status) ? status : 'draft';

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [campRes]: any = await connection.query(
        `INSERT INTO campaigns (
          slug, title, short_description, category, statutory_notice,
          target_authority_name, target_authority_email, email_subject_template,
          id_prefix, status, letter_selection_mode, duplicate_policy, form_preset,
          form_schema, allow_manual_date_edit, allow_custom_remarks, closes_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          finalSlug,
          String(title).trim(),
          shortDescription || '',
          category || 'General',
          statutoryNotice || '',
          targetAuthorityName || '',
          targetAuthorityEmail || '',
          emailSubjectTemplate || `Objections: ${String(title).trim()} - {{SUBMISSION_ID}}`,
          cleanPrefix,
          finalStatus,
          letterSelectionMode || 'all_enabled',
          duplicatePolicy || 'one_per_phone',
          formPreset || 'general_citizen',
          JSON.stringify(Array.isArray(formSchema) ? formSchema : []),
          allowManualDateEdit !== false,
          Boolean(allowCustomRemarks),
          closesAt || null,
          req.admin?.username || 'Admin'
        ]
      );

      const campaignId = campRes.insertId;

      if (Array.isArray(letters) && letters.length > 0) {
        for (let i = 0; i < letters.length; i++) {
          const l = letters[i];
          const letterNumber = i + 1;
          const letterTitle = String(l.title || `Objection Letter ${letterNumber}`).trim();
          const isEnabled = l.isEnabled !== false;
          const editorMode = l.editorMode === 'raw_html' ? 'raw_html' : 'rich_text';
          const autoWrapper = l.autoWrapper !== undefined ? Boolean(l.autoWrapper) : editorMode === 'rich_text';
          const copyToArr = Array.isArray(l.copyTo) ? l.copyTo : [];

          const [clRes]: any = await connection.query(
            `INSERT INTO campaign_letters (
              campaign_id, letter_number, title, badge_label, target_email_override, is_enabled, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              campaignId,
              letterNumber,
              letterTitle,
              l.badgeLabel || `Letter ${letterNumber}`,
              l.targetEmailOverride || null,
              isEnabled,
              letterNumber
            ]
          );

          const campaignLetterId = clRes.insertId;
          const toBlockText = l.toBlock || targetAuthorityName || '';
          const bodyHtml = l.bodyHtml || l.contentHtml || '';
          const finalContentHtml = autoWrapper
            ? assembleWrappedLetterHtml({
                title: letterTitle,
                toBlock: toBlockText,
                subject: l.subject || letterTitle,
                reference: l.reference || statutoryNotice || '',
                bodyHtml,
                copyTo: copyToArr,
                allowCustomRemarks: Boolean(allowCustomRemarks)
              })
            : String(l.contentHtml || bodyHtml);

          await connection.query(
            `INSERT INTO letter_templates (
              campaign_id, campaign_letter_id, letter_number, title, version,
              subject, reference, to_block, copy_to, body_html, content_html,
              editor_mode, auto_wrapper, is_active, created_by
            ) VALUES (?, ?, ?, ?, '1.0', ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
            [
              campaignId,
              campaignLetterId,
              letterNumber,
              letterTitle,
              l.subject || letterTitle,
              l.reference || '',
              toBlockText,
              JSON.stringify(copyToArr),
              bodyHtml,
              finalContentHtml,
              editorMode,
              autoWrapper,
              req.admin?.username || 'Admin'
            ]
          );
        }
      }

      await connection.commit();

      await logAudit({
        adminUsername: req.admin?.username,
        action: 'CREATE_CAMPAIGN',
        targetType: 'Campaign',
        targetId: String(campaignId),
        details: `Created objection topic "${title}" (slug: ${finalSlug}, status: ${finalStatus})`,
        ipAddress: req.ip
      });

      return res.status(201).json({
        success: true,
        message: 'Objection topic created successfully',
        campaignId,
        slug: finalSlug
      });
    } catch (e) {
      await connection.rollback();
      throw e;
    } finally {
      connection.release();
    }
  } catch (err: any) {
    console.error('[createCampaign Error]:', err);
    return res.status(500).json({ success: false, message: err.message || 'Failed to create objection topic' });
  }
}

export async function updateCampaign(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    const [existing]: any = await pool.query('SELECT * FROM campaigns WHERE id = ?', [id]);
    if (!existing || existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection topic not found' });
    }
    const curr = existing[0];

    const {
      title,
      shortDescription,
      category,
      statutoryNotice,
      targetAuthorityName,
      targetAuthorityEmail,
      emailSubjectTemplate,
      idPrefix,
      status,
      letterSelectionMode,
      duplicatePolicy,
      formPreset,
      formSchema,
      allowManualDateEdit,
      allowCustomRemarks,
      closesAt
    } = req.body;

    const cleanPrefix = idPrefix
      ? String(idPrefix).toUpperCase().replace(/[^A-Z0-9]/g, '').substring(0, 10) || curr.id_prefix
      : curr.id_prefix;

    await pool.query(
      `UPDATE campaigns SET
        title = ?,
        short_description = ?,
        category = ?,
        statutory_notice = ?,
        target_authority_name = ?,
        target_authority_email = ?,
        email_subject_template = ?,
        id_prefix = ?,
        status = ?,
        letter_selection_mode = ?,
        duplicate_policy = ?,
        form_preset = ?,
        form_schema = ?,
        allow_manual_date_edit = ?,
        allow_custom_remarks = ?,
        closes_at = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`,
      [
        title !== undefined ? String(title).trim() : curr.title,
        shortDescription !== undefined ? shortDescription : curr.short_description,
        category !== undefined ? category : curr.category,
        statutoryNotice !== undefined ? statutoryNotice : curr.statutory_notice,
        targetAuthorityName !== undefined ? targetAuthorityName : curr.target_authority_name,
        targetAuthorityEmail !== undefined ? targetAuthorityEmail : curr.target_authority_email,
        emailSubjectTemplate !== undefined ? emailSubjectTemplate : curr.email_subject_template,
        cleanPrefix,
        status !== undefined ? status : curr.status,
        letterSelectionMode !== undefined ? letterSelectionMode : curr.letter_selection_mode,
        duplicatePolicy !== undefined ? duplicatePolicy : curr.duplicate_policy,
        formPreset !== undefined ? formPreset : curr.form_preset,
        formSchema !== undefined ? JSON.stringify(formSchema) : curr.form_schema,
        allowManualDateEdit !== undefined ? Boolean(allowManualDateEdit) : toBool(curr.allow_manual_date_edit),
        allowCustomRemarks !== undefined ? Boolean(allowCustomRemarks) : toBool(curr.allow_custom_remarks),
        closesAt !== undefined ? closesAt : curr.closes_at,
        id
      ]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_CAMPAIGN',
      targetType: 'Campaign',
      targetId: String(id),
      details: `Updated objection topic ${curr.slug}`,
      ipAddress: req.ip
    });

    return res.status(200).json({ success: true, message: 'Objection topic updated successfully' });
  } catch (err: any) {
    console.error('[updateCampaign Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update objection topic' });
  }
}

export async function updateCampaignStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    const { status } = req.body;
    const validStatuses = ['draft', 'open', 'closed', 'archived'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be draft, open, closed, or archived.' });
    }

    const [rows]: any = await pool.query('SELECT slug, title FROM campaigns WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection topic not found' });
    }

    await pool.query('UPDATE campaigns SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, id]);

    // Sync legacy registration_open setting if updating Campaign #1
    if (rows[0].slug === 'lakshadweep-tcp-2026') {
      await pool.query(
        "UPDATE app_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'registration_open'",
        [status === 'open' ? 'true' : 'false']
      );
    }

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_CAMPAIGN_STATUS',
      targetType: 'Campaign',
      targetId: String(id),
      details: `Set topic "${rows[0].title}" status to ${status.toUpperCase()}`,
      ipAddress: req.ip
    });

    return res.status(200).json({ success: true, message: `Topic status updated to ${status}`, status });
  } catch (err: any) {
    console.error('[updateCampaignStatus Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update topic status' });
  }
}

export async function addCampaignLetter(req: AuthenticatedRequest, res: Response) {
  try {
    const campaignId = parseInt(String(req.params.id), 10);
    const {
      title,
      badgeLabel,
      targetEmailOverride,
      isEnabled,
      subject,
      reference,
      toBlock,
      copyTo,
      bodyHtml,
      contentHtml,
      editorMode,
      autoWrapper
    } = req.body;

    const [campRows]: any = await pool.query('SELECT * FROM campaigns WHERE id = ?', [campaignId]);
    if (!campRows || campRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection topic not found' });
    }
    const camp = campRows[0];

    if (!title || (!bodyHtml && !contentHtml)) {
      return res.status(400).json({ success: false, message: 'Letter title and content are required' });
    }

    const [maxRows]: any = await pool.query(
      'SELECT COALESCE(MAX(letter_number), 0) AS max_num FROM campaign_letters WHERE campaign_id = ?',
      [campaignId]
    );
    const nextNumber = Number(maxRows?.[0]?.max_num || 0) + 1;

    const finalEditorMode = editorMode === 'raw_html' ? 'raw_html' : 'rich_text';
    const finalAutoWrapper = autoWrapper !== undefined ? Boolean(autoWrapper) : finalEditorMode === 'rich_text';
    const copyToArr = Array.isArray(copyTo)
      ? copyTo
      : typeof copyTo === 'string'
      ? copyTo.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
      : [];

    const toBlockText = toBlock !== undefined ? toBlock : (camp.target_authority_name || '');
    const innerBody = bodyHtml || contentHtml || '';
    const finalHtml = finalAutoWrapper
      ? assembleWrappedLetterHtml({
          title: String(title).trim(),
          toBlock: toBlockText,
          subject: subject || String(title).trim(),
          reference: reference || camp.statutory_notice || '',
          bodyHtml: innerBody,
          copyTo: copyToArr,
          allowCustomRemarks: toBool(camp.allow_custom_remarks)
        })
      : String(contentHtml || innerBody);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [clRes]: any = await connection.query(
        `INSERT INTO campaign_letters (
          campaign_id, letter_number, title, badge_label, target_email_override, is_enabled, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          campaignId,
          nextNumber,
          String(title).trim(),
          badgeLabel || `Letter ${nextNumber}`,
          targetEmailOverride || null,
          isEnabled !== false,
          nextNumber
        ]
      );
      const campaignLetterId = clRes.insertId;

      await connection.query(
        `INSERT INTO letter_templates (
          campaign_id, campaign_letter_id, letter_number, title, version,
          subject, reference, to_block, copy_to, body_html, content_html,
          editor_mode, auto_wrapper, is_active, created_by
        ) VALUES (?, ?, ?, ?, '1.0', ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
        [
          campaignId,
          campaignLetterId,
          nextNumber,
          String(title).trim(),
          subject || String(title).trim(),
          reference || '',
          toBlockText,
          JSON.stringify(copyToArr),
          innerBody,
          finalHtml,
          finalEditorMode,
          finalAutoWrapper,
          req.admin?.username || 'Admin'
        ]
      );

      await connection.commit();

      await logAudit({
        adminUsername: req.admin?.username,
        action: 'ADD_CAMPAIGN_LETTER',
        targetType: 'CampaignLetter',
        targetId: String(campaignLetterId),
        details: `Added Letter ${nextNumber} ("${title}") to topic "${camp.title}"`,
        ipAddress: req.ip
      });

      return res.status(201).json({
        success: true,
        message: `Letter ${nextNumber} added successfully`,
        letterId: campaignLetterId,
        letterNumber: nextNumber
      });
    } catch (e) {
      await connection.rollback();
      throw e;
    } finally {
      connection.release();
    }
  } catch (err: any) {
    console.error('[addCampaignLetter Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to add letter to objection topic' });
  }
}

export async function toggleCampaignLetter(req: AuthenticatedRequest, res: Response) {
  try {
    const letterId = parseInt(String(req.params.letterId), 10);
    const [rows]: any = await pool.query('SELECT * FROM campaign_letters WHERE id = ?', [letterId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Letter not found' });
    }

    const current = rows[0];
    const nextEnabled =
      req.body && req.body.isEnabled !== undefined ? Boolean(req.body.isEnabled) : !toBool(current.is_enabled);

    await pool.query(
      'UPDATE campaign_letters SET is_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [nextEnabled, letterId]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'TOGGLE_LETTER',
      targetType: 'CampaignLetter',
      targetId: String(letterId),
      details: `Toggled Letter ${current.letter_number} ("${current.title}") to ${nextEnabled ? 'ON (Enabled)' : 'OFF (Disabled)'}`,
      ipAddress: req.ip
    });

    return res.status(200).json({
      success: true,
      message: `Letter ${current.letter_number} is now ${nextEnabled ? 'ON (Enabled)' : 'OFF (Disabled)'} for future submissions.`,
      isEnabled: nextEnabled
    });
  } catch (err: any) {
    console.error('[toggleCampaignLetter Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to toggle letter status' });
  }
}

export async function updateCampaignLetterMeta(req: AuthenticatedRequest, res: Response) {
  try {
    const letterId = parseInt(String(req.params.letterId), 10);
    const [rows]: any = await pool.query('SELECT * FROM campaign_letters WHERE id = ?', [letterId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Letter not found' });
    }
    const curr = rows[0];
    const { title, badgeLabel, targetEmailOverride, sortOrder, isEnabled } = req.body;

    await pool.query(
      `UPDATE campaign_letters SET
        title = ?,
        badge_label = ?,
        target_email_override = ?,
        sort_order = ?,
        is_enabled = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`,
      [
        title !== undefined ? String(title).trim() : curr.title,
        badgeLabel !== undefined ? badgeLabel : curr.badge_label,
        targetEmailOverride !== undefined ? (targetEmailOverride || null) : curr.target_email_override,
        sortOrder !== undefined ? Number(sortOrder) : curr.sort_order,
        isEnabled !== undefined ? Boolean(isEnabled) : toBool(curr.is_enabled),
        letterId
      ]
    );

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'UPDATE_LETTER_META',
      targetType: 'CampaignLetter',
      targetId: String(letterId),
      details: `Updated metadata for Letter ${curr.letter_number}`,
      ipAddress: req.ip
    });

    return res.status(200).json({ success: true, message: 'Letter settings updated successfully' });
  } catch (err: any) {
    console.error('[updateCampaignLetterMeta Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update letter settings' });
  }
}

export async function deleteCampaign(req: AuthenticatedRequest, res: Response) {
  try {
    const campaignId = parseInt(String(req.params.id), 10);
    const [rows]: any = await pool.query('SELECT * FROM campaigns WHERE id = ?', [campaignId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection topic not found' });
    }
    const camp = rows[0];

    // Gather submission IDs and file paths for disk cleanup
    const [subRows]: any = await pool.query(
      'SELECT submission_id FROM submissions WHERE campaign_id = ?',
      [campaignId]
    );
    const subIds: string[] = (subRows || []).map((r: any) => r.submission_id).filter(Boolean);

    if (subIds.length > 0) {
      const placeholders = subIds.map(() => '?').join(',');
      try {
        const [sigRows]: any = await pool.query(
          `SELECT file_path FROM signatures WHERE submission_id IN (${placeholders})`,
          subIds
        );
        for (const sig of sigRows || []) {
          if (sig.file_path && fs.existsSync(sig.file_path)) {
            fs.unlinkSync(sig.file_path);
          }
        }
      } catch (fileErr) {
        console.warn('[deleteCampaign] Signature cleanup warning:', fileErr);
      }

      try {
        const [pdfRows]: any = await pool.query(
          `SELECT pdf_path FROM objection_letters WHERE submission_id IN (${placeholders})`,
          subIds
        );
        const dirs = new Set<string>();
        for (const p of pdfRows || []) {
          if (p.pdf_path) {
            dirs.add(path.dirname(p.pdf_path));
            if (fs.existsSync(p.pdf_path)) fs.unlinkSync(p.pdf_path);
          }
        }
        for (const dir of dirs) {
          if (fs.existsSync(dir)) {
            fs.rmSync(dir, { recursive: true, force: true });
          }
        }
      } catch (pdfErr) {
        console.warn('[deleteCampaign] PDF cleanup warning:', pdfErr);
      }
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      if (subIds.length > 0) {
        const placeholders = subIds.map(() => '?').join(',');
        await connection.query(`DELETE FROM signatures WHERE submission_id IN (${placeholders})`, subIds);
        await connection.query(`DELETE FROM objection_letters WHERE submission_id IN (${placeholders})`, subIds);
        await connection.query(`DELETE FROM submission_status_history WHERE submission_id IN (${placeholders})`, subIds);
        await connection.query(`DELETE FROM admin_notes WHERE submission_id IN (${placeholders})`, subIds);
        await connection.query('DELETE FROM submissions WHERE campaign_id = ?', [campaignId]);
      }

      await connection.query('DELETE FROM objection_letters WHERE campaign_id = ?', [campaignId]);
      await connection.query('DELETE FROM letter_templates WHERE campaign_id = ?', [campaignId]);
      await connection.query('DELETE FROM campaign_letters WHERE campaign_id = ?', [campaignId]);
      await connection.query('DELETE FROM campaigns WHERE id = ?', [campaignId]);

      if (camp.slug === 'lakshadweep-tcp-2026') {
        await connection.query(
          "UPDATE app_settings SET setting_value = 'false', updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'registration_open'"
        );
      }

      await connection.commit();
    } catch (txErr) {
      await connection.rollback();
      throw txErr;
    } finally {
      connection.release();
    }

    await logAudit({
      adminUsername: req.admin?.username,
      action: 'DELETE_CAMPAIGN',
      targetType: 'Campaign',
      targetId: String(campaignId),
      details: `Permanently deleted topic "${camp.title}" (status: ${camp.status}) and ${subIds.length} submission(s)`,
      ipAddress: req.ip
    });

    return res.status(200).json({
      success: true,
      message: `Objection topic "${camp.title}" and all associated letters/submissions have been permanently deleted.`,
      deletedSubmissions: subIds.length
    });
  } catch (err: any) {
    console.error('[deleteCampaign Error]:', err);
    return res.status(500).json({ success: false, message: err.message || 'Failed to delete objection topic' });
  }
}

export async function deleteCampaignLetter(req: AuthenticatedRequest, res: Response) {
  try {
    const letterId = parseInt(String(req.params.letterId), 10);
    const force = req.query.force === 'true' || req.body?.force === true;

    const [rows]: any = await pool.query('SELECT * FROM campaign_letters WHERE id = ?', [letterId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Letter not found' });
    }
    const letter = rows[0];

    const [usedRows]: any = await pool.query(
      'SELECT COUNT(*) AS count FROM objection_letters WHERE campaign_letter_id = ?',
      [letterId]
    );
    const usedCount = Number(usedRows?.[0]?.count || 0);

    if (usedCount > 0 && !force) {
      return res.status(409).json({
        success: false,
        code: 'LETTER_HAS_SUBMISSIONS',
        canForceDelete: true,
        usedCount,
        message: `This letter was already generated in ${usedCount} submitted record(s). Confirm force deletion to permanently remove both the letter and its submitted copies.`
      });
    }

    if (usedCount > 0) {
      try {
        const [pdfRows]: any = await pool.query(
          'SELECT pdf_path FROM objection_letters WHERE campaign_letter_id = ?',
          [letterId]
        );
        for (const p of pdfRows || []) {
          if (p.pdf_path && fs.existsSync(p.pdf_path)) {
            fs.unlinkSync(p.pdf_path);
          }
        }
      } catch (pdfErr) {
        console.warn('[deleteCampaignLetter] PDF cleanup warning:', pdfErr);
      }
      await pool.query('DELETE FROM objection_letters WHERE campaign_letter_id = ?', [letterId]);
    }

    await pool.query('DELETE FROM letter_templates WHERE campaign_letter_id = ?', [letterId]);
    await pool.query('DELETE FROM campaign_letters WHERE id = ?', [letterId]);

    await logAudit({
      adminUsername: req.admin?.username,
      action: usedCount > 0 ? 'FORCE_DELETE_CAMPAIGN_LETTER' : 'DELETE_CAMPAIGN_LETTER',
      targetType: 'CampaignLetter',
      targetId: String(letterId),
      details: `Deleted Letter ${letter.letter_number} ("${letter.title}")${usedCount > 0 ? ` along with ${usedCount} submitted letter record(s)` : ''}`,
      ipAddress: req.ip
    });

    return res.status(200).json({
      success: true,
      message:
        usedCount > 0
          ? `Letter ${letter.letter_number} and ${usedCount} submitted record(s) permanently deleted.`
          : 'Letter deleted successfully.'
    });
  } catch (err: any) {
    console.error('[deleteCampaignLetter Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete letter' });
  }
}
