import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";

interface ReportParameter {
  id: string;
  name: string;
  value: string;
  type: string;
}

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

interface EmailConfig {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
}

interface SendReportRequest {
  reportPath: string;
  reportName: string;
  parameters: ReportParameter[];
  emailConfig: EmailConfig;
  smtpConfig: SmtpConfig;
}

// Resolve template variables in text
function resolveTemplate(template: string, reportName: string): string {
  const now = new Date();
  return template
    .replace(/\{\{reportName\}\}/g, reportName)
    .replace(/\{\{date\}\}/g, now.toLocaleDateString("fr-FR"))
    .replace(/\{\{time\}\}/g, now.toLocaleTimeString("fr-FR"))
    .replace(/\{\{datetime\}\}/g, now.toLocaleString("fr-FR"));
}

export async function POST(request: NextRequest) {
  try {
    const body: SendReportRequest = await request.json();
    const { reportPath, reportName, parameters, emailConfig, smtpConfig } = body;

    // Validate required fields
    if (!reportPath) {
      return NextResponse.json(
        { error: "Le chemin du rapport est requis." },
        { status: 400 }
      );
    }

    if (!emailConfig.to || emailConfig.to.length === 0) {
      return NextResponse.json(
        { error: "Au moins un destinataire est requis." },
        { status: 400 }
      );
    }

    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      return NextResponse.json(
        { error: "La configuration SMTP est incomplète." },
        { status: 400 }
      );
    }

    // ===== CRYSTAL REPORT PDF GENERATION =====
    // In production, this would integrate with Crystal Reports runtime (SAP Crystal Reports SDK)
    // For now, we check if a PDF already exists at the report path or generate a placeholder
    
    let pdfPath = reportPath;
    let pdfBuffer: Buffer;

    // Check if the path points to an existing PDF file
    if (reportPath.toLowerCase().endsWith(".pdf") && fs.existsSync(reportPath)) {
      pdfBuffer = fs.readFileSync(reportPath);
    } else if (reportPath.toLowerCase().endsWith(".rpt")) {
      // In production: Use Crystal Reports runtime to export to PDF
      // Example integration with crystal-reports-node or COM automation:
      //
      // const CrystalReports = require('crystal-reports-node');
      // const report = new CrystalReports(reportPath);
      // parameters.forEach(p => report.setParameter(p.name, p.value));
      // pdfBuffer = await report.exportToPDF();
      //
      // For demonstration, check if a PDF version exists alongside the .rpt
      const pdfEquivalent = reportPath.replace(/\.rpt$/i, ".pdf");
      if (fs.existsSync(pdfEquivalent)) {
        pdfBuffer = fs.readFileSync(pdfEquivalent);
        pdfPath = pdfEquivalent;
      } else {
        // Generate a simple PDF placeholder for demo
        pdfBuffer = generatePlaceholderPDF(reportName, parameters);
      }
    } else if (fs.existsSync(reportPath)) {
      pdfBuffer = fs.readFileSync(reportPath);
    } else {
      // Generate placeholder PDF for demo purposes
      pdfBuffer = generatePlaceholderPDF(reportName, parameters);
    }

    // ===== SEND EMAIL =====
    const transporter = nodemailer.createTransport({
      host: smtpConfig.host,
      port: smtpConfig.port,
      secure: smtpConfig.secure,
      auth: {
        user: smtpConfig.user,
        pass: smtpConfig.password,
      },
      tls: {
        rejectUnauthorized: false,
      },
    });

    // Resolve template variables
    const subject = resolveTemplate(emailConfig.subject, reportName);
    const body_text = resolveTemplate(emailConfig.body, reportName);

    // Build parameter summary for email
    const paramSummary = parameters
      .filter((p) => p.value)
      .map((p) => `  • ${p.name}: ${p.value}`)
      .join("\n");

    const fullBody = body_text + (paramSummary ? `\n\n--- Paramètres du rapport ---\n${paramSummary}` : "");

    // Generate PDF filename
    const dateStr = new Date().toISOString().slice(0, 10);
    const pdfFilename = `${reportName.replace(/[^a-zA-Z0-9àâäéèêëïîôùûüç\s-]/gi, "").replace(/\s+/g, "_")}_${dateStr}.pdf`;

    const mailOptions: nodemailer.SendMailOptions = {
      from: `"${smtpConfig.fromName}" <${smtpConfig.fromEmail || smtpConfig.user}>`,
      to: emailConfig.to.join(", "),
      cc: emailConfig.cc.length > 0 ? emailConfig.cc.join(", ") : undefined,
      subject: subject,
      text: fullBody,
      html: generateHTMLBody(reportName, body_text, parameters, dateStr),
      attachments: [
        {
          filename: pdfFilename,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    };

    await transporter.sendMail(mailOptions);

    return NextResponse.json({
      success: true,
      message: `Email envoyé avec succès à ${emailConfig.to.length} destinataire(s).`,
      pdfPath: pdfPath,
    });
  } catch (error: unknown) {
    console.error("Send report error:", error);
    const errorMessage = error instanceof Error ? error.message : "Erreur inconnue lors de l'envoi.";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// Generate a styled HTML email body
function generateHTMLBody(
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
        <td style="padding: 8px 12px; border-bottom: 1px solid #eee; color: #666; font-size: 13px;">${p.name}</td>
        <td style="padding: 8px 12px; border-bottom: 1px solid #eee; font-weight: 500; font-size: 13px;">${p.value}</td>
      </tr>`
    )
    .join("");

  return `
  <!DOCTYPE html>
  <html lang="fr">
  <head><meta charset="UTF-8"></head>
  <body style="margin: 0; padding: 0; background: #f5f5f5; font-family: 'Segoe UI', Arial, sans-serif;">
    <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; margin-top: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
      
      <!-- Header -->
      <div style="background: linear-gradient(135deg, #4150f5, #04c8b3); padding: 24px 32px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 600;">📊 ${reportName}</h1>
        <p style="margin: 8px 0 0; color: rgba(255,255,255,0.85); font-size: 13px;">Rapport généré le ${dateStr}</p>
      </div>

      <!-- Body -->
      <div style="padding: 32px;">
        <p style="color: #333; font-size: 14px; line-height: 1.8; white-space: pre-wrap;">${bodyText}</p>
        
        ${
          paramRows
            ? `
        <div style="margin-top: 24px; background: #f8fafc; border-radius: 8px; padding: 16px; border: 1px solid #e2e8f0;">
          <h3 style="margin: 0 0 12px; font-size: 14px; color: #475569;">📋 Paramètres du rapport</h3>
          <table style="width: 100%; border-collapse: collapse;">
            ${paramRows}
          </table>
        </div>`
            : ""
        }

        <div style="margin-top: 24px; padding: 16px; background: #f0f9ff; border-radius: 8px; border: 1px solid #bae6fd;">
          <p style="margin: 0; font-size: 13px; color: #0369a1;">📎 Le rapport PDF est joint à cet email.</p>
        </div>
      </div>

      <!-- Footer -->
      <div style="padding: 16px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
        <p style="margin: 0; font-size: 11px; color: #94a3b8;">
          Envoyé automatiquement par Crystal Report Sender
        </p>
      </div>
    </div>
  </body>
  </html>`;
}

// Generate a placeholder PDF (minimal valid PDF)
function generatePlaceholderPDF(reportName: string, parameters: ReportParameter[]): Buffer {
  const dateStr = new Date().toLocaleString("fr-FR");
  const paramText = parameters
    .filter((p) => p.value)
    .map((p) => `${p.name}: ${p.value}`)
    .join("  |  ");

  // Minimal PDF structure
  const content = `${reportName} - Genere le ${dateStr}${paramText ? ` - Params: ${paramText}` : ""}`;

  const pdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length ${content.length + 44} >>
stream
BT
/F1 12 Tf
72 720 Td
(${content}) Tj
ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000266 00000 n 
0000000${(content.length + 359).toString().padStart(3, "0")} 00000 n 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
${content.length + 427}
%%EOF`;

  return Buffer.from(pdf, "utf-8");
}
