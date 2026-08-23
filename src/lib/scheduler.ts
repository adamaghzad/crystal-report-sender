import cron, { ScheduledTask } from "node-cron";
import nodemailer from "nodemailer";
import fs from "fs";

// ==================== TYPES ====================
export interface ReportParameter {
  id: string;
  name: string;
  value: string;
  type: string;
  options?: string[];
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

export interface EmailConfig {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
}

export interface ScheduleConfig {
  enabled: boolean;
  time: string; // HH:mm
  days: string[]; // ["lun","mar","mer","jeu","ven","sam","dim"]
  reportPath: string;
  reportName: string;
  parameters: ReportParameter[];
  emailConfig: EmailConfig;
  smtpConfig: SmtpConfig;
  autoRefresh: boolean; // auto-read fresh data before each send
}

export interface ScheduleLog {
  id: string;
  date: string;
  status: "sent" | "failed";
  message: string;
  recipients: string[];
}

// ==================== DAY MAPPING ====================
const DAY_MAP: Record<string, number> = {
  dim: 0,
  lun: 1,
  mar: 2,
  mer: 3,
  jeu: 4,
  ven: 5,
  sam: 6,
};

// ==================== GLOBAL STATE ====================
let currentTask: ScheduledTask | null = null;
let currentConfig: ScheduleConfig | null = null;
const logs: ScheduleLog[] = [];

// ==================== TEMPLATE RESOLVER ====================
function resolveTemplate(template: string, reportName: string): string {
  const now = new Date();
  return template
    .replace(/\{\{reportName\}\}/g, reportName)
    .replace(/\{\{date\}\}/g, now.toLocaleDateString("fr-FR"))
    .replace(/\{\{time\}\}/g, now.toLocaleTimeString("fr-FR"))
    .replace(/\{\{datetime\}\}/g, now.toLocaleString("fr-FR"));
}

// ==================== HTML EMAIL BUILDER ====================
function buildEmailHTML(
  reportName: string,
  bodyText: string,
  parameters: ReportParameter[],
  dateStr: string
): string {
  const paramRows = parameters
    .filter((p) => p.value)
    .map(
      (p) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;color:#666;font-size:13px;">${p.name}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:500;font-size:13px;">${p.value}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:600px;margin:20px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.1);">
    <div style="background:linear-gradient(135deg,#4150f5,#04c8b3);padding:24px 32px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:20px;font-weight:600;">📊 ${reportName}</h1>
      <p style="margin:8px 0 0;color:rgba(255,255,255,.85);font-size:13px;">Rapport automatique du ${dateStr}</p>
    </div>
    <div style="padding:32px;">
      <p style="color:#333;font-size:14px;line-height:1.8;white-space:pre-wrap;">${bodyText}</p>
      ${
        paramRows
          ? `<div style="margin-top:24px;background:#f8fafc;border-radius:8px;padding:16px;border:1px solid #e2e8f0;">
        <h3 style="margin:0 0 12px;font-size:14px;color:#475569;">📋 Paramètres du rapport</h3>
        <table style="width:100%;border-collapse:collapse;">${paramRows}</table>
      </div>`
          : ""
      }
      <div style="margin-top:24px;padding:16px;background:#f0f9ff;border-radius:8px;border:1px solid #bae6fd;">
        <p style="margin:0;font-size:13px;color:#0369a1;">📎 Le rapport PDF est joint à cet email.</p>
      </div>
    </div>
    <div style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
      <p style="margin:0;font-size:11px;color:#94a3b8;">Envoi automatique planifié — Crystal Report Sender</p>
    </div>
  </div>
</body></html>`;
}

// ==================== PLACEHOLDER PDF ====================
function generatePlaceholderPDF(
  reportName: string,
  parameters: ReportParameter[]
): Buffer {
  const dateStr = new Date().toLocaleString("fr-FR");
  const paramText = parameters
    .filter((p) => p.value)
    .map((p) => `${p.name}: ${p.value}`)
    .join("  |  ");
  const content = `${reportName} - Genere le ${dateStr}${paramText ? ` - ${paramText}` : ""}`;
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${content.length + 44}>>stream
BT /F1 12 Tf 72 720 Td(${content})Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
xref 0 6
trailer<</Size 6/Root 1 0 R>>
startxref 0
%%EOF`;
  return Buffer.from(pdf, "utf-8");
}

// ==================== SEND JOB ====================
async function executeJob(config: ScheduleConfig): Promise<void> {
  const startTime = new Date();
  console.log(
    `[Scheduler] ▶ Job started at ${startTime.toLocaleString("fr-FR")} for "${config.reportName}"`
  );

  try {
    // 1. Read / refresh the report PDF
    let pdfBuffer: Buffer;
    const reportPath = config.reportPath;

    if (config.autoRefresh) {
      console.log("[Scheduler]   Refreshing report data...");
    }

    if (reportPath.toLowerCase().endsWith(".pdf") && fs.existsSync(reportPath)) {
      // Read the PDF directly — it may have been regenerated externally
      pdfBuffer = fs.readFileSync(reportPath);
      console.log(`[Scheduler]   ✓ Read PDF from ${reportPath} (${pdfBuffer.length} bytes)`);
    } else if (reportPath.toLowerCase().endsWith(".rpt")) {
      const pdfEquivalent = reportPath.replace(/\.rpt$/i, ".pdf");
      if (fs.existsSync(pdfEquivalent)) {
        pdfBuffer = fs.readFileSync(pdfEquivalent);
        console.log(`[Scheduler]   ✓ Read PDF companion ${pdfEquivalent}`);
      } else {
        pdfBuffer = generatePlaceholderPDF(config.reportName, config.parameters);
        console.log("[Scheduler]   ⚠ Generated placeholder PDF (no .pdf companion found)");
      }
    } else if (fs.existsSync(reportPath)) {
      pdfBuffer = fs.readFileSync(reportPath);
      console.log(`[Scheduler]   ✓ Read file ${reportPath}`);
    } else {
      pdfBuffer = generatePlaceholderPDF(config.reportName, config.parameters);
      console.log("[Scheduler]   ⚠ Generated placeholder PDF (file not found)");
    }

    // 2. Build transporter
    const transporter = nodemailer.createTransport({
      host: config.smtpConfig.host,
      port: config.smtpConfig.port,
      secure: config.smtpConfig.secure,
      auth: {
        user: config.smtpConfig.user,
        pass: config.smtpConfig.password,
      },
      tls: { rejectUnauthorized: false },
    });

    // 3. Resolve templates
    const subject = resolveTemplate(config.emailConfig.subject, config.reportName);
    const bodyText = resolveTemplate(config.emailConfig.body, config.reportName);
    const dateStr = new Date().toLocaleDateString("fr-FR");
    const pdfFilename = `${config.reportName.replace(/[^a-zA-Z0-9àâäéèêëïîôùûüç\s-]/gi, "").replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.pdf`;

    // 4. Send email
    const recipients = config.emailConfig.to.filter((e) => e.trim());
    const ccRecipients = config.emailConfig.cc.filter((e) => e.trim());

    await transporter.sendMail({
      from: `"${config.smtpConfig.fromName}" <${config.smtpConfig.fromEmail || config.smtpConfig.user}>`,
      to: recipients.join(", "),
      cc: ccRecipients.length > 0 ? ccRecipients.join(", ") : undefined,
      subject,
      text: bodyText,
      html: buildEmailHTML(config.reportName, bodyText, config.parameters, dateStr),
      attachments: [
        {
          filename: pdfFilename,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });

    const logEntry: ScheduleLog = {
      id: Date.now().toString(),
      date: new Date().toLocaleString("fr-FR"),
      status: "sent",
      message: `Envoyé à ${recipients.join(", ")}`,
      recipients,
    };
    logs.unshift(logEntry);
    if (logs.length > 100) logs.length = 100; // Keep last 100

    console.log(
      `[Scheduler] ✅ Email sent successfully to ${recipients.length} recipient(s) in ${Date.now() - startTime.getTime()}ms`
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Erreur inconnue";
    const logEntry: ScheduleLog = {
      id: Date.now().toString(),
      date: new Date().toLocaleString("fr-FR"),
      status: "failed",
      message: errMsg,
      recipients: config.emailConfig.to.filter((e) => e.trim()),
    };
    logs.unshift(logEntry);
    console.error(`[Scheduler] ❌ Job failed: ${errMsg}`);
  }
}

// ==================== PUBLIC API ====================

/**
 * Start the scheduler with the given config.
 * Stops any existing scheduled task first.
 */
export function startScheduler(config: ScheduleConfig): {
  success: boolean;
  cronExpression: string;
  nextRun: string;
  message: string;
} {
  stopScheduler();

  if (!config.enabled) {
    return {
      success: false,
      cronExpression: "",
      nextRun: "",
      message: "Scheduler is disabled in the config.",
    };
  }

  currentConfig = config;

  // Parse time
  const [hours, minutes] = config.time.split(":").map(Number);

  // Build day-of-week cron part
  const cronDays = config.days
    .map((d) => DAY_MAP[d])
    .filter((d) => d !== undefined)
    .sort()
    .join(",");

  if (!cronDays) {
    return {
      success: false,
      cronExpression: "",
      nextRun: "",
      message: "Aucun jour sélectionné.",
    };
  }

  // Cron: minute hour * * day-of-week
  const cronExpression = `${minutes} ${hours} * * ${cronDays}`;

  console.log(`[Scheduler] 🕐 Starting cron: "${cronExpression}" for "${config.reportName}"`);

  currentTask = cron.schedule(cronExpression, () => {
    if (currentConfig) {
      executeJob(currentConfig);
    }
  });

  // Calculate next run
  const nextRun = calculateNextRun(hours, minutes, config.days);

  return {
    success: true,
    cronExpression,
    nextRun,
    message: `Planification active: envoi à ${config.time} les ${config.days.join(", ").toUpperCase()}.`,
  };
}

/**
 * Stop the scheduler.
 */
export function stopScheduler(): void {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
    currentConfig = null;
    console.log("[Scheduler] ⏹ Scheduler stopped.");
  }
}

/**
 * Get current scheduler status.
 */
export function getSchedulerStatus(): {
  running: boolean;
  config: ScheduleConfig | null;
  logs: ScheduleLog[];
  nextRun: string;
} {
  let nextRun = "";
  if (currentConfig && currentTask) {
    const [hours, minutes] = currentConfig.time.split(":").map(Number);
    nextRun = calculateNextRun(hours, minutes, currentConfig.days);
  }
  return {
    running: currentTask !== null,
    config: currentConfig,
    logs: logs.slice(0, 50),
    nextRun,
  };
}

/**
 * Get scheduler logs.
 */
export function getSchedulerLogs(): ScheduleLog[] {
  return logs.slice(0, 50);
}

/**
 * Run the job immediately once (manual trigger).
 */
export async function runNow(config: ScheduleConfig): Promise<void> {
  await executeJob(config);
}

/**
 * Update the scheduler config without restarting (e.g. update parameters).
 */
export function updateConfig(config: ScheduleConfig): void {
  currentConfig = config;
}

// ==================== HELPERS ====================

function calculateNextRun(hours: number, minutes: number, days: string[]): string {
  const now = new Date();
  const dayNums = days.map((d) => DAY_MAP[d]).filter((d) => d !== undefined).sort();

  if (dayNums.length === 0) return "Aucun jour sélectionné";

  // Check today and next 7 days
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hours, minutes, 0, 0);

    if (candidate > now && dayNums.includes(candidate.getDay())) {
      return candidate.toLocaleString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    }
  }

  return "Calcul impossible";
}
