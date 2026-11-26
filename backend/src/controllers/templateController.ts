import { Request, Response } from 'express';
import pool from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth';
import { logAudit } from '../services/auditService';
import { assembleWrappedLetterHtml, replacePlaceholders } from '../services/templateService';

export async function getTemplates(req: Request, res: Response) {
  try {
    const campaignId = req.query.campaignId ? parseInt(String(req.query.campaignId), 10) : null;
    const campaignLetterId = req.query.campaignLetterId ? parseInt(String(req.query.campaignLetterId), 10) : null;

    const conditions: string[] = [];
    const params: any[] = [];

    if (campaignId) {
      conditions.push('campaign_id = ?');
      params.push(campaignId);
    }
    if (campaignLetterId) {
      conditions.push('campaign_letter_id = ?');
      params.push(campaignLetterId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [templates]: any = await pool.query(
      `SELECT id, campaign_id, campaign_letter_id, letter_number, title, version, subject, reference,
              editor_mode, auto_wrapper, is_active, created_by, created_at, updated_at
       FROM letter_templates
       ${whereClause}
       ORDER BY letter_number ASC, id DESC`,
      params
    );
    return res.status(200).json({ success: true, templates });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve templates' });
  }
}

export async function getTemplateById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const [templates]: any = await pool.query('SELECT * FROM letter_templates WHERE id = ?', [id]);
    if (templates.length === 0) {
      return res.status(404).json({ success: false, message: 'Template not found' });
    }
    return res.status(200).json({ success: true, template: templates[0] });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Server error retrieving template' });
  }
}

export async function previewTemplate(req: Request, res: Response) {
  try {
    const {
      contentHtml,
      bodyHtml,
      title,
      toBlock,
      subject,
      reference,
      copyTo,
      autoWrapper,
      allowCustomRemarks,
      sampleData
    } = req.body;

    if (!contentHtml && !bodyHtml) {
      return res.status(400).json({ success: false, message: 'Template content is required' });
    }

    const copyToArr = Array.isArray(copyTo)
      ? copyTo
      : typeof copyTo === 'string'
      ? copyTo.split(/\r?\n/).map((s: string) => s.trim()).filter(Boolean)
      : [];

    const rawHtml = autoWrapper
      ? assembleWrappedLetterHtml({
          title: title || 'Draft Objection Letter',
          toBlock: toBlock || '',
          subject: subject || title || 'Objections and Suggestions',
          reference: reference || '',
          bodyHtml: bodyHtml || contentHtml || '',
          copyTo: copyToArr,
          allowCustomRemarks: Boolean(allowCustomRemarks)
        })
      : String(contentHtml || bodyHtml);

    const defaultSample = {
      fullName: 'Mohammed Kasim',
      relationship: 'S/o',
      parentSpouseName: 'Cheriyakoya P',
      houseName: 'Beach Road House',
      island: 'Kavaratti',
      address: 'Beach Road House',
      city: 'Kavaratti',
      state: 'Lakshadweep',
      pinCode: '682555',
      email: 'applicant@example.com',
      phone: '9876543210',
      place: 'Kavaratti',
      date: '14.10.2026',
      customRemarks: allowCustomRemarks ? 'Sample personal remarks provided by the applicant.' : '',
      signatureHtml: '<div style="font-family: cursive; font-size: 20px; color: #0f172a; border-bottom: 1px solid #94a3b8; display: inline-block; padding: 0 10px;">M. Kasim</div>'
    };

    const previewHtml = replacePlaceholders(rawHtml, sampleData || defaultSample);
    return res.status(200).json({ success: true, previewHtml });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to preview template' });
  }
}

export async function createTemplateVersion(req: AuthenticatedRequest, res: Response) {
  try {
    const {
      campaignId,
      campaignLetterId,
      letterNumber,
      title,
      version,
      subject,
      reference,
      toBlock,
      copyTo,
      bodyHtml,
      contentHtml,
      editorMode,
      autoWrapper,
      activateImmediately
    } = req.body;

    if (!version || !title || (!contentHtml && !bodyHtml)) {
      return res.status(400).json({ success: false, message: 'Required template fields are missing' });
    }

    let resolvedCampaignId = campaignId ? Number(campaignId) : null;
    let resolvedCampaignLetterId = campaignLetterId ? Number(campaignLetterId) : null;
    let resolvedLetterNumber = letterNumber ? Number(letterNumber) : 1;
    let allowCustomRemarks = false;

    if (resolvedCampaignLetterId) {
      const [clRows]: any = await pool.query(
        `SELECT cl.campaign_id, cl.letter_number, c.allow_custom_remarks
         FROM campaign_letters cl
         JOIN campaigns c ON c.id = cl.campaign_id
         WHERE cl.id = ?`,
        [resolvedCampaignLetterId]
      );
      if (clRows && clRows.length > 0) {
        resolvedCampaignId = clRows[0].campaign_id;
        resolvedLetterNumber = clRows[0].letter_number;
        allowCustomRemarks = Boolean(clRows[0].allow_custom_remarks);
      }
    } else if (resolvedCampaignId && resolvedLetterNumber) {
      const [clRows]: any = await pool.query(
        'SELECT id FROM campaign_letters WHERE campaign_id = ? AND letter_number = ? LIMIT 1',
        [resolvedCampaignId, resolvedLetterNumber]
      );
      if (clRows && clRows.length > 0) {
        resolvedCampaignLetterId = clRows[0].id;
      }
    }

    const finalEditorMode = editorMode === 'rich_text' ? 'rich_text' : 'raw_html';
    const finalAutoWrapper = autoWrapper !== undefined ? Boolean(autoWrapper) : false;
    const copyToArr = Array.isArray(copyTo)
      ? copyTo
      : typeof copyTo === 'string'
      ? copyTo.split(/\r?\n/).map((s: string) => s.trim()).filter(Boolean)
      : [];

    const innerBody = bodyHtml || contentHtml || '';
    const finalContentHtml = finalAutoWrapper
      ? assembleWrappedLetterHtml({
          title: String(title).trim(),
          toBlock: toBlock || '',
          subject: subject || String(title).trim(),
          reference: reference || '',
          bodyHtml: innerBody,
          copyTo: copyToArr,
          allowCustomRemarks
        })
      : String(contentHtml || innerBody);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      if (activateImmediately) {
        if (resolvedCampaignLetterId) {
          await connection.query(
            'UPDATE letter_templates SET is_active = FALSE WHERE campaign_letter_id = ?',
            [resolvedCampaignLetterId]
          );
        } else {
          await connection.query(
            'UPDATE letter_templates SET is_active = FALSE WHERE letter_number = ? AND campaign_id IS NULL',
            [resolvedLetterNumber]
          );
        }
      }

      const [result]: any = await connection.query(
        `INSERT INTO letter_templates (
          campaign_id, campaign_letter_id, letter_number, title, version, subject, reference,
          to_block, copy_to, body_html, content_html, editor_mode, auto_wrapper, is_active, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          resolvedCampaignId,
          resolvedCampaignLetterId,
          resolvedLetterNumber,
          title,
          version,
          subject || '',
          reference || '',
          toBlock || '',
          typeof copyTo === 'string' && copyTo.trim().startsWith('[') ? copyTo : JSON.stringify(copyToArr),
          innerBody,
          finalContentHtml,
          finalEditorMode,
          finalAutoWrapper,
          activateImmediately ? true : false,
          req.admin?.username || 'Admin'
        ]
      );

      if (activateImmediately && resolvedCampaignLetterId) {
        await connection.query(
          'UPDATE campaign_letters SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [title, resolvedCampaignLetterId]
        );
      }

      await connection.commit();

      await logAudit({
        adminUsername: req.admin?.username,
        action: 'CREATE_TEMPLATE_VERSION',
        targetType: 'Template',
        targetId: String(result.insertId),
        details: `Created template version ${version} for Letter ${resolvedLetterNumber} (Active: ${Boolean(activateImmediately)})`,
        ipAddress: req.ip
      });

      return res.status(201).json({
        success: true,
        message: `Template version ${version} created successfully. Note: Existing submitted letters remain immutable.`,
        templateId: result.insertId
      });
    } catch (e: any) {
      await connection.rollback();
      throw e;
    } finally {
      connection.release();
    }
  } catch (err: any) {
    console.error('[createTemplateVersion Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to create template version' });
  }
}

export async function activateTemplateVersion(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;

    const [templates]: any = await pool.query(
      'SELECT letter_number, version, campaign_letter_id, title FROM letter_templates WHERE id = ?',
      [id]
    );
    if (templates.length === 0) {
      return res.status(404).json({ success: false, message: 'Template not found' });
    }

    const { letter_number, version, campaign_letter_id, title } = templates[0];

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      if (campaign_letter_id) {
        await connection.query(
          'UPDATE letter_templates SET is_active = FALSE WHERE campaign_letter_id = ?',
          [campaign_letter_id]
        );
        await connection.query(
          'UPDATE campaign_letters SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [title, campaign_letter_id]
        );
      } else {
        await connection.query(
          'UPDATE letter_templates SET is_active = FALSE WHERE letter_number = ? AND campaign_id IS NULL',
          [letter_number]
        );
      }

      await connection.query('UPDATE letter_templates SET is_active = TRUE WHERE id = ?', [id]);

      await connection.commit();

      await logAudit({
        adminUsername: req.admin?.username,
        action: 'ACTIVATE_TEMPLATE_VERSION',
        targetType: 'Template',
        targetId: String(id),
        details: `Activated version ${version} for Letter ${letter_number}. Will apply to future submissions only.`,
        ipAddress: req.ip
      });

      return res.status(200).json({
        success: true,
        message: `Template version ${version} is now ACTIVE for future submissions. Existing submissions remain frozen and unchanged.`
      });
    } catch (e) {
      await connection.rollback();
      throw e;
    } finally {
      connection.release();
    }
  } catch (err: any) {
    console.error('[activateTemplateVersion Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to activate template version' });
  }
}
