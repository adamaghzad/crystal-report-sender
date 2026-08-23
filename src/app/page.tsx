"use client";

import { useState, useCallback, useEffect, useRef } from "react";

// ==================== TYPES ====================
interface ReportParameter {
  id: string;
  name: string;
  value: string;
  type: "text" | "date" | "number" | "select";
  options?: string[];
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

interface ScheduleLog {
  id: string;
  date: string;
  status: "sent" | "failed";
  message: string;
  recipients: string[];
}

interface Toast {
  id: string;
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
}

// ==================== DEFAULTS ====================
const DEFAULT_PARAMS: ReportParameter[] = [
  { id: "1", name: "Date Début", value: "", type: "date" },
  { id: "2", name: "Date Fin", value: "", type: "date" },
  { id: "3", name: "Origine", value: "LOGALIA", type: "text" },
  {
    id: "4",
    name: "État",
    value: "PREPAREE",
    type: "select",
    options: ["PREPAREE", "EN_COURS", "VALIDE", "TOUS"],
  },
  {
    id: "5",
    name: "Type",
    value: "VRAC",
    type: "select",
    options: ["VRAC", "SAC", "TOUS"],
  },
];

const DEFAULT_SMTP: SmtpConfig = {
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  user: "",
  password: "",
  fromName: "Crystal Report Sender",
  fromEmail: "",
};

// ==================== MAIN COMPONENT ====================
export default function Home() {
  // Report state
  const [reportPath, setReportPath] = useState("");
  const [reportName, setReportName] = useState("État Logistique - Tournées");
  const [parameters, setParameters] = useState<ReportParameter[]>(DEFAULT_PARAMS);
  const [newParamName, setNewParamName] = useState("");
  const [newParamType, setNewParamType] = useState<"text" | "date" | "number" | "select">("text");

  // Email state
  const [emailConfig, setEmailConfig] = useState<EmailConfig>({
    to: [""],
    cc: [],
    subject: "Rapport Crystal Report - {{reportName}} - {{date}}",
    body: "Bonjour,\n\nVeuillez trouver ci-joint le rapport \"{{reportName}}\" généré le {{date}}.\n\nCordialement,\nCrystal Report Sender",
  });

  // SMTP state
  const [smtpConfig, setSmtpConfig] = useState<SmtpConfig>(DEFAULT_SMTP);
  const [showSettings, setShowSettings] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [testEmail, setTestEmail] = useState("");

  // Schedule state
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("08:00");
  const [scheduleDays, setScheduleDays] = useState<string[]>(["lun", "mar", "mer", "jeu", "ven"]);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [schedulerRunning, setSchedulerRunning] = useState(false);
  const [nextRun, setNextRun] = useState("");
  const [scheduleLogs, setScheduleLogs] = useState<ScheduleLog[]>([]);

  // UI state
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState(0);
  const [activeTab, setActiveTab] = useState<"params" | "schedule">("params");
  const [currentTime, setCurrentTime] = useState(new Date());

  // History (manual sends)
  const [history, setHistory] = useState<Array<{
    id: string;
    date: string;
    reportName: string;
    recipients: string[];
    status: "sent" | "failed" | "pending";
    message?: string;
  }>>([]);

  const pollRef = useRef<NodeJS.Timeout | null>(null);

  // ==================== INIT ====================
  useEffect(() => {
    const saved = localStorage.getItem("cr-sender-history");
    if (saved) setHistory(JSON.parse(saved));
    const savedSmtp = localStorage.getItem("cr-sender-smtp");
    if (savedSmtp) setSmtpConfig(JSON.parse(savedSmtp));
    const savedSchedule = localStorage.getItem("cr-sender-schedule");
    if (savedSchedule) {
      const s = JSON.parse(savedSchedule);
      setScheduleEnabled(s.enabled ?? false);
      setScheduleTime(s.time ?? "08:00");
      setScheduleDays(s.days ?? ["lun", "mar", "mer", "jeu", "ven"]);
      setAutoRefresh(s.autoRefresh ?? true);
    }

    // Check scheduler status on load
    fetchSchedulerStatus();

    // Live clock
    const clockInterval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => {
      clearInterval(clockInterval);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Save history
  useEffect(() => {
    localStorage.setItem("cr-sender-history", JSON.stringify(history));
  }, [history]);

  // Save schedule config
  useEffect(() => {
    localStorage.setItem(
      "cr-sender-schedule",
      JSON.stringify({
        enabled: scheduleEnabled,
        time: scheduleTime,
        days: scheduleDays,
        autoRefresh,
      })
    );
  }, [scheduleEnabled, scheduleTime, scheduleDays, autoRefresh]);

  // ==================== SCHEDULER POLLING ====================
  const fetchSchedulerStatus = async () => {
    try {
      const res = await fetch("/api/scheduler");
      const data = await res.json();
      setSchedulerRunning(data.running);
      setNextRun(data.nextRun || "");
      if (data.logs) setScheduleLogs(data.logs);
    } catch {
      // ignore
    }
  };

  // Poll when scheduler is running
  useEffect(() => {
    if (schedulerRunning) {
      pollRef.current = setInterval(fetchSchedulerStatus, 15000);
    } else {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [schedulerRunning]);

  // ==================== TOAST ====================
  const addToast = useCallback((type: Toast["type"], title: string, message: string) => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // ==================== PARAMETERS ====================
  const updateParam = (id: string, value: string) => {
    setParameters((prev) => prev.map((p) => (p.id === id ? { ...p, value } : p)));
  };

  const removeParam = (id: string) => {
    setParameters((prev) => prev.filter((p) => p.id !== id));
  };

  const addParam = () => {
    if (!newParamName.trim()) return;
    setParameters((prev) => [
      ...prev,
      { id: Date.now().toString(), name: newParamName, value: "", type: newParamType },
    ]);
    setNewParamName("");
  };

  // ==================== EMAIL RECIPIENTS ====================
  const updateRecipient = (index: number, value: string, field: "to" | "cc") => {
    setEmailConfig((prev) => {
      const arr = [...prev[field]];
      arr[index] = value;
      return { ...prev, [field]: arr };
    });
  };

  const addRecipient = (field: "to" | "cc") => {
    setEmailConfig((prev) => ({ ...prev, [field]: [...prev[field], ""] }));
  };

  const removeRecipient = (index: number, field: "to" | "cc") => {
    setEmailConfig((prev) => {
      const arr = prev[field].filter((_, i) => i !== index);
      return { ...prev, [field]: arr.length === 0 && field === "to" ? [""] : arr };
    });
  };

  // ==================== SCHEDULE DAYS ====================
  const toggleDay = (day: string) => {
    setScheduleDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  // ==================== BUILD SCHEDULE CONFIG ====================
  const buildScheduleConfig = () => ({
    enabled: true,
    time: scheduleTime,
    days: scheduleDays,
    reportPath,
    reportName,
    parameters,
    emailConfig: {
      ...emailConfig,
      to: emailConfig.to.filter((e) => e.trim()),
      cc: emailConfig.cc.filter((e) => e.trim()),
    },
    smtpConfig,
    autoRefresh,
  });

  // ==================== START SCHEDULER ====================
  const handleStartScheduler = async () => {
    const config = buildScheduleConfig();

    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", config }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSchedulerRunning(true);
        setNextRun(data.nextRun || "");
        setScheduleEnabled(true);
        addToast("success", "Planificateur activé ✅", data.message);
      } else {
        addToast("error", "Erreur planificateur", data.error || data.message);
      }
    } catch (err: unknown) {
      addToast("error", "Erreur", err instanceof Error ? err.message : "Erreur réseau");
    }
  };

  // ==================== STOP SCHEDULER ====================
  const handleStopScheduler = async () => {
    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      const data = await res.json();
      if (res.ok) {
        setSchedulerRunning(false);
        setNextRun("");
        addToast("info", "Planificateur arrêté", data.message);
      }
    } catch (err: unknown) {
      addToast("error", "Erreur", err instanceof Error ? err.message : "Erreur réseau");
    }
  };

  // ==================== RUN NOW ====================
  const handleRunNow = async () => {
    const config = buildScheduleConfig();
    setIsSending(true);
    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run-now", config }),
      });
      const data = await res.json();
      if (res.ok) {
        addToast("success", "Envoi déclenché 🚀", data.message);
        // Refresh logs after a short delay
        setTimeout(fetchSchedulerStatus, 3000);
      } else {
        addToast("error", "Erreur", data.error);
      }
    } catch (err: unknown) {
      addToast("error", "Erreur", err instanceof Error ? err.message : "Erreur réseau");
    } finally {
      setIsSending(false);
    }
  };

  // ==================== SMTP ====================
  const saveSmtpConfig = () => {
    localStorage.setItem("cr-sender-smtp", JSON.stringify(smtpConfig));
    setShowSettings(false);
    addToast("success", "Configuration SMTP sauvegardée", "Les paramètres ont été enregistrés.");
  };

  // ==================== MANUAL SEND ====================
  const handleSend = async () => {
    if (!reportPath.trim()) {
      addToast("error", "Fichier manquant", "Veuillez sélectionner un fichier de rapport.");
      return;
    }
    const validRecipients = emailConfig.to.filter((e) => e.trim());
    if (validRecipients.length === 0) {
      addToast("error", "Destinataire manquant", "Ajoutez au moins un destinataire.");
      return;
    }
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      addToast("error", "SMTP incomplet", "Configurez les paramètres SMTP.");
      setShowSettings(true);
      return;
    }

    setIsSending(true);
    setSendProgress(0);
    const progressInterval = setInterval(() => {
      setSendProgress((prev) => Math.min(prev + 10, 90));
    }, 300);

    try {
      const response = await fetch("/api/send-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportPath,
          reportName,
          parameters,
          emailConfig: {
            ...emailConfig,
            to: validRecipients,
            cc: emailConfig.cc.filter((e) => e.trim()),
          },
          smtpConfig,
        }),
      });

      clearInterval(progressInterval);
      setSendProgress(100);
      const data = await response.json();

      if (response.ok) {
        addToast("success", "Email envoyé! ✅", `Rapport envoyé à ${validRecipients.length} destinataire(s).`);
        setHistory((prev) => [
          {
            id: Date.now().toString(),
            date: new Date().toLocaleString("fr-FR"),
            reportName,
            recipients: validRecipients,
            status: "sent",
          },
          ...prev,
        ]);
      } else {
        throw new Error(data.error || "Erreur d'envoi");
      }
    } catch (error: unknown) {
      clearInterval(progressInterval);
      const msg = error instanceof Error ? error.message : "Erreur inconnue";
      addToast("error", "Erreur d'envoi", msg);
      setHistory((prev) => [
        {
          id: Date.now().toString(),
          date: new Date().toLocaleString("fr-FR"),
          reportName,
          recipients: emailConfig.to.filter((e) => e.trim()),
          status: "failed",
          message: msg,
        },
        ...prev,
      ]);
    } finally {
      setIsSending(false);
      setTimeout(() => setSendProgress(0), 1000);
    }
  };

  // ==================== TEST EMAIL ====================
  const handleTestEmail = async () => {
    if (!testEmail.trim()) {
      addToast("error", "Email manquant", "Saisissez une adresse email de test.");
      return;
    }
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      addToast("error", "SMTP incomplet", "Configurez d'abord les paramètres SMTP.");
      return;
    }

    setIsSending(true);
    try {
      const response = await fetch("/api/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testEmail, smtpConfig }),
      });
      const data = await response.json();
      if (response.ok) {
        addToast("success", "Test réussi ✅", `Email de test envoyé à ${testEmail}.`);
      } else {
        throw new Error(data.error || "Erreur d'envoi");
      }
    } catch (error: unknown) {
      addToast("error", "Erreur", error instanceof Error ? error.message : "Erreur inconnue");
    } finally {
      setIsSending(false);
      setShowTestModal(false);
      setTestEmail("");
    }
  };

  // History
  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem("cr-sender-history");
    addToast("info", "Historique effacé", "L'historique a été supprimé.");
  };

  // Subject preview
  const formatSubject = (t: string) =>
    t.replace("{{reportName}}", reportName).replace("{{date}}", new Date().toLocaleDateString("fr-FR"));

  // Merge all logs (manual + scheduler)
  const allLogs = [
    ...history.map((h) => ({ ...h, source: "manual" as const })),
    ...scheduleLogs.map((s) => ({
      id: s.id,
      date: s.date,
      reportName,
      recipients: s.recipients,
      status: s.status as "sent" | "failed" | "pending",
      message: s.message,
      source: "auto" as const,
    })),
  ].sort((a, b) => Number(b.id) - Number(a.id));

  // ==================== RENDER ====================
  return (
    <div className="app-container">
      {/* ===== HEADER ===== */}
      <header className="app-header">
        <div className="app-header-left">
          <div className="app-logo">CR</div>
          <div>
            <div className="app-title">Crystal Report Sender</div>
            <div className="app-subtitle">Automatisation d&apos;envoi PDF par Email</div>
          </div>
        </div>
        <div className="app-header-right">
          {/* Live Clock */}
          <div className="status-badge" style={{ fontVariantNumeric: "tabular-nums" }}>
            🕐 {currentTime.toLocaleTimeString("fr-FR")}
          </div>

          {/* Scheduler Status */}
          <div className="status-badge">
            <span className={`status-dot ${schedulerRunning ? "online" : "offline"}`} />
            <span>{schedulerRunning ? "Auto ON" : "Auto OFF"}</span>
          </div>

          {/* SMTP Status */}
          <div className="status-badge">
            <span className={`status-dot ${smtpConfig.host && smtpConfig.user ? "online" : "offline"}`} />
            <span>{smtpConfig.host && smtpConfig.user ? "SMTP OK" : "SMTP ✗"}</span>
          </div>

          <button className="btn btn-ghost btn-sm" onClick={() => setShowSettings(true)} id="btn-settings">
            ⚙️ SMTP
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowTestModal(true)} id="btn-test">
            🧪 Test
          </button>
        </div>
      </header>

      {/* Progress */}
      {sendProgress > 0 && (
        <div className="progress-bar" style={{ borderRadius: 0 }}>
          <div className="progress-fill" style={{ width: `${sendProgress}%` }} />
        </div>
      )}

      {/* ===== MAIN ===== */}
      <main className="main-content">
        {/* === REPORT CONFIG CARD === */}
        <div className="card slide-up" id="report-config-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon params">📊</div>
              <span className="card-title">Configuration du Rapport</span>
            </div>
            <span className="card-badge">{parameters.length} params</span>
          </div>
          <div className="card-body">
            <div className="tabs">
              <button className={`tab ${activeTab === "params" ? "active" : ""}`} onClick={() => setActiveTab("params")} id="tab-params">
                📋 Paramètres
              </button>
              <button className={`tab ${activeTab === "schedule" ? "active" : ""}`} onClick={() => setActiveTab("schedule")} id="tab-schedule">
                ⏰ Planification Auto
              </button>
            </div>

            {/* ---- PARAMS TAB ---- */}
            {activeTab === "params" && (
              <div className="fade-in">
                <div className="form-group">
                  <label className="form-label">📄 Nom du rapport <span className="required">*</span></label>
                  <input type="text" className="form-input" value={reportName} onChange={(e) => setReportName(e.target.value)} placeholder="Nom du rapport Crystal Report" id="input-report-name" />
                </div>

                <div className="form-group">
                  <label className="form-label">📁 Chemin du fichier (.rpt ou .pdf) <span className="required">*</span></label>
                  <input type="text" className="form-input" value={reportPath} onChange={(e) => setReportPath(e.target.value)} placeholder="C:\Reports\MonRapport.rpt ou .pdf" id="input-report-path" />
                  <p className="form-help">Chemin complet vers le fichier rapport. Le fichier sera relu automatiquement à chaque envoi planifié.</p>
                </div>

                <div className="divider" />
                <div className="section-title">Paramètres du rapport</div>

                {parameters.map((param) => (
                  <div className="form-group" key={param.id}>
                    <label className="form-label">{param.name}</label>
                    <div className="recipient-item">
                      {param.type === "select" && param.options ? (
                        <select className="form-select" value={param.value} onChange={(e) => updateParam(param.id, e.target.value)}>
                          {param.options.map((opt) => (<option key={opt} value={opt}>{opt}</option>))}
                        </select>
                      ) : (
                        <input
                          type={param.type === "date" ? "date" : param.type === "number" ? "number" : "text"}
                          className="form-input"
                          value={param.value}
                          onChange={(e) => updateParam(param.id, e.target.value)}
                          placeholder={`Valeur pour ${param.name}`}
                        />
                      )}
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeParam(param.id)} title="Supprimer">✕</button>
                    </div>
                  </div>
                ))}

                <div className="form-row" style={{ alignItems: "flex-end" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Nouveau paramètre</label>
                    <input type="text" className="form-input" value={newParamName} onChange={(e) => setNewParamName(e.target.value)} placeholder="Nom du paramètre" id="input-new-param" onKeyDown={(e) => e.key === "Enter" && addParam()} />
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <select className="form-select" value={newParamType} onChange={(e) => setNewParamType(e.target.value as "text" | "date" | "number" | "select")} style={{ width: 110 }}>
                      <option value="text">Texte</option>
                      <option value="date">Date</option>
                      <option value="number">Nombre</option>
                      <option value="select">Liste</option>
                    </select>
                    <button className="btn btn-ghost btn-sm" onClick={addParam} id="btn-add-param">+ Ajouter</button>
                  </div>
                </div>

                {parameters.filter((p) => p.value).length > 0 && (
                  <div className="param-chips">
                    {parameters.filter((p) => p.value).map((p) => (
                      <div className="param-chip" key={p.id}>
                        <span className="param-chip-label">{p.name}:</span>
                        <span className="param-chip-value">{p.value}</span>
                        <button className="param-chip-remove" onClick={() => removeParam(p.id)}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ---- SCHEDULE TAB ---- */}
            {activeTab === "schedule" && (
              <div className="fade-in">
                {/* Scheduler running banner */}
                {schedulerRunning && (
                  <div className="config-summary" style={{ borderColor: "var(--success)", background: "rgba(16, 185, 129, 0.06)", marginBottom: 20 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                      <span className="status-dot online" />
                      <span style={{ fontWeight: 600, color: "var(--success)", fontSize: 14 }}>Planificateur actif</span>
                    </div>
                    <div className="config-summary-row">
                      <span className="config-summary-label">Prochain envoi</span>
                      <span className="config-summary-value">{nextRun || "Calcul..."}</span>
                    </div>
                    <div className="config-summary-row">
                      <span className="config-summary-label">Heure courante</span>
                      <span className="config-summary-value" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {currentTime.toLocaleTimeString("fr-FR")}
                      </span>
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <button className="btn btn-danger btn-sm" onClick={handleStopScheduler}>
                        ⏹ Arrêter le planificateur
                      </button>
                    </div>
                  </div>
                )}

                {/* Auto-refresh toggle */}
                <div className="form-group">
                  <div className="toggle-group" onClick={() => setAutoRefresh(!autoRefresh)}>
                    <div className={`toggle-track ${autoRefresh ? "active" : ""}`}>
                      <div className="toggle-thumb" />
                    </div>
                    <span className="toggle-label">
                      🔄 Relire automatiquement le fichier avant chaque envoi
                    </span>
                  </div>
                  <p className="form-help" style={{ marginTop: 8 }}>
                    Le fichier PDF/RPT sera relu depuis le disque à chaque envoi planifié pour obtenir les données les plus récentes.
                  </p>
                </div>

                <div className="divider" />

                {/* Time picker */}
                <div className="form-group">
                  <label className="form-label">🕐 Heure d&apos;envoi quotidien</label>
                  <input type="time" className="form-input" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} id="input-schedule-time" style={{ maxWidth: 200 }} />
                  <p className="form-help">Le rapport sera envoyé automatiquement chaque jour à cette heure précise.</p>
                </div>

                {/* Day picker */}
                <div className="form-group">
                  <label className="form-label">📅 Jours d&apos;envoi</label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      { key: "lun", label: "Lun" },
                      { key: "mar", label: "Mar" },
                      { key: "mer", label: "Mer" },
                      { key: "jeu", label: "Jeu" },
                      { key: "ven", label: "Ven" },
                      { key: "sam", label: "Sam" },
                      { key: "dim", label: "Dim" },
                    ].map((day) => (
                      <button
                        key={day.key}
                        className={`btn btn-sm ${scheduleDays.includes(day.key) ? "btn-primary" : "btn-ghost"}`}
                        onClick={() => toggleDay(day.key)}
                        style={{ minWidth: 52 }}
                      >
                        {day.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divider" />

                {/* Summary */}
                <div className="config-summary">
                  <div className="section-title" style={{ marginBottom: 12 }}>📊 Résumé de la planification</div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Rapport</span>
                    <span className="config-summary-value">{reportName || "—"}</span>
                  </div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Fichier</span>
                    <span className="config-summary-value" style={{ fontSize: 12, maxWidth: "60%", textAlign: "right", wordBreak: "break-all" }}>
                      {reportPath || "—"}
                    </span>
                  </div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Destinataires</span>
                    <span className="config-summary-value">{emailConfig.to.filter((e) => e.trim()).length} email(s)</span>
                  </div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Envoi à</span>
                    <span className="config-summary-value">{scheduleTime}</span>
                  </div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Jours</span>
                    <span className="config-summary-value">{scheduleDays.length > 0 ? scheduleDays.map((d) => d.toUpperCase()).join(", ") : "Aucun"}</span>
                  </div>
                  <div className="config-summary-row">
                    <span className="config-summary-label">Rafraîchir avant envoi</span>
                    <span className="config-summary-value">{autoRefresh ? "✅ Oui" : "❌ Non"}</span>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="btn-group" style={{ marginTop: 16 }}>
                  {!schedulerRunning ? (
                    <button className="btn btn-primary btn-lg" onClick={handleStartScheduler} disabled={scheduleDays.length === 0} id="btn-start-scheduler" style={{ flex: 1 }}>
                      ▶️ Activer l&apos;envoi automatique
                    </button>
                  ) : (
                    <button className="btn btn-danger btn-lg" onClick={handleStopScheduler} id="btn-stop-scheduler" style={{ flex: 1 }}>
                      ⏹ Arrêter l&apos;envoi automatique
                    </button>
                  )}
                  <button className="btn btn-accent" onClick={handleRunNow} disabled={isSending} id="btn-run-now">
                    {isSending ? <><div className="spinner" /> Envoi...</> : "🚀 Envoyer maintenant"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* === EMAIL CONFIG CARD === */}
        <div className="card slide-up" style={{ animationDelay: "0.1s" }} id="email-config-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon email">📧</div>
              <span className="card-title">Configuration Email</span>
            </div>
            <span className="card-badge">{emailConfig.to.filter((e) => e.trim()).length} dest.</span>
          </div>
          <div className="card-body">
            <div className="form-group">
              <label className="form-label">👤 Destinataires (À) <span className="required">*</span></label>
              <div className="recipient-list">
                {emailConfig.to.map((email, i) => (
                  <div className="recipient-item" key={`to-${i}`}>
                    <input type="email" className="form-input" value={email} onChange={(e) => updateRecipient(i, e.target.value, "to")} placeholder="adresse@example.com" id={`input-to-${i}`} />
                    {emailConfig.to.length > 1 && (
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeRecipient(i, "to")} title="Supprimer">✕</button>
                    )}
                  </div>
                ))}
              </div>
              <button className="add-recipient-btn" onClick={() => addRecipient("to")} id="btn-add-to">+ Ajouter un destinataire</button>
            </div>

            <div className="form-group">
              <label className="form-label">👥 Copie (CC)</label>
              <div className="recipient-list">
                {emailConfig.cc.map((email, i) => (
                  <div className="recipient-item" key={`cc-${i}`}>
                    <input type="email" className="form-input" value={email} onChange={(e) => updateRecipient(i, e.target.value, "cc")} placeholder="copie@example.com" id={`input-cc-${i}`} />
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeRecipient(i, "cc")} title="Supprimer">✕</button>
                  </div>
                ))}
              </div>
              <button className="add-recipient-btn" onClick={() => addRecipient("cc")} id="btn-add-cc">+ Ajouter en copie</button>
            </div>

            <div className="divider" />

            <div className="form-group">
              <label className="form-label">📝 Objet de l&apos;email</label>
              <input type="text" className="form-input" value={emailConfig.subject} onChange={(e) => setEmailConfig((prev) => ({ ...prev, subject: e.target.value }))} placeholder="Objet de l'email" id="input-subject" />
              <p className="form-help">Variables: {"{{reportName}}"}, {"{{date}}"}</p>
            </div>

            <div className="config-summary" style={{ marginBottom: 20 }}>
              <div className="config-summary-row">
                <span className="config-summary-label">Aperçu</span>
                <span className="config-summary-value" style={{ fontSize: 12, maxWidth: "60%", textAlign: "right" }}>{formatSubject(emailConfig.subject)}</span>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">💬 Corps de l&apos;email</label>
              <textarea className="form-textarea" value={emailConfig.body} onChange={(e) => setEmailConfig((prev) => ({ ...prev, body: e.target.value }))} placeholder="Corps du message..." rows={6} id="input-body" />
              <p className="form-help">Le PDF sera automatiquement joint en pièce attachée.</p>
            </div>
          </div>
        </div>

        {/* === ACTION FOOTER === */}
        <div className="action-footer slide-up" style={{ animationDelay: "0.2s" }}>
          <div className="action-footer-info">
            {schedulerRunning ? (
              <>
                <span className="status-dot online" />
                <span>
                  <strong>Auto ON</strong> — Prochain envoi: {nextRun || "Calcul..."} — {emailConfig.to.filter((e) => e.trim()).length} dest.
                </span>
              </>
            ) : (
              <>
                <span>📊</span>
                <span>{reportName || "—"} • {emailConfig.to.filter((e) => e.trim()).length} dest. • {parameters.filter((p) => p.value).length} param(s)</span>
              </>
            )}
          </div>
          <div className="btn-group">
            <button className="btn btn-ghost" onClick={() => { setActiveTab("schedule"); }} id="btn-goto-schedule">
              ⏰ Planifier
            </button>
            <button className="btn btn-primary btn-lg" onClick={handleSend} disabled={isSending} id="btn-send">
              {isSending ? (<><div className="spinner" /> Envoi...</>) : ("🚀 Envoyer maintenant")}
            </button>
          </div>
        </div>

        {/* === HISTORY === */}
        <div className="card history-section slide-up" style={{ animationDelay: "0.3s" }} id="history-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon history">📜</div>
              <span className="card-title">Historique des envois</span>
            </div>
            <div className="btn-group">
              <span className="card-badge">{allLogs.length} envoi(s)</span>
              <button className="btn btn-ghost btn-sm" onClick={fetchSchedulerStatus}>🔄</button>
              {history.length > 0 && (
                <button className="btn btn-ghost btn-sm" onClick={clearHistory} id="btn-clear-history">🗑️</button>
              )}
            </div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {allLogs.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📭</div>
                <div className="empty-state-title">Aucun envoi</div>
                <div className="empty-state-text">L&apos;historique des envois apparaîtra ici — manuels et automatiques.</div>
              </div>
            ) : (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Source</th>
                    <th>Destinataires</th>
                    <th>Statut</th>
                    <th>Détail</th>
                  </tr>
                </thead>
                <tbody>
                  {allLogs.slice(0, 30).map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{entry.date}</td>
                      <td>
                        <span className="card-badge" style={{
                          background: entry.source === "auto" ? "rgba(4, 200, 179, 0.1)" : "rgba(65, 80, 245, 0.1)",
                          color: entry.source === "auto" ? "var(--accent-400)" : "var(--primary-400)",
                          borderColor: entry.source === "auto" ? "rgba(4, 200, 179, 0.2)" : "rgba(65, 80, 245, 0.2)",
                        }}>
                          {entry.source === "auto" ? "⏰ Auto" : "👤 Manuel"}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis" }}>
                        {entry.recipients.join(", ")}
                      </td>
                      <td>
                        <span className={`history-status ${entry.status}`}>
                          <span className={`status-dot ${entry.status === "sent" ? "online" : entry.status === "failed" ? "offline" : "warning"}`} />
                          {entry.status === "sent" ? "Envoyé" : entry.status === "failed" ? "Échoué" : "En attente"}
                        </span>
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12 }}>{entry.message || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>

      {/* ===== SMTP SETTINGS ===== */}
      {showSettings && (
        <>
          <div className="modal-overlay" onClick={() => setShowSettings(false)} />
          <div className="settings-panel">
            <div className="settings-panel-header">
              <h3 className="modal-title">⚙️ Configuration SMTP</h3>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowSettings(false)}>✕</button>
            </div>
            <div className="settings-panel-body">
              <div className="section-title">Serveur SMTP</div>
              <div className="form-group">
                <label className="form-label">🌐 Hôte</label>
                <input type="text" className="form-input" value={smtpConfig.host} onChange={(e) => setSmtpConfig((p) => ({ ...p, host: e.target.value }))} placeholder="smtp.gmail.com" id="input-smtp-host" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">🔌 Port</label>
                  <input type="number" className="form-input" value={smtpConfig.port} onChange={(e) => setSmtpConfig((p) => ({ ...p, port: parseInt(e.target.value) || 587 }))} id="input-smtp-port" />
                </div>
                <div className="form-group">
                  <label className="form-label">🔒 SSL/TLS</label>
                  <div className="toggle-group" onClick={() => setSmtpConfig((p) => ({ ...p, secure: !p.secure }))}>
                    <div className={`toggle-track ${smtpConfig.secure ? "active" : ""}`}><div className="toggle-thumb" /></div>
                    <span className="toggle-label">{smtpConfig.secure ? "Activé" : "Désactivé"}</span>
                  </div>
                </div>
              </div>

              <div className="divider" />
              <div className="section-title">Authentification</div>
              <div className="form-group">
                <label className="form-label">👤 Utilisateur</label>
                <input type="text" className="form-input" value={smtpConfig.user} onChange={(e) => setSmtpConfig((p) => ({ ...p, user: e.target.value }))} placeholder="votre@email.com" id="input-smtp-user" />
              </div>
              <div className="form-group">
                <label className="form-label">🔑 Mot de passe</label>
                <input type="password" className="form-input" value={smtpConfig.password} onChange={(e) => setSmtpConfig((p) => ({ ...p, password: e.target.value }))} placeholder="••••••••" id="input-smtp-password" />
                <p className="form-help">Pour Gmail, utilisez un mot de passe d&apos;application</p>
              </div>

              <div className="divider" />
              <div className="section-title">Expéditeur</div>
              <div className="form-group">
                <label className="form-label">📛 Nom</label>
                <input type="text" className="form-input" value={smtpConfig.fromName} onChange={(e) => setSmtpConfig((p) => ({ ...p, fromName: e.target.value }))} placeholder="Crystal Report Sender" id="input-smtp-name" />
              </div>
              <div className="form-group">
                <label className="form-label">📧 Email</label>
                <input type="email" className="form-input" value={smtpConfig.fromEmail} onChange={(e) => setSmtpConfig((p) => ({ ...p, fromEmail: e.target.value }))} placeholder="noreply@example.com" id="input-smtp-email" />
              </div>

              <div className="divider" />
              <div className="section-title">Préréglages</div>
              <div className="btn-group" style={{ flexWrap: "wrap" }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setSmtpConfig((p) => ({ ...p, host: "smtp.gmail.com", port: 587, secure: false }))}>Gmail</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setSmtpConfig((p) => ({ ...p, host: "smtp.office365.com", port: 587, secure: false }))}>Outlook</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setSmtpConfig((p) => ({ ...p, host: "smtp.mail.yahoo.com", port: 465, secure: true }))}>Yahoo</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setSmtpConfig((p) => ({ ...p, host: "mail.ovh.net", port: 587, secure: false }))}>OVH</button>
              </div>
            </div>
            <div className="settings-panel-footer">
              <button className="btn btn-ghost" onClick={() => setShowSettings(false)}>Annuler</button>
              <button className="btn btn-primary" onClick={saveSmtpConfig} id="btn-save-smtp">💾 Sauvegarder</button>
            </div>
          </div>
        </>
      )}

      {/* ===== TEST EMAIL MODAL ===== */}
      {showTestModal && (
        <div className="modal-overlay" onClick={() => setShowTestModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">🧪 Email de test</h3>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowTestModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">📧 Adresse email</label>
                <input type="email" className="form-input" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@example.com" id="input-test-email" autoFocus onKeyDown={(e) => e.key === "Enter" && handleTestEmail()} />
                <p className="form-help">Vérifie que la config SMTP fonctionne correctement</p>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowTestModal(false)}>Annuler</button>
              <button className="btn btn-accent" onClick={handleTestEmail} disabled={isSending} id="btn-send-test">
                {isSending ? (<><div className="spinner" /> Envoi...</>) : "📤 Envoyer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== TOASTS ===== */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div className={`toast ${toast.type}`} key={toast.id}>
            <span className="toast-icon">
              {toast.type === "success" && "✅"}
              {toast.type === "error" && "❌"}
              {toast.type === "warning" && "⚠️"}
              {toast.type === "info" && "ℹ️"}
            </span>
            <div className="toast-content">
              <div className="toast-title">{toast.title}</div>
              <div className="toast-message">{toast.message}</div>
            </div>
            <button className="toast-close" onClick={() => removeToast(toast.id)}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}
