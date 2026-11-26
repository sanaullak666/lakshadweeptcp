import bcrypt from 'bcryptjs';
import pool from './database';
import { OBJECTION_1_TEMPLATE, OBJECTION_2_TEMPLATE, OBJECTION_3_TEMPLATE } from '../templates/defaultTemplates';

async function safeAlter(connection: any, sql: string) {
  try {
    await connection.query(sql);
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    const code = String(err?.code || '');
    // Ignore duplicate column / already exists / constraint already dropped errors
    if (
      code === '42701' ||
      code === 'ER_DUP_FIELDNAME' ||
      code === 'ER_DUP_KEYNAME' ||
      msg.includes('already exists') ||
      msg.includes('duplicate column') ||
      msg.includes('does not exist')
    ) {
      return;
    }
    throw err;
  }
}

export async function initializeDatabase() {
  const isPostgres =
    Boolean(process.env.DATABASE_URL) ||
    process.env.DB_TYPE === 'postgres' ||
    process.env.DB_PORT === '5432' ||
    (process.env.DB_HOST && process.env.DB_HOST.includes('supabase'));

  const connection = await pool.getConnection();
  try {
    console.log(`[Database] Initializing schema (${isPostgres ? 'PostgreSQL/Supabase' : 'MySQL'})...`);

    if (isPostgres) {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS admins (
          id SERIAL PRIMARY KEY,
          username VARCHAR(100) NOT NULL UNIQUE,
          email VARCHAR(255) NOT NULL UNIQUE,
          password_hash VARCHAR(255) NOT NULL,
          full_name VARCHAR(255) NOT NULL,
          role VARCHAR(50) DEFAULT 'admin',
          is_active BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS campaigns (
          id SERIAL PRIMARY KEY,
          slug VARCHAR(120) NOT NULL UNIQUE,
          title VARCHAR(255) NOT NULL,
          short_description TEXT NULL,
          category VARCHAR(100) DEFAULT 'General',
          statutory_notice TEXT NULL,
          target_authority_name VARCHAR(255) NULL,
          target_authority_email VARCHAR(255) NULL,
          email_subject_template VARCHAR(255) NULL,
          id_prefix VARCHAR(20) DEFAULT 'OBJ',
          status VARCHAR(20) DEFAULT 'draft',
          letter_selection_mode VARCHAR(30) DEFAULT 'all_enabled',
          duplicate_policy VARCHAR(30) DEFAULT 'one_per_phone',
          form_preset VARCHAR(50) DEFAULT 'general_citizen',
          form_schema TEXT NULL,
          allow_manual_date_edit BOOLEAN DEFAULT TRUE,
          allow_custom_remarks BOOLEAN DEFAULT FALSE,
          closes_at TIMESTAMPTZ NULL,
          created_by VARCHAR(100) DEFAULT 'system',
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
        CREATE INDEX IF NOT EXISTS idx_campaigns_slug ON campaigns(slug);

        CREATE TABLE IF NOT EXISTS campaign_letters (
          id SERIAL PRIMARY KEY,
          campaign_id INT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
          letter_number INT NOT NULL,
          title VARCHAR(255) NOT NULL,
          badge_label VARCHAR(100) NULL,
          target_email_override VARCHAR(255) NULL,
          is_enabled BOOLEAN DEFAULT TRUE,
          sort_order INT DEFAULT 0,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_campaign_letters_camp ON campaign_letters(campaign_id, is_enabled);

        CREATE TABLE IF NOT EXISTS submissions (
          id SERIAL PRIMARY KEY,
          campaign_id INT NULL REFERENCES campaigns(id) ON DELETE SET NULL,
          submission_id VARCHAR(50) NOT NULL UNIQUE,
          access_token VARCHAR(64) NOT NULL,
          full_name VARCHAR(255) NOT NULL,
          relationship VARCHAR(50) NULL,
          parent_spouse_name VARCHAR(255) NULL,
          house_name VARCHAR(255) NULL,
          island VARCHAR(100) NULL,
          pin_code VARCHAR(20) NULL,
          email VARCHAR(255) NULL,
          phone VARCHAR(30) NOT NULL,
          place VARCHAR(100) NOT NULL,
          submission_date VARCHAR(50) NOT NULL,
          custom_data TEXT NULL,
          status VARCHAR(50) DEFAULT 'Submitted',
          idempotency_key VARCHAR(100) UNIQUE NULL,
          ip_address VARCHAR(50) NULL,
          user_agent TEXT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_submission_id ON submissions(submission_id);
        CREATE INDEX IF NOT EXISTS idx_island ON submissions(island);
        CREATE INDEX IF NOT EXISTS idx_status ON submissions(status);
        CREATE INDEX IF NOT EXISTS idx_created_at ON submissions(created_at);
        CREATE INDEX IF NOT EXISTS idx_submissions_email ON submissions(LOWER(TRIM(email)));
        CREATE INDEX IF NOT EXISTS idx_submissions_phone ON submissions(phone);
        CREATE SEQUENCE IF NOT EXISTS submission_code_seq;

        CREATE TABLE IF NOT EXISTS signatures (
          id SERIAL PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
          signature_type VARCHAR(20) NOT NULL,
          file_path VARCHAR(500) NOT NULL,
          mime_type VARCHAR(100) NOT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sig_submission ON signatures(submission_id);

        CREATE TABLE IF NOT EXISTS letter_templates (
          id SERIAL PRIMARY KEY,
          campaign_id INT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
          campaign_letter_id INT NULL REFERENCES campaign_letters(id) ON DELETE CASCADE,
          letter_number INT NOT NULL,
          title VARCHAR(255) NOT NULL,
          version VARCHAR(20) NOT NULL,
          subject TEXT NOT NULL,
          reference TEXT NOT NULL,
          to_block TEXT NULL,
          copy_to TEXT NOT NULL,
          body_html TEXT NULL,
          content_html TEXT NOT NULL,
          editor_mode VARCHAR(20) DEFAULT 'raw_html',
          auto_wrapper BOOLEAN DEFAULT FALSE,
          is_active BOOLEAN DEFAULT TRUE,
          created_by VARCHAR(100) DEFAULT 'system',
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_letter_active ON letter_templates(letter_number, is_active);

        CREATE TABLE IF NOT EXISTS objection_letters (
          id SERIAL PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
          campaign_id INT NULL,
          campaign_letter_id INT NULL,
          letter_number INT NOT NULL,
          template_version VARCHAR(20) NOT NULL,
          letter_title VARCHAR(255) NOT NULL,
          final_html TEXT NOT NULL,
          pdf_path VARCHAR(500) NOT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_obj_submission ON objection_letters(submission_id);
        CREATE INDEX IF NOT EXISTS idx_obj_letter ON objection_letters(submission_id, letter_number);

        CREATE TABLE IF NOT EXISTS submission_status_history (
          id SERIAL PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
          old_status VARCHAR(50) NOT NULL,
          new_status VARCHAR(50) NOT NULL,
          changed_by VARCHAR(100) NOT NULL,
          remarks TEXT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_hist_submission ON submission_status_history(submission_id);

        CREATE TABLE IF NOT EXISTS admin_notes (
          id SERIAL PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
          admin_name VARCHAR(100) NOT NULL,
          note TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_note_submission ON admin_notes(submission_id);

        CREATE TABLE IF NOT EXISTS audit_logs (
          id SERIAL PRIMARY KEY,
          admin_username VARCHAR(100) NULL,
          action VARCHAR(100) NOT NULL,
          target_type VARCHAR(50) NULL,
          target_id VARCHAR(100) NULL,
          details TEXT NULL,
          ip_address VARCHAR(50) NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
        CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);

        CREATE TABLE IF NOT EXISTS app_settings (
          setting_key VARCHAR(100) PRIMARY KEY,
          setting_value TEXT NOT NULL,
          description VARCHAR(255) NULL,
          updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Non-destructive column migrations for existing PostgreSQL tables
      await safeAlter(connection, `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS campaign_id INT NULL REFERENCES campaigns(id) ON DELETE SET NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS custom_data TEXT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ALTER COLUMN relationship DROP NOT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ALTER COLUMN parent_spouse_name DROP NOT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ALTER COLUMN house_name DROP NOT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ALTER COLUMN island DROP NOT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ALTER COLUMN pin_code DROP NOT NULL`);
      await safeAlter(connection, `CREATE INDEX IF NOT EXISTS idx_submissions_campaign ON submissions(campaign_id)`);

      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS campaign_id INT NULL REFERENCES campaigns(id) ON DELETE CASCADE`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS campaign_letter_id INT NULL REFERENCES campaign_letters(id) ON DELETE CASCADE`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS to_block TEXT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS body_html TEXT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS editor_mode VARCHAR(20) DEFAULT 'raw_html'`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS auto_wrapper BOOLEAN DEFAULT FALSE`);
      await safeAlter(connection, `CREATE INDEX IF NOT EXISTS idx_tmpl_campaign_letter ON letter_templates(campaign_letter_id, is_active)`);

      await safeAlter(connection, `ALTER TABLE objection_letters ADD COLUMN IF NOT EXISTS campaign_id INT NULL`);
      await safeAlter(connection, `ALTER TABLE objection_letters ADD COLUMN IF NOT EXISTS campaign_letter_id INT NULL`);
    } else {
      // MySQL / TiDB Schema
      await connection.query(`
        CREATE TABLE IF NOT EXISTS admins (
          id INT AUTO_INCREMENT PRIMARY KEY,
          username VARCHAR(100) NOT NULL UNIQUE,
          email VARCHAR(255) NOT NULL UNIQUE,
          password_hash VARCHAR(255) NOT NULL,
          full_name VARCHAR(255) NOT NULL,
          role VARCHAR(50) DEFAULT 'admin',
          is_active BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS campaigns (
          id INT AUTO_INCREMENT PRIMARY KEY,
          slug VARCHAR(120) NOT NULL UNIQUE,
          title VARCHAR(255) NOT NULL,
          short_description TEXT NULL,
          category VARCHAR(100) DEFAULT 'General',
          statutory_notice TEXT NULL,
          target_authority_name VARCHAR(255) NULL,
          target_authority_email VARCHAR(255) NULL,
          email_subject_template VARCHAR(255) NULL,
          id_prefix VARCHAR(20) DEFAULT 'OBJ',
          status VARCHAR(20) DEFAULT 'draft',
          letter_selection_mode VARCHAR(30) DEFAULT 'all_enabled',
          duplicate_policy VARCHAR(30) DEFAULT 'one_per_phone',
          form_preset VARCHAR(50) DEFAULT 'general_citizen',
          form_schema TEXT NULL,
          allow_manual_date_edit BOOLEAN DEFAULT TRUE,
          allow_custom_remarks BOOLEAN DEFAULT FALSE,
          closes_at TIMESTAMP NULL,
          created_by VARCHAR(100) DEFAULT 'system',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_campaigns_status (status),
          INDEX idx_campaigns_slug (slug)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS campaign_letters (
          id INT AUTO_INCREMENT PRIMARY KEY,
          campaign_id INT NOT NULL,
          letter_number INT NOT NULL,
          title VARCHAR(255) NOT NULL,
          badge_label VARCHAR(100) NULL,
          target_email_override VARCHAR(255) NULL,
          is_enabled BOOLEAN DEFAULT TRUE,
          sort_order INT DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
          INDEX idx_campaign_letters_camp (campaign_id, is_enabled)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS submissions (
          id INT AUTO_INCREMENT PRIMARY KEY,
          campaign_id INT NULL,
          submission_id VARCHAR(50) NOT NULL UNIQUE,
          access_token VARCHAR(64) NOT NULL,
          full_name VARCHAR(255) NOT NULL,
          relationship VARCHAR(50) NULL,
          parent_spouse_name VARCHAR(255) NULL,
          house_name VARCHAR(255) NULL,
          island VARCHAR(100) NULL,
          pin_code VARCHAR(20) NULL,
          email VARCHAR(255) NULL,
          phone VARCHAR(30) NOT NULL,
          place VARCHAR(100) NOT NULL,
          submission_date VARCHAR(50) NOT NULL,
          custom_data LONGTEXT NULL,
          status ENUM('Submitted', 'Under Review', 'Reviewed', 'Forwarded', 'Rejected') DEFAULT 'Submitted',
          idempotency_key VARCHAR(100) UNIQUE NULL,
          ip_address VARCHAR(50) NULL,
          user_agent TEXT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_submission_id (submission_id),
          INDEX idx_island (island),
          INDEX idx_status (status),
          INDEX idx_created_at (created_at),
          INDEX idx_submissions_campaign (campaign_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS signatures (
          id INT AUTO_INCREMENT PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL,
          signature_type ENUM('drawn', 'uploaded') NOT NULL,
          file_path VARCHAR(500) NOT NULL,
          mime_type VARCHAR(100) NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (submission_id) REFERENCES submissions(submission_id) ON DELETE CASCADE,
          INDEX idx_sig_submission (submission_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS letter_templates (
          id INT AUTO_INCREMENT PRIMARY KEY,
          campaign_id INT NULL,
          campaign_letter_id INT NULL,
          letter_number INT NOT NULL,
          title VARCHAR(255) NOT NULL,
          version VARCHAR(20) NOT NULL,
          subject TEXT NOT NULL,
          reference TEXT NOT NULL,
          to_block TEXT NULL,
          copy_to TEXT NOT NULL,
          body_html LONGTEXT NULL,
          content_html LONGTEXT NOT NULL,
          editor_mode VARCHAR(20) DEFAULT 'raw_html',
          auto_wrapper BOOLEAN DEFAULT FALSE,
          is_active BOOLEAN DEFAULT TRUE,
          created_by VARCHAR(100) DEFAULT 'system',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_letter_active (letter_number, is_active),
          INDEX idx_tmpl_campaign_letter (campaign_letter_id, is_active)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS objection_letters (
          id INT AUTO_INCREMENT PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL,
          campaign_id INT NULL,
          campaign_letter_id INT NULL,
          letter_number INT NOT NULL,
          template_version VARCHAR(20) NOT NULL,
          letter_title VARCHAR(255) NOT NULL,
          final_html LONGTEXT NOT NULL,
          pdf_path VARCHAR(500) NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (submission_id) REFERENCES submissions(submission_id) ON DELETE CASCADE,
          INDEX idx_obj_submission (submission_id),
          INDEX idx_obj_letter (submission_id, letter_number)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS submission_status_history (
          id INT AUTO_INCREMENT PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL,
          old_status VARCHAR(50) NOT NULL,
          new_status VARCHAR(50) NOT NULL,
          changed_by VARCHAR(100) NOT NULL,
          remarks TEXT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (submission_id) REFERENCES submissions(submission_id) ON DELETE CASCADE,
          INDEX idx_hist_submission (submission_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS admin_notes (
          id INT AUTO_INCREMENT PRIMARY KEY,
          submission_id VARCHAR(50) NOT NULL,
          admin_name VARCHAR(100) NOT NULL,
          note TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (submission_id) REFERENCES submissions(submission_id) ON DELETE CASCADE,
          INDEX idx_note_submission (submission_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id INT AUTO_INCREMENT PRIMARY KEY,
          admin_username VARCHAR(100) NULL,
          action VARCHAR(100) NOT NULL,
          target_type VARCHAR(50) NULL,
          target_id VARCHAR(100) NULL,
          details TEXT NULL,
          ip_address VARCHAR(50) NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_audit_created (created_at),
          INDEX idx_audit_action (action)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS app_settings (
          setting_key VARCHAR(100) PRIMARY KEY,
          setting_value TEXT NOT NULL,
          description VARCHAR(255) NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Safe column additions for existing MySQL/TiDB tables
      await safeAlter(connection, `ALTER TABLE submissions ADD COLUMN campaign_id INT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions ADD COLUMN custom_data LONGTEXT NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN relationship VARCHAR(50) NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN parent_spouse_name VARCHAR(255) NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN house_name VARCHAR(255) NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN island VARCHAR(100) NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN pin_code VARCHAR(20) NULL`);
      await safeAlter(connection, `ALTER TABLE submissions MODIFY COLUMN email VARCHAR(255) NULL`);

      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN campaign_id INT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN campaign_letter_id INT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN to_block TEXT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN body_html LONGTEXT NULL`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN editor_mode VARCHAR(20) DEFAULT 'raw_html'`);
      await safeAlter(connection, `ALTER TABLE letter_templates ADD COLUMN auto_wrapper BOOLEAN DEFAULT FALSE`);

      await safeAlter(connection, `ALTER TABLE objection_letters ADD COLUMN campaign_id INT NULL`);
      await safeAlter(connection, `ALTER TABLE objection_letters ADD COLUMN campaign_letter_id INT NULL`);
    }

    // Seed default settings
    const [existingSettings]: any = await connection.query('SELECT setting_key FROM app_settings WHERE setting_key = ?', ['allow_manual_date_edit']);
    if (!existingSettings || existingSettings.length === 0) {
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description)
        VALUES (?, ?, ?)
      `, ['allow_manual_date_edit', 'true', 'Allow users to manually adjust the objection date']);
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description)
        VALUES (?, ?, ?)
      `, ['default_date_format', 'DD.MM.YYYY', 'Default date display format']);
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description)
        VALUES (?, ?, ?)
      `, ['maintenance_mode', 'false', 'Disable public submissions']);
    }

    const [regSetting]: any = await connection.query('SELECT setting_key FROM app_settings WHERE setting_key = ?', ['registration_open']);
    if (!regSetting || regSetting.length === 0) {
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description)
        VALUES (?, ?, ?)
      `, ['registration_open', 'true', 'Enable or disable public objection submissions']);
    }

    // Seed default admin if not exists
    const [existingAdmins]: any = await connection.query('SELECT id FROM admins WHERE username = ? OR email = ?', ['lakstudentsassociation@gmail.com', 'lakstudentsassociation@gmail.com']);
    if (!existingAdmins || existingAdmins.length === 0) {
      const passwordHash = await bcrypt.hash('LSA@CC#2026', 10);
      await connection.query(`
        INSERT INTO admins (username, email, password_hash, full_name, role)
        VALUES (?, ?, ?, ?, ?)
      `, ['lakstudentsassociation@gmail.com', 'lakstudentsassociation@gmail.com', passwordHash, 'Lakshadweep Students Association', 'superadmin']);
      console.log('[Database] Default admin created (username: lakstudentsassociation@gmail.com)');
    }

    // Seed default Campaign #1 (Lakshadweep TCP Rules 2026) only once ever
    // so if an admin deletes it later, it is never re-created on server restart
    let tcpCampaignId: number | null = null;
    let isInitialTcpSeed = false;

    const [seedFlagRows]: any = await connection.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'initial_tcp_seeded'"
    );
    const alreadySeededFlag = seedFlagRows && seedFlagRows.length > 0 && seedFlagRows[0].setting_value === 'true';

    const [existingTcp]: any = await connection.query('SELECT id FROM campaigns WHERE slug = ?', ['lakshadweep-tcp-2026']);
    if (existingTcp && existingTcp.length > 0) {
      tcpCampaignId = existingTcp[0].id;
      if (!alreadySeededFlag) {
        await connection.query(
          "INSERT INTO app_settings (setting_key, setting_value, description) VALUES ('initial_tcp_seeded', 'true', 'Tracks one-time seed of initial campaign')",
          []
        ).catch(() => {});
      }
    } else if (!alreadySeededFlag) {
      isInitialTcpSeed = true;
      const [regValRows]: any = await connection.query("SELECT setting_value FROM app_settings WHERE setting_key = 'registration_open'");
      const initialStatus = regValRows && regValRows[0]?.setting_value === 'false' ? 'closed' : 'open';

      const [campRes]: any = await connection.query(`
        INSERT INTO campaigns (
          slug, title, short_description, category, statutory_notice,
          target_authority_name, target_authority_email, email_subject_template,
          id_prefix, status, letter_selection_mode, duplicate_policy, form_preset,
          allow_manual_date_edit, allow_custom_remarks, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, FALSE, 'system')
      `, [
        'lakshadweep-tcp-2026',
        'Draft Lakshadweep Town and Country Planning & Development Rules, 2026',
        'Submit formal objections and suggestions under Section 153(7) of the Lakshadweep Town and Country Planning and Development Regulation, 2026 (Regulation No. 8 of 2026).',
        'Town & Country Planning',
        'Public Notice for Pre-Legislative Consultation, F.No.16/1/2022-UD(Vol.1) dated 18.09.2026, issued by the Director (Urban Development).',
        'The Director (Urban Development), Department of Urban Development, Kavaratti',
        'lak-ud@utl.gov.in',
        'Objections to Draft TCP Rules 2026 - {{SUBMISSION_ID}} - {{FULL_NAME}}',
        'LDR',
        initialStatus,
        'all_enabled',
        'one_per_phone',
        'lakshadweep_resident'
      ]);
      tcpCampaignId = campRes.insertId;
      await connection.query(
        "INSERT INTO app_settings (setting_key, setting_value, description) VALUES ('initial_tcp_seeded', 'true', 'Tracks one-time seed of initial campaign')",
        []
      ).catch(() => {});
      console.log('[Database] Default Campaign #1 (lakshadweep-tcp-2026) seeded.');
    }

    // Seed default Campaign Letters (1, 2, 3) only on initial Campaign #1 creation
    // so admin-deleted letters are never re-created on server restart
    if (isInitialTcpSeed && tcpCampaignId) {
      const defaultLettersMeta = [
        { def: OBJECTION_1_TEMPLATE, badge: 'Board Rules', sortOrder: 1 },
        { def: OBJECTION_2_TEMPLATE, badge: 'Qualifications Rules', sortOrder: 2 },
        { def: OBJECTION_3_TEMPLATE, badge: 'Authority Rules', sortOrder: 3 }
      ];

      for (const item of defaultLettersMeta) {
        const [clRes]: any = await connection.query(`
          INSERT INTO campaign_letters (campaign_id, letter_number, title, badge_label, is_enabled, sort_order)
          VALUES (?, ?, ?, ?, TRUE, ?)
        `, [tcpCampaignId, item.def.letterNumber, item.def.title, item.badge, item.sortOrder]);
        const campaignLetterId = clRes.insertId;

        // Attach any legacy unlinked templates with matching letter_number to Campaign #1
        await connection.query(
          `UPDATE letter_templates SET campaign_id = ?, campaign_letter_id = ? WHERE letter_number = ? AND (campaign_id IS NULL OR campaign_letter_id IS NULL)`,
          [tcpCampaignId, campaignLetterId, item.def.letterNumber]
        );

        const [existingTmpl]: any = await connection.query(
          'SELECT id FROM letter_templates WHERE campaign_letter_id = ? AND is_active = TRUE',
          [campaignLetterId]
        );
        if (!existingTmpl || existingTmpl.length === 0) {
          await connection.query(`
            INSERT INTO letter_templates (
              campaign_id, campaign_letter_id, letter_number, title, version,
              subject, reference, copy_to, content_html, editor_mode, auto_wrapper, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'raw_html', FALSE, TRUE)
          `, [
            tcpCampaignId,
            campaignLetterId,
            item.def.letterNumber,
            item.def.title,
            item.def.version,
            item.def.subject,
            item.def.reference,
            JSON.stringify(item.def.copyTo),
            item.def.contentHtml
          ]);
          console.log(`[Database] Seeded Letter ${item.def.letterNumber} Template for Campaign #1`);
        }
      }
    }

    // Backfill legacy submissions & objection_letters to Campaign #1 if it exists
    if (tcpCampaignId) {
      await connection.query(
        'UPDATE submissions SET campaign_id = ? WHERE campaign_id IS NULL',
        [tcpCampaignId]
      );
      await connection.query(
        'UPDATE objection_letters SET campaign_id = ? WHERE campaign_id IS NULL',
        [tcpCampaignId]
      );
    }

    console.log('[Database] Schema initialization and migration complete.');
  } finally {
    connection.release();
  }
}
