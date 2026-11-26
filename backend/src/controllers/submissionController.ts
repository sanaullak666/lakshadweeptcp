import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import pool from '../config/database';
import { generateSubmissionId, generateAccessToken } from '../utils/idGenerator';
import jwt from 'jsonwebtoken';
import { replacePlaceholders } from '../services/templateService';
import { generatePdf, htmlToPdfBuffer } from '../services/pdfService';
import { createZipArchive } from '../services/zipService';
import { sendConfirmationEmail } from '../services/emailService';
import { ISLANDS } from '../middleware/validator';

function toBool(v: any): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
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

async function resolveCampaign(campaignSlug?: string, campaignId?: string | number) {
  if (campaignId) {
    const [rows]: any = await pool.query('SELECT * FROM campaigns WHERE id = ? LIMIT 1', [Number(campaignId)]);
    if (rows && rows.length > 0) return rows[0];
  }
  if (campaignSlug) {
    const [rows]: any = await pool.query('SELECT * FROM campaigns WHERE slug = ? LIMIT 1', [String(campaignSlug).trim()]);
    if (rows && rows.length > 0) return rows[0];
  }
  // Fallback to default Campaign #1 for backwards compatibility
  const [fallbackRows]: any = await pool.query(
    `SELECT * FROM campaigns WHERE slug = 'lakshadweep-tcp-2026' ORDER BY id ASC LIMIT 1`
  );
  return fallbackRows && fallbackRows.length > 0 ? fallbackRows[0] : null;
}

export async function createSubmission(req: Request, res: Response) {
  let normalizedPhone = '';
  let normalizedEmail = '';

  const cleanupUploadedFile = () => {
    if (req.file && fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
    }
  };

  try {
    // Check global maintenance mode
    const [maintRows]: any = await pool.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'maintenance_mode'"
    );
    if (maintRows && maintRows.length > 0 && maintRows[0].setting_value === 'true') {
      cleanupUploadedFile();
      return res.status(503).json({
        success: false,
        code: 'MAINTENANCE_MODE',
        message: 'The platform is currently undergoing maintenance. Please try again later.'
      });
    }

    const {
      campaignSlug,
      campaignId: rawCampaignId,
      fullName,
      relationship,
      parentSpouseName,
      houseName,
      island,
      address,
      city,
      state,
      pinCode,
      email,
      phone,
      place,
      date,
      signatureType,
      signatureData,
      customRemarks,
      customFields: rawCustomFields,
      selectedLetterNumbers: rawSelectedLetters,
      idempotencyKey
    } = req.body;

    // 1. Resolve target campaign
    const campaign = await resolveCampaign(campaignSlug, rawCampaignId);
    if (!campaign) {
      cleanupUploadedFile();
      return res.status(404).json({
        success: false,
        message: 'Selected objection topic was not found.'
      });
    }

    if (campaign.status !== 'open') {
      cleanupUploadedFile();
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_CLOSED',
        message: `Submissions for "${campaign.title}" are currently closed.`
      });
    }

    if (campaign.closes_at && new Date(campaign.closes_at).getTime() < Date.now()) {
      cleanupUploadedFile();
      return res.status(403).json({
        success: false,
        code: 'DEADLINE_PASSED',
        message: `The submission deadline for "${campaign.title}" has passed.`
      });
    }

    // 2. Preset-aware field validation
    const formPreset = campaign.form_preset || 'lakshadweep_resident';
    if (formPreset === 'lakshadweep_resident') {
      if (!relationship || !['S/o', 'D/o', 'W/o'].includes(relationship)) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'Please select a valid relationship (S/o, D/o, or W/o).' });
      }
      if (!parentSpouseName || String(parentSpouseName).trim().length < 2) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'Parent or Spouse name is required.' });
      }
      if (!houseName || !String(houseName).trim()) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'House name is required.' });
      }
      if (!island || !ISLANDS.includes(island as any)) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'Please select a valid island from the Union Territory of Lakshadweep.' });
      }
      if (!pinCode || !/^\d{6}$/.test(String(pinCode).trim())) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'PIN Code must be a 6-digit number.' });
      }
    } else {
      const resolvedAddress = (address || houseName || '').trim();
      if (!resolvedAddress) {
        cleanupUploadedFile();
        return res.status(400).json({ success: false, message: 'Address / House details are required.' });
      }
    }

    // Parse dynamic custom fields & check campaign form_schema requirements
    const customFields = parseJsonSafe<Record<string, string>>(rawCustomFields, {});
    const formSchema = parseJsonSafe<Array<{ key: string; label: string; required?: boolean }>>(campaign.form_schema, []);
    for (const fieldDef of formSchema) {
      if (fieldDef.required && !String(customFields[fieldDef.key] || '').trim()) {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: `${fieldDef.label} is required.`
        });
      }
    }

    // 3. Mobile Number validation & campaign-scoped duplicate check
    normalizedPhone = (phone || '').replace(/\D/g, '').trim();
    if (!normalizedPhone || !/^[6-9]\d{9}$/.test(normalizedPhone)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: 'A valid 10-digit Indian mobile number is required.'
      });
    }

    const dupPolicy = campaign.duplicate_policy || 'one_per_phone';
    normalizedEmail = (email || '').trim().toLowerCase();

    if (dupPolicy === 'one_per_phone' || dupPolicy === 'one_per_phone_or_email') {
      const [existingByPhone]: any = await pool.query(
        `SELECT submission_id, full_name, submission_date
         FROM submissions
         WHERE campaign_id = ? AND (REPLACE(REPLACE(phone, ' ', ''), '-', '') = ? OR phone = ?)
         ORDER BY id ASC LIMIT 1`,
        [campaign.id, normalizedPhone, normalizedPhone]
      );
      if (existingByPhone && existingByPhone.length > 0) {
        cleanupUploadedFile();
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_PHONE',
          field: 'phone',
          message: `An objection for this topic has already been submitted using mobile number (${normalizedPhone}).`,
          submissionId: existingByPhone[0].submission_id,
          submissionDate: existingByPhone[0].submission_date
        });
      }
    }

    if ((dupPolicy === 'one_per_email' || dupPolicy === 'one_per_phone_or_email') && normalizedEmail) {
      const [existingByEmail]: any = await pool.query(
        `SELECT submission_id, full_name, submission_date
         FROM submissions
         WHERE campaign_id = ? AND LOWER(TRIM(email)) = ?
         ORDER BY id ASC LIMIT 1`,
        [campaign.id, normalizedEmail]
      );
      if (existingByEmail && existingByEmail.length > 0) {
        cleanupUploadedFile();
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_EMAIL',
          field: 'email',
          message: `An objection for this topic has already been submitted using email address (${normalizedEmail}).`,
          submissionId: existingByEmail[0].submission_id,
          submissionDate: existingByEmail[0].submission_date
        });
      }
    }

    // Check idempotency if key provided
    if (idempotencyKey) {
      const [existing]: any = await pool.query(
        'SELECT submission_id, access_token FROM submissions WHERE idempotency_key = ?',
        [idempotencyKey]
      );
      if (existing.length > 0) {
        cleanupUploadedFile();
        return res.status(200).json({
          success: true,
          message: 'Submission already processed (idempotent request)',
          submissionId: existing[0].submission_id,
          accessToken: existing[0].access_token
        });
      }
    }

    // 4. Fetch all ENABLED letters + their ACTIVE templates for this campaign
    const [enabledLetters]: any = await pool.query(
      `SELECT cl.id AS campaign_letter_id, cl.letter_number, cl.title AS slot_title, cl.badge_label, cl.target_email_override,
              lt.version, lt.title AS template_title, lt.content_html
       FROM campaign_letters cl
       JOIN letter_templates lt ON lt.campaign_letter_id = cl.id AND lt.is_active = TRUE
       WHERE cl.campaign_id = ? AND cl.is_enabled = TRUE
       ORDER BY cl.sort_order ASC, cl.letter_number ASC`,
      [campaign.id]
    );

    if (!enabledLetters || enabledLetters.length === 0) {
      cleanupUploadedFile();
      return res.status(403).json({
        success: false,
        code: 'NO_ACTIVE_LETTERS',
        message: 'No objection letters are currently enabled for this topic. Please check back later.'
      });
    }

    // Filter if campaign allows user selection
    let targetLetters = enabledLetters;
    if (campaign.letter_selection_mode === 'user_selectable' && rawSelectedLetters) {
      const parsedSelection = parseJsonSafe<any[]>(rawSelectedLetters, []).map(n => Number(n));
      if (parsedSelection.length > 0) {
        targetLetters = enabledLetters.filter((l: any) => parsedSelection.includes(Number(l.letter_number)));
      }
      if (targetLetters.length === 0) {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: 'Please select at least one objection letter to submit.'
        });
      }
    }

    // 5. Process signature
    let signatureFilePath = '';
    let signatureMime = 'image/png';
    let signatureHtml = '';

    const isServerlessReq = process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
    const uploadsBase = isServerlessReq
      ? path.join(os.tmpdir(), 'uploads', 'signatures')
      : path.resolve(__dirname, '../../uploads/signatures');
    if (!fs.existsSync(uploadsBase)) {
      fs.mkdirSync(uploadsBase, { recursive: true });
    }

    if (signatureType === 'drawn' && signatureData) {
      const matches = signatureData.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        return res.status(400).json({ success: false, message: 'Invalid signature canvas image data' });
      }
      signatureMime = matches[1];
      const buffer = Buffer.from(matches[2], 'base64');
      const filename = `sig-drawn-${Date.now()}-${Math.round(Math.random() * 1e6)}.png`;
      signatureFilePath = path.join(uploadsBase, filename);
      fs.writeFileSync(signatureFilePath, buffer);
      signatureHtml = `<img src="${signatureData}" alt="" style="max-height: 55px; max-width: 180px; object-fit: contain; vertical-align: middle;" />`;
    } else if (req.file) {
      if (req.file.size > 150 * 1024) {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: 'Signature file size exceeds the 150 KB limit. Please upload a smaller image.'
        });
      }
      signatureFilePath = req.file.path;
      signatureMime = req.file.mimetype;
      const fileBuffer = fs.readFileSync(signatureFilePath);
      const base64Data = `data:${signatureMime};base64,${fileBuffer.toString('base64')}`;
      signatureHtml = `<img src="${base64Data}" alt="" style="max-height: 55px; max-width: 180px; object-fit: contain; vertical-align: middle;" />`;
    } else {
      return res.status(400).json({ success: false, message: 'Applicant signature is required' });
    }

    // 6. Generate Submission ID using campaign's id_prefix & Access Token
    const submissionId = await generateSubmissionId(undefined, campaign.id_prefix || 'OBJ');
    const accessToken = generateAccessToken();

    // 7. Prepare replacement data
    const resolvedHouseOrAddress = (houseName || address || '').trim();
    const resolvedIslandOrCity = (island || city || '').trim();
    const replacementData = {
      fullName,
      relationship: relationship || '',
      parentSpouseName: parentSpouseName || '',
      houseName: resolvedHouseOrAddress,
      island: resolvedIslandOrCity,
      address: (address || houseName || '').trim(),
      city: (city || island || '').trim(),
      state: (state || '').trim(),
      pinCode: (pinCode || '').trim(),
      email: normalizedEmail || 'Nil',
      phone: normalizedPhone,
      place,
      date,
      signatureHtml,
      customRemarks: toBool(campaign.allow_custom_remarks) ? (customRemarks || '') : '',
      customFields
    };

    const customDataPayload = JSON.stringify({
      address: address || '',
      city: city || '',
      state: state || '',
      customRemarks: customRemarks || '',
      ...customFields
    });

    const isServerless = process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
    const baseStorage = isServerless ? path.join(os.tmpdir(), 'pdfs') : path.resolve(__dirname, '../../storage/pdfs');
    const pdfDir = path.join(baseStorage, submissionId);
    if (!fs.existsSync(pdfDir)) {
      fs.mkdirSync(pdfDir, { recursive: true });
    }

    const sanitizedName = fullName.replace(/[^a-zA-Z0-9_-]/g, '_');

    // Render all 1..N enabled letters
    const preparedLetters = targetLetters.map((tmpl: any) => {
      const letterTitle = tmpl.template_title || tmpl.slot_title;
      const finalHtml = replacePlaceholders(tmpl.content_html, replacementData);
      const pdfName = `Objection_Letter_${tmpl.letter_number}_${submissionId}_${sanitizedName}.pdf`;
      const pdfPath = path.join(pdfDir, pdfName);
      return {
        campaignLetterId: tmpl.campaign_letter_id,
        letterNumber: Number(tmpl.letter_number),
        version: tmpl.version || '1.0',
        title: letterTitle,
        badgeLabel: tmpl.badge_label || `Letter ${tmpl.letter_number}`,
        finalHtml,
        pdfName,
        pdfPath
      };
    });

    const zipName = `${submissionId}_Objection_Letters.zip`;
    const zipPath = path.join(pdfDir, zipName);

    // 8. Atomic Database Transaction
    const clientIp = req.ip || req.socket.remoteAddress || null;
    const userAgent = req.headers['user-agent'] || null;

    const connection = await pool.getConnection();
    let transactionCommitted = false;
    try {
      await connection.beginTransaction();

      await connection.query(
        `INSERT INTO submissions (
          campaign_id, submission_id, access_token, full_name, relationship, parent_spouse_name,
          house_name, island, pin_code, email, phone, place, submission_date,
          custom_data, status, idempotency_key, ip_address, user_agent
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?)`,
        [
          campaign.id,
          submissionId,
          accessToken,
          fullName,
          relationship || null,
          parentSpouseName || null,
          resolvedHouseOrAddress || null,
          resolvedIslandOrCity || null,
          pinCode || null,
          normalizedEmail || null,
          normalizedPhone,
          place,
          date,
          customDataPayload,
          idempotencyKey || null,
          clientIp,
          userAgent
        ]
      );

      await connection.query(
        `INSERT INTO signatures (submission_id, signature_type, file_path, mime_type)
         VALUES (?, ?, ?, ?)`,
        [submissionId, signatureType, signatureFilePath, signatureMime]
      );

      for (const l of preparedLetters) {
        await connection.query(
          `INSERT INTO objection_letters (
            submission_id, campaign_id, campaign_letter_id, letter_number, template_version, letter_title, final_html, pdf_path
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [submissionId, campaign.id, l.campaignLetterId, l.letterNumber, l.version, l.title, l.finalHtml, l.pdfPath]
        );
      }

      await connection.query(
        `INSERT INTO submission_status_history (submission_id, old_status, new_status, changed_by, remarks)
         VALUES (?, 'None', 'Submitted', 'Applicant', ?)`,
        [submissionId, `Submitted for ${campaign.title} (${preparedLetters.length} letter(s))`]
      );

      await connection.commit();
      transactionCommitted = true;
    } catch (txErr) {
      if (!transactionCommitted) {
        try {
          await connection.rollback();
        } catch {}
      }
      throw txErr;
    } finally {
      connection.release();
    }

    // 9. Generate PDFs and ZIP archive
    try {
      for (const l of preparedLetters) {
        await generatePdf({
          contentHtml: l.finalHtml,
          outputPath: l.pdfPath,
          title: l.title,
          submissionId
        });
      }
      await createZipArchive(
        preparedLetters.map((l: any) => ({ filePath: l.pdfPath, entryName: l.pdfName })),
        zipPath
      );
    } catch (pdfErr) {
      console.warn('[createSubmission PDF Pre-render Warning]:', pdfErr);
    }

    // 10. Trigger async confirmation email if email provided
    if (normalizedEmail) {
      sendConfirmationEmail({
        toEmail: normalizedEmail,
        applicantName: fullName,
        submissionId,
        submissionDate: date,
        campaignTitle: campaign.title,
        letterTitles: preparedLetters.map((l: any) => l.title),
        targetAuthorityEmail: campaign.target_authority_email || '',
        pdfPaths: preparedLetters.map((l: any) => l.pdfPath)
      }).catch(err => console.error('[Submission] Email error:', err));
    }

    const emailSubjectRendered = (campaign.email_subject_template || `Objections: ${campaign.title} - {{SUBMISSION_ID}}`)
      .replace(/\{\{SUBMISSION_ID\}\}/g, submissionId)
      .replace(/\{\{FULL_NAME\}\}/g, fullName);

    return res.status(201).json({
      success: true,
      message: `Your objection has been submitted successfully. ${preparedLetters.length} ${preparedLetters.length === 1 ? 'letter has' : 'letters have'} been generated.`,
      submissionId,
      accessToken,
      submissionDate: date,
      campaign: {
        id: campaign.id,
        slug: campaign.slug,
        title: campaign.title,
        targetAuthorityName: campaign.target_authority_name || '',
        targetAuthorityEmail: campaign.target_authority_email || '',
        emailSubject: emailSubjectRendered
      },
      applicant: {
        fullName,
        relationship: relationship || '',
        parentSpouseName: parentSpouseName || '',
        houseName: resolvedHouseOrAddress,
        island: resolvedIslandOrCity,
        address: address || resolvedHouseOrAddress,
        city: city || resolvedIslandOrCity,
        state: state || '',
        pinCode: pinCode || '',
        email: email || '',
        phone: normalizedPhone,
        place
      },
      letters: preparedLetters.map((l: any) => ({
        letterNumber: l.letterNumber,
        title: l.title,
        badgeLabel: l.badgeLabel,
        finalHtml: l.finalHtml,
        downloadUrl: `/api/submissions/${submissionId}/letters/${l.letterNumber}/download?token=${accessToken}`,
        viewUrl: `/api/submissions/${submissionId}/letters/${l.letterNumber}/view?token=${accessToken}`
      })),
      zipDownloadUrl: `/api/submissions/${submissionId}/download-both?token=${accessToken}`
    });
  } catch (error: any) {
    console.error('[createSubmission Error]:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to process objection submission. Please try again.',
      error: error.message
    });
  }
}

export async function getSubmissionById(req: Request, res: Response) {
  try {
    const rawId = String(req.params.id || '').trim();
    const token = req.query.token as string;

    let cleanDigits = rawId.replace(/\D/g, '');
    if (cleanDigits.length === 12 && cleanDigits.startsWith('91')) {
      cleanDigits = cleanDigits.substring(2);
    } else if (cleanDigits.length === 11 && cleanDigits.startsWith('0')) {
      cleanDigits = cleanDigits.substring(1);
    }

    let subs: any[] = [];

    if (/^[6-9]\d{9}$/.test(cleanDigits)) {
      const [byPhone]: any = await pool.query(
        `SELECT s.*, c.slug AS campaign_slug, c.title AS campaign_title,
                c.target_authority_name, c.target_authority_email, c.email_subject_template
         FROM submissions s
         LEFT JOIN campaigns c ON c.id = s.campaign_id
         WHERE REPLACE(REPLACE(s.phone, ' ', ''), '-', '') = ? OR s.phone = ?
         ORDER BY s.id DESC`,
        [cleanDigits, cleanDigits]
      );
      subs = byPhone;
    }

    if (subs.length === 0) {
      const [byId]: any = await pool.query(
        `SELECT s.*, c.slug AS campaign_slug, c.title AS campaign_title,
                c.target_authority_name, c.target_authority_email, c.email_subject_template
         FROM submissions s
         LEFT JOIN campaigns c ON c.id = s.campaign_id
         WHERE UPPER(s.submission_id) = ?
         ORDER BY s.id DESC`,
        [rawId.toUpperCase()]
      );
      if (token && byId.length > 1) {
        const tokenMatch = byId.filter((s: any) => s.access_token === token);
        subs = tokenMatch.length > 0 ? tokenMatch : byId;
      } else {
        subs = byId;
      }
    }

    if (subs.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Submission not found. Please verify the Submission ID or Mobile Number.'
      });
    }

    const sub = subs[0];
    const isAuthorized = token && token === sub.access_token;

    const [letters]: any = await pool.query(
      'SELECT letter_number, template_version, letter_title, final_html, created_at FROM objection_letters WHERE submission_id = ? ORDER BY letter_number ASC',
      [sub.submission_id]
    );

    const campaignInfo = {
      id: sub.campaign_id,
      slug: sub.campaign_slug || 'lakshadweep-tcp-2026',
      title: sub.campaign_title || 'Public Objection Submission',
      targetAuthorityName: sub.target_authority_name || '',
      targetAuthorityEmail: sub.target_authority_email || 'lak-ud@utl.gov.in',
      emailSubject: (sub.email_subject_template || `Objection Submission - ${sub.submission_id}`)
        .replace(/\{\{SUBMISSION_ID\}\}/g, sub.submission_id)
        .replace(/\{\{FULL_NAME\}\}/g, sub.full_name || '')
    };

    const otherSubmissions = subs.length > 1
      ? subs.map((s: any) => ({
          submissionId: s.submission_id,
          campaignTitle: s.campaign_title || 'Objection Submission',
          submissionDate: s.submission_date,
          status: s.status
        }))
      : [];

    if (!isAuthorized) {
      return res.status(200).json({
        success: true,
        submissionId: sub.submission_id,
        submissionDate: sub.submission_date,
        island: sub.island || 'General',
        status: sub.status,
        letterCount: letters.length,
        submittedAt: sub.created_at,
        authorized: false,
        campaign: campaignInfo,
        otherSubmissions,
        letters: letters.map((l: any) => ({
          letterNumber: l.letter_number,
          title: l.letter_title,
          templateVersion: l.template_version,
          viewUrl: `/api/submissions/${sub.submission_id}/letters/${l.letter_number}/view?token=${sub.access_token}`,
          downloadUrl: `/api/submissions/${sub.submission_id}/letters/${l.letter_number}/download?token=${sub.access_token}`
        }))
      });
    }

    return res.status(200).json({
      success: true,
      authorized: true,
      campaign: campaignInfo,
      otherSubmissions,
      submission: {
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
        status: sub.status,
        submittedAt: sub.created_at
      },
      letters: letters.map((l: any) => ({
        letterNumber: l.letter_number,
        title: l.letter_title,
        templateVersion: l.template_version,
        finalHtml: l.final_html,
        createdAt: l.created_at,
        viewUrl: `/api/submissions/${sub.submission_id}/letters/${l.letter_number}/view?token=${sub.access_token}`,
        downloadUrl: `/api/submissions/${sub.submission_id}/letters/${l.letter_number}/download?token=${sub.access_token}`
      })),
      zipDownloadUrl: `/api/submissions/${sub.submission_id}/download-both?token=${sub.access_token}`
    });
  } catch (err: any) {
    console.error('[getSubmissionById Error]:', err);
    return res.status(500).json({ success: false, message: 'Server error retrieving submission' });
  }
}

function isAuthorizedForSubmission(req: Request, submissionAccessToken: string): boolean {
  const token = req.query.token as string;
  if (token && token === submissionAccessToken) {
    return true;
  }
  if ((req as any).admin) {
    return true;
  }
  const authHeader = req.headers.authorization;
  const adminTokenParam = (req.query.admin_token || req.query.adminToken) as string;
  const jwtCandidate = (authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null) || adminTokenParam;
  if (jwtCandidate) {
    try {
      const secret = process.env.JWT_SECRET || 'lakshadweep_town_country_planning_secure_jwt_secret_2026_super_key';
      const decoded = jwt.verify(jwtCandidate, secret) as any;
      if (decoded && decoded.id) {
        return true;
      }
    } catch {
      // not a valid admin JWT
    }
  }
  return false;
}

export async function getLetterHtml(req: Request, res: Response) {
  try {
    const { id, letterNumber } = req.params;

    const [subs]: any = await pool.query(
      'SELECT access_token, submission_id FROM submissions WHERE submission_id = ? ORDER BY id DESC',
      [id]
    );
    if (subs.length === 0) {
      return res.status(404).send('Submission not found');
    }
    const token = req.query.token as string;
    let matchedSub = subs[0];
    if (token && subs.length > 1) {
      const m = subs.find((s: any) => s.access_token === token);
      if (m) matchedSub = m;
    }

    if (!isAuthorizedForSubmission(req, matchedSub.access_token)) {
      return res.status(403).send('Unauthorized to view this objection letter');
    }

    const actualSubId = matchedSub.submission_id;
    const [letters]: any = await pool.query(
      'SELECT final_html, letter_title FROM objection_letters WHERE submission_id = ? AND letter_number = ?',
      [actualSubId, parseInt(String(letterNumber), 10)]
    );

    if (letters.length === 0) {
      return res.status(404).send('Objection letter not found');
    }

    const letter = letters[0];

    const responseHtml = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${letter.letter_title} - ${id}</title>
        <style>
          @page { size: A4; margin: 25.4mm 25.4mm 25.4mm 25.4mm; }
          *, *::before, *::after { box-sizing: border-box; }
          body { font-family: 'Times New Roman', Times, Georgia, serif; font-size: 12pt; line-height: 1.35; color: #000; margin: 0; padding: 24px; background: #f1f5f9; }
          .container { max-width: 820px; margin: 0 auto; background: #fff; padding: 25.4mm; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); border: 1px solid #cbd5e1; }
          .action-bar { max-width: 820px; margin: 0 auto 16px auto; display: flex; justify-content: space-between; align-items: center; }
          .btn { background: #0B3B60; color: #fff; padding: 8px 16px; border-radius: 4px; text-decoration: none; font-family: sans-serif; font-size: 13px; font-weight: 600; cursor: pointer; border: none; display: inline-flex; align-items: center; gap: 6px; }
          .btn:hover { opacity: 0.9; }
          p { margin: 0 0 8pt 0; }
          ul, ol { margin: 0 0 10pt 0; padding-left: 20pt; }
          li { margin-bottom: 6pt; }
          table { border-collapse: collapse; }
          table.content-table { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 14pt 0; font-size: 10pt; line-height: 1.25; }
          table.content-table th, table.content-table td { border: 1px solid #000; padding: 5pt 6pt; text-align: left; vertical-align: top; word-wrap: break-word; }
          table.content-table th { font-weight: bold; background-color: #fff; }
          .signature-container { height: 55px; max-width: 200px; display: flex; align-items: center; justify-content: flex-start; margin: 4pt 0; }
          .signature-container img { max-height: 55px; max-width: 180px; object-fit: contain; vertical-align: middle; }
          @media print {
            body { background: #fff; padding: 0; }
            .container { box-shadow: none; border: none; padding: 0; max-width: 100%; }
            .action-bar { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="action-bar">
          <span style="font-family: sans-serif; font-size: 13px; color: #64748b;">Submission ID: <strong>${id}</strong></span>
          <div>
            <button onclick="window.print()" class="btn">Print Letter</button>
          </div>
        </div>
        <div class="container">
          ${letter.final_html}
        </div>
      </body>
      </html>
    `;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(responseHtml);
  } catch (err: any) {
    console.error('[getLetterHtml Error]:', err);
    return res.status(500).send('Server error retrieving objection letter');
  }
}

export async function downloadLetterPdf(req: Request, res: Response) {
  try {
    const id = String(req.params.id);
    const letterNumber = parseInt(String(req.params.letterNumber), 10);

    const [subs]: any = await pool.query(
      'SELECT access_token, submission_id, full_name FROM submissions WHERE submission_id = ? ORDER BY id DESC',
      [id]
    );
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    const token = req.query.token as string;
    let matchedSub = subs[0];
    if (token && subs.length > 1) {
      const m = subs.find((s: any) => s.access_token === token);
      if (m) matchedSub = m;
    }

    if (!isAuthorizedForSubmission(req, matchedSub.access_token)) {
      return res.status(403).json({ success: false, message: 'Unauthorized to download this objection letter' });
    }

    const actualId = matchedSub.submission_id;
    const [letters]: any = await pool.query(
      'SELECT pdf_path, letter_number, final_html, letter_title FROM objection_letters WHERE submission_id = ? AND letter_number = ?',
      [actualId, letterNumber]
    );

    if (letters.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection letter not found' });
    }

    const letter = letters[0];
    const hasValidPdfOnDisk = letter.pdf_path && fs.existsSync(letter.pdf_path) && fs.statSync(letter.pdf_path).size > 2000;
    const safeName = (matchedSub.full_name || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const defaultFilename = `Objection_Letter_${letterNumber}_${actualId}_${safeName}.pdf`;

    if (hasValidPdfOnDisk) {
      const filename = path.basename(letter.pdf_path);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return fs.createReadStream(letter.pdf_path).pipe(res);
    }

    const pdfBuf = htmlToPdfBuffer(letter.letter_title, letter.final_html);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${defaultFilename}"`);
    res.setHeader('Content-Length', String(pdfBuf.length));
    return res.end(pdfBuf);
  } catch (err: any) {
    console.error('[downloadLetterPdf Error]:', err);
    return res.status(500).json({ success: false, message: 'Server error downloading PDF' });
  }
}

export async function downloadBothLettersZip(req: Request, res: Response) {
  try {
    const id = String(req.params.id);

    const [subs]: any = await pool.query(
      'SELECT access_token, submission_id FROM submissions WHERE submission_id = ? ORDER BY id DESC',
      [id]
    );
    if (subs.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    const token = req.query.token as string;
    let matchedSub = subs[0];
    if (token && subs.length > 1) {
      const m = subs.find((s: any) => s.access_token === token);
      if (m) matchedSub = m;
    }

    if (!isAuthorizedForSubmission(req, matchedSub.access_token)) {
      return res.status(403).json({ success: false, message: 'Unauthorized to download objection archive' });
    }

    const actualId = matchedSub.submission_id;
    const isServerlessReq = process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
    const pdfDir = isServerlessReq
      ? path.join(os.tmpdir(), 'pdfs', actualId)
      : path.resolve(__dirname, `../../storage/pdfs/${actualId}`);
    const zipPath = path.join(pdfDir, `${actualId}_Objection_Letters.zip`);

    if (!fs.existsSync(pdfDir)) {
      fs.mkdirSync(pdfDir, { recursive: true });
    }

    const [letters]: any = await pool.query(
      'SELECT pdf_path, letter_number, letter_title, final_html FROM objection_letters WHERE submission_id = ? ORDER BY letter_number ASC',
      [actualId]
    );

    if (letters.length === 0) {
      return res.status(404).json({ success: false, message: 'Objection letters not found' });
    }

    for (const l of letters) {
      const isValid = l.pdf_path && fs.existsSync(l.pdf_path) && fs.statSync(l.pdf_path).size > 2000;
      if (!isValid) {
        const filePath = path.join(pdfDir, `${id}_Objection_Letter_${l.letter_number}.pdf`);
        const pdfBuf = htmlToPdfBuffer(l.letter_title, l.final_html);
        fs.writeFileSync(filePath, pdfBuf);
        l.pdf_path = filePath;
      }
    }

    const zipEntries = letters
      .filter((l: any) => l.pdf_path && fs.existsSync(l.pdf_path))
      .map((l: any) => ({
        filePath: l.pdf_path,
        entryName: path.basename(l.pdf_path)
      }));

    if (zipEntries.length > 0) {
      await createZipArchive(zipEntries, zipPath);
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${id}_Objection_Letters.zip"`);
    return fs.createReadStream(zipPath).pipe(res);
  } catch (err: any) {
    console.error('[downloadBothLettersZip Error]:', err);
    return res.status(500).json({ success: false, message: 'Server error downloading ZIP archive' });
  }
}

export async function getPublicSettings(_req: Request, res: Response) {
  try {
    const [rows]: any = await pool.query('SELECT setting_key, setting_value FROM app_settings');
    const settings: Record<string, string> = {};
    for (const row of rows) {
      settings[row.setting_key] = row.setting_value;
    }
    return res.status(200).json({ success: true, settings });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to fetch settings' });
  }
}

export async function checkDuplicateApplicant(req: Request, res: Response) {
  try {
    const rawPhone = (req.query.phone as string) || '';
    const rawEmail = (req.query.email as string) || '';
    const campaignSlug = (req.query.campaignSlug as string) || '';
    const campaignIdParam = (req.query.campaignId as string) || '';

    const campaign = await resolveCampaign(campaignSlug, campaignIdParam);
    if (!campaign || campaign.duplicate_policy === 'unlimited') {
      return res.status(200).json({ success: true, exists: false, message: 'Available' });
    }

    const normalizedPhone = rawPhone.replace(/\D/g, '').trim();
    const normalizedEmail = rawEmail.trim().toLowerCase();
    const dupPolicy = campaign.duplicate_policy || 'one_per_phone';

    if (normalizedPhone && (dupPolicy === 'one_per_phone' || dupPolicy === 'one_per_phone_or_email')) {
      const [phoneRows]: any = await pool.query(
        `SELECT submission_id, full_name, submission_date
         FROM submissions
         WHERE campaign_id = ? AND (REPLACE(REPLACE(phone, ' ', ''), '-', '') = ? OR phone = ?)
         ORDER BY id ASC LIMIT 1`,
        [campaign.id, normalizedPhone, normalizedPhone]
      );

      if (phoneRows && phoneRows.length > 0) {
        return res.status(200).json({
          success: true,
          exists: true,
          field: 'phone',
          message: `An objection for this topic has already been submitted using this mobile number (${normalizedPhone}).`,
          submissionId: phoneRows[0].submission_id,
          submissionDate: phoneRows[0].submission_date
        });
      }
    }

    if (normalizedEmail && (dupPolicy === 'one_per_email' || dupPolicy === 'one_per_phone_or_email')) {
      const [emailRows]: any = await pool.query(
        `SELECT submission_id, full_name, submission_date
         FROM submissions
         WHERE campaign_id = ? AND LOWER(TRIM(email)) = ?
         ORDER BY id ASC LIMIT 1`,
        [campaign.id, normalizedEmail]
      );

      if (emailRows && emailRows.length > 0) {
        return res.status(200).json({
          success: true,
          exists: true,
          field: 'email',
          message: `An objection for this topic has already been submitted using this email address (${normalizedEmail}).`,
          submissionId: emailRows[0].submission_id,
          submissionDate: emailRows[0].submission_date
        });
      }
    }

    return res.status(200).json({
      success: true,
      exists: false,
      message: 'Available'
    });
  } catch (error: any) {
    console.error('[Submission] Check duplicate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify applicant availability.'
    });
  }
}

export const checkEmailAvailability = checkDuplicateApplicant;
