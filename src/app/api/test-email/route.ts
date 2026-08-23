import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

interface TestEmailRequest {
  testEmail: string;
  smtpConfig: SmtpConfig;
}

export async function POST(request: NextRequest) {
  try {
    const body: TestEmailRequest = await request.json();
    const { testEmail, smtpConfig } = body;

    if (!testEmail) {
      return NextResponse.json(
        { error: "L'adresse email de test est requise." },
        { status: 400 }
      );
    }

    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      return NextResponse.json(
        { error: "La configuration SMTP est incomplète." },
        { status: 400 }
      );
    }

    // Create transporter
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

    // Verify connection
    await transporter.verify();

    // Send test email
    const dateStr = new Date().toLocaleString("fr-FR");

    await transporter.sendMail({
      from: `"${smtpConfig.fromName}" <${smtpConfig.fromEmail || smtpConfig.user}>`,
      to: testEmail,
      subject: `[TEST] Crystal Report Sender - ${dateStr}`,
      text: `Ceci est un email de test envoyé par Crystal Report Sender.\n\nConfiguration SMTP:\n  Hôte: ${smtpConfig.host}\n  Port: ${smtpConfig.port}\n  SSL/TLS: ${smtpConfig.secure ? "Oui" : "Non"}\n\nDate: ${dateStr}\n\nSi vous recevez cet email, la configuration SMTP fonctionne correctement! ✅`,
      html: `
      <!DOCTYPE html>
      <html lang="fr">
      <head><meta charset="UTF-8"></head>
      <body style="margin: 0; padding: 0; background: #f5f5f5; font-family: 'Segoe UI', Arial, sans-serif;">
        <div style="max-width: 500px; margin: 20px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <div style="background: linear-gradient(135deg, #4150f5, #04c8b3); padding: 24px; text-align: center;">
            <h1 style="margin: 0; color: white; font-size: 18px;">🧪 Email de Test</h1>
            <p style="margin: 8px 0 0; color: rgba(255,255,255,0.8); font-size: 12px;">Crystal Report Sender</p>
          </div>
          <div style="padding: 28px;">
            <div style="background: #d1fae5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 16px; text-align: center; margin-bottom: 20px;">
              <p style="margin: 0; color: #065f46; font-weight: 600; font-size: 15px;">✅ Configuration SMTP valide!</p>
            </div>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 13px;">Hôte SMTP</td>
                <td style="padding: 8px 0; font-weight: 500; font-size: 13px; text-align: right;">${smtpConfig.host}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 13px;">Port</td>
                <td style="padding: 8px 0; font-weight: 500; font-size: 13px; text-align: right;">${smtpConfig.port}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 13px;">SSL/TLS</td>
                <td style="padding: 8px 0; font-weight: 500; font-size: 13px; text-align: right;">${smtpConfig.secure ? "Activé" : "Désactivé"}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 13px;">Date du test</td>
                <td style="padding: 8px 0; font-weight: 500; font-size: 13px; text-align: right;">${dateStr}</td>
              </tr>
            </table>
          </div>
          <div style="padding: 14px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
            <p style="margin: 0; font-size: 11px; color: #94a3b8;">Crystal Report Sender - Test automatique</p>
          </div>
        </div>
      </body>
      </html>`,
    });

    return NextResponse.json({
      success: true,
      message: `Email de test envoyé avec succès à ${testEmail}.`,
    });
  } catch (error: unknown) {
    console.error("Test email error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Erreur inconnue.";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
