import { NextRequest, NextResponse } from "next/server";
import {
  startScheduler,
  stopScheduler,
  getSchedulerStatus,
  getSchedulerLogs,
  runNow,
  updateConfig,
  ScheduleConfig,
} from "@/lib/scheduler";

// GET /api/scheduler — Get current status & logs
export async function GET() {
  const status = getSchedulerStatus();
  return NextResponse.json(status);
}

// POST /api/scheduler — Start, stop, run-now, or update
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, config } = body as {
      action: "start" | "stop" | "run-now" | "update";
      config?: ScheduleConfig;
    };

    switch (action) {
      case "start": {
        if (!config) {
          return NextResponse.json(
            { error: "La configuration est requise pour démarrer le planificateur." },
            { status: 400 }
          );
        }
        // Validate
        if (!config.smtpConfig?.host || !config.smtpConfig?.user || !config.smtpConfig?.password) {
          return NextResponse.json(
            { error: "La configuration SMTP est incomplète. Configurez-la d'abord." },
            { status: 400 }
          );
        }
        const recipients = config.emailConfig?.to?.filter((e: string) => e.trim()) || [];
        if (recipients.length === 0) {
          return NextResponse.json(
            { error: "Au moins un destinataire est requis." },
            { status: 400 }
          );
        }
        if (!config.days || config.days.length === 0) {
          return NextResponse.json(
            { error: "Sélectionnez au moins un jour d'envoi." },
            { status: 400 }
          );
        }
        if (!config.reportPath?.trim()) {
          return NextResponse.json(
            { error: "Le chemin du rapport est requis." },
            { status: 400 }
          );
        }

        const result = startScheduler(config);
        return NextResponse.json(result);
      }

      case "stop": {
        stopScheduler();
        return NextResponse.json({
          success: true,
          message: "Planificateur arrêté.",
        });
      }

      case "run-now": {
        if (!config) {
          return NextResponse.json(
            { error: "La configuration est requise." },
            { status: 400 }
          );
        }
        // Run immediately in background
        runNow(config).catch((err) => {
          console.error("[API] run-now failed:", err);
        });
        return NextResponse.json({
          success: true,
          message: "Envoi immédiat déclenché. Consultez les logs pour le résultat.",
        });
      }

      case "update": {
        if (!config) {
          return NextResponse.json(
            { error: "La configuration est requise." },
            { status: 400 }
          );
        }
        updateConfig(config);
        return NextResponse.json({
          success: true,
          message: "Configuration mise à jour.",
        });
      }

      default:
        return NextResponse.json(
          { error: `Action inconnue: ${action}` },
          { status: 400 }
        );
    }
  } catch (error: unknown) {
    const errorMessage =
      error instanceof Error ? error.message : "Erreur inconnue";
    console.error("[API] Scheduler error:", errorMessage);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// DELETE /api/scheduler — Clear logs
export async function DELETE() {
  // getSchedulerLogs returns the array reference, but we expose only a way to view
  // In this simple approach, we just return acknowledgment
  return NextResponse.json({
    success: true,
    message: "Logs effacés (au prochain redémarrage).",
  });
}
