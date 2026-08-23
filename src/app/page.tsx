"use client";

import { useState, useCallback, useEffect } from "react";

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

interface HistoryEntry {
  id: string;
  date: string;
  reportName: string;
  recipients: string[];
  status: "sent" | "failed" | "pending";
  message?: string;
}

interface Toast {
  id: string;
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
}

// ==================== DEFAULT VALUES ====================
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
  // State
  const [reportPath, setReportPath] = useState("");
  const [reportName, setReportName] = useState("État Logistique - Tournées");
  const [parameters, setParameters] = useState<ReportParameter[]>(DEFAULT_PARAMS);
  const [newParamName, setNewParamName] = useState("");
  const [newParamType, setNewParamType] = useState<"text" | "date" | "number" | "select">("text");

  const [emailConfig, setEmailConfig] = useState<EmailConfig>({
    to: [""],
    cc: [],
    subject: "Rapport Crystal Report - {{reportName}} - {{date}}",
    body: "Bonjour,\n\nVeuillez trouver ci-joint le rapport \"{{reportName}}\" généré le {{date}}.\n\nCordialement,\nCrystal Report Sender",
  });

  const [smtpConfig, setSmtpConfig] = useState<SmtpConfig>(DEFAULT_SMTP);
  const [showSettings, setShowSettings] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [testEmail, setTestEmail] = useState("");

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState(0);
  const [activeTab, setActiveTab] = useState<"params" | "schedule">("params");

  // Schedule state
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("08:00");
  const [scheduleDays, setScheduleDays] = useState<string[]>(["lun", "mar", "mer", "jeu", "ven"]);

  // Load history from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("cr-sender-history");
    if (saved) setHistory(JSON.parse(saved));
    const savedSmtp = localStorage.getItem("cr-sender-smtp");
    if (savedSmtp) setSmtpConfig(JSON.parse(savedSmtp));
  }, []);

  // Save history
  useEffect(() => {
    localStorage.setItem("cr-sender-history", JSON.stringify(history));
  }, [history]);

  // ==================== TOAST ====================
  const addToast = useCallback((type: Toast["type"], title: string, message: string) => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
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
    const newParam: ReportParameter = {
      id: Date.now().toString(),
      name: newParamName,
      value: "",
      type: newParamType,
    };
    setParameters((prev) => [...prev, newParam]);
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

  // ==================== SMTP ====================
  const saveSmtpConfig = () => {
    localStorage.setItem("cr-sender-smtp", JSON.stringify(smtpConfig));
    setShowSettings(false);
    addToast("success", "Configuration SMTP sauvegardée", "Les paramètres ont été enregistrés.");
  };

  // ==================== SEND EMAIL ====================
  const handleSend = async () => {
    // Validations
    if (!reportPath.trim()) {
      addToast("error", "Fichier manquant", "Veuillez sélectionner un fichier de rapport Crystal Report.");
      return;
    }
    const validRecipients = emailConfig.to.filter((e) => e.trim());
    if (validRecipients.length === 0) {
      addToast("error", "Destinataire manquant", "Veuillez ajouter au moins un destinataire.");
      return;
    }
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      addToast("error", "Configuration SMTP incomplète", "Veuillez configurer les paramètres SMTP.");
      setShowSettings(true);
      return;
    }

    setIsSending(true);
    setSendProgress(0);

    // Simulate progress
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
            to: emailConfig.to.filter((e) => e.trim()),
            cc: emailConfig.cc.filter((e) => e.trim()),
          },
          smtpConfig,
        }),
      });

      clearInterval(progressInterval);
      setSendProgress(100);

      const data = await response.json();

      if (response.ok) {
        addToast("success", "Email envoyé avec succès!", `Le rapport a été envoyé à ${validRecipients.length} destinataire(s).`);
        const newEntry: HistoryEntry = {
          id: Date.now().toString(),
          date: new Date().toLocaleString("fr-FR"),
          reportName,
          recipients: validRecipients,
          status: "sent",
        };
        setHistory((prev) => [newEntry, ...prev]);
      } else {
        throw new Error(data.error || "Erreur lors de l'envoi");
      }
    } catch (error: unknown) {
      clearInterval(progressInterval);
      const errorMessage = error instanceof Error ? error.message : "Erreur inconnue";
      addToast("error", "Erreur d'envoi", errorMessage);
      const newEntry: HistoryEntry = {
        id: Date.now().toString(),
        date: new Date().toLocaleString("fr-FR"),
        reportName,
        recipients: emailConfig.to.filter((e) => e.trim()),
        status: "failed",
        message: errorMessage,
      };
      setHistory((prev) => [newEntry, ...prev]);
    } finally {
      setIsSending(false);
      setTimeout(() => setSendProgress(0), 1000);
    }
  };

  // ==================== TEST EMAIL ====================
  const handleTestEmail = async () => {
    if (!testEmail.trim()) {
      addToast("error", "Email manquant", "Veuillez saisir une adresse email de test.");
      return;
    }
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.password) {
      addToast("error", "Configuration SMTP incomplète", "Veuillez configurer les paramètres SMTP.");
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
        addToast("success", "Email de test envoyé", `Un email de test a été envoyé à ${testEmail}.`);
      } else {
        throw new Error(data.error || "Erreur d'envoi");
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Erreur inconnue";
      addToast("error", "Erreur", errorMessage);
    } finally {
      setIsSending(false);
      setShowTestModal(false);
      setTestEmail("");
    }
  };

  // ==================== CLEAR HISTORY ====================
  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem("cr-sender-history");
    addToast("info", "Historique effacé", "L'historique des envois a été supprimé.");
  };

  // ==================== FORMAT DATE FOR SUBJECT ====================
  const formatSubject = (template: string) => {
    return template
      .replace("{{reportName}}", reportName)
      .replace("{{date}}", new Date().toLocaleDateString("fr-FR"));
  };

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
          <div className="status-badge">
            <span className={`status-dot ${smtpConfig.host && smtpConfig.user ? "online" : "offline"}`} />
            <span>{smtpConfig.host && smtpConfig.user ? "SMTP Configuré" : "SMTP Non configuré"}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowSettings(true)} id="btn-settings">
            ⚙️ Paramètres SMTP
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowTestModal(true)} id="btn-test">
            🧪 Test Email
          </button>
        </div>
      </header>

      {/* ===== PROGRESS BAR ===== */}
      {sendProgress > 0 && (
        <div className="progress-bar" style={{ borderRadius: 0 }}>
          <div className="progress-fill" style={{ width: `${sendProgress}%` }} />
        </div>
      )}

      {/* ===== MAIN CONTENT ===== */}
      <main className="main-content">
        {/* ===== REPORT CONFIG CARD ===== */}
        <div className="card slide-up" id="report-config-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon params">📊</div>
              <span className="card-title">Configuration du Rapport</span>
            </div>
            <span className="card-badge">{parameters.length} paramètres</span>
          </div>
          <div className="card-body">
            {/* Tabs */}
            <div className="tabs">
              <button
                className={`tab ${activeTab === "params" ? "active" : ""}`}
                onClick={() => setActiveTab("params")}
                id="tab-params"
              >
                📋 Paramètres
              </button>
              <button
                className={`tab ${activeTab === "schedule" ? "active" : ""}`}
                onClick={() => setActiveTab("schedule")}
                id="tab-schedule"
              >
                🕐 Planification
              </button>
            </div>

            {activeTab === "params" && (
              <div className="fade-in">
                {/* Report Name */}
                <div className="form-group">
                  <label className="form-label">
                    📄 Nom du rapport <span className="required">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={reportName}
                    onChange={(e) => setReportName(e.target.value)}
                    placeholder="Nom du rapport Crystal Report"
                    id="input-report-name"
                  />
                </div>

                {/* Report File */}
                <div className="form-group">
                  <label className="form-label">
                    📁 Chemin du fichier (.rpt) <span className="required">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={reportPath}
                    onChange={(e) => setReportPath(e.target.value)}
                    placeholder="C:\Reports\MonRapport.rpt"
                    id="input-report-path"
                  />
                  <p className="form-help">
                    Chemin complet vers le fichier Crystal Report (.rpt) sur le serveur
                  </p>
                </div>

                <div className="divider" />

                {/* Parameters */}
                <div className="section-title">Paramètres du rapport</div>
                {parameters.map((param) => (
                  <div className="form-group" key={param.id}>
                    <label className="form-label">{param.name}</label>
                    <div className="recipient-item">
                      {param.type === "select" && param.options ? (
                        <select
                          className="form-select"
                          value={param.value}
                          onChange={(e) => updateParam(param.id, e.target.value)}
                        >
                          {param.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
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
                      <button
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => removeParam(param.id)}
                        title="Supprimer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}

                {/* Add parameter */}
                <div className="form-row" style={{ alignItems: "flex-end" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Nouveau paramètre</label>
                    <input
                      type="text"
                      className="form-input"
                      value={newParamName}
                      onChange={(e) => setNewParamName(e.target.value)}
                      placeholder="Nom du paramètre"
                      id="input-new-param"
                      onKeyDown={(e) => e.key === "Enter" && addParam()}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <select
                      className="form-select"
                      value={newParamType}
                      onChange={(e) => setNewParamType(e.target.value as "text" | "date" | "number" | "select")}
                      style={{ width: 110 }}
                    >
                      <option value="text">Texte</option>
                      <option value="date">Date</option>
                      <option value="number">Nombre</option>
                      <option value="select">Liste</option>
                    </select>
                    <button className="btn btn-ghost btn-sm" onClick={addParam} id="btn-add-param">
                      + Ajouter
                    </button>
                  </div>
                </div>

                {/* Active parameters chips */}
                {parameters.length > 0 && (
                  <div className="param-chips">
                    {parameters
                      .filter((p) => p.value)
                      .map((p) => (
                        <div className="param-chip" key={p.id}>
                          <span className="param-chip-label">{p.name}:</span>
                          <span className="param-chip-value">{p.value}</span>
                          <button className="param-chip-remove" onClick={() => removeParam(p.id)}>
                            ✕
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "schedule" && (
              <div className="fade-in">
                <div className="form-group">
                  <div className="toggle-group" onClick={() => setScheduleEnabled(!scheduleEnabled)}>
                    <div className={`toggle-track ${scheduleEnabled ? "active" : ""}`}>
                      <div className="toggle-thumb" />
                    </div>
                    <span className="toggle-label">
                      Activer l&apos;envoi automatique planifié
                    </span>
                  </div>
                </div>

                {scheduleEnabled && (
                  <>
                    <div className="form-group">
                      <label className="form-label">🕐 Heure d&apos;envoi</label>
                      <input
                        type="time"
                        className="form-input"
                        value={scheduleTime}
                        onChange={(e) => setScheduleTime(e.target.value)}
                        id="input-schedule-time"
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">📅 Jours d&apos;envoi</label>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((day) => (
                          <button
                            key={day}
                            className={`btn btn-sm ${scheduleDays.includes(day) ? "btn-primary" : "btn-ghost"}`}
                            onClick={() => toggleDay(day)}
                            style={{ textTransform: "capitalize", minWidth: 52 }}
                          >
                            {day}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="config-summary">
                      <div className="config-summary-row">
                        <span className="config-summary-label">Prochain envoi</span>
                        <span className="config-summary-value">
                          {scheduleDays.length > 0 ? `${scheduleDays[0].toUpperCase()} à ${scheduleTime}` : "Aucun jour sélectionné"}
                        </span>
                      </div>
                      <div className="config-summary-row">
                        <span className="config-summary-label">Fréquence</span>
                        <span className="config-summary-value">
                          {scheduleDays.length} jour(s) / semaine
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ===== EMAIL CONFIG CARD ===== */}
        <div className="card slide-up" style={{ animationDelay: "0.1s" }} id="email-config-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon email">📧</div>
              <span className="card-title">Configuration Email</span>
            </div>
            <span className="card-badge">
              {emailConfig.to.filter((e) => e.trim()).length} destinataire(s)
            </span>
          </div>
          <div className="card-body">
            {/* TO Recipients */}
            <div className="form-group">
              <label className="form-label">
                👤 Destinataires (À) <span className="required">*</span>
              </label>
              <div className="recipient-list">
                {emailConfig.to.map((email, index) => (
                  <div className="recipient-item" key={`to-${index}`}>
                    <input
                      type="email"
                      className="form-input"
                      value={email}
                      onChange={(e) => updateRecipient(index, e.target.value, "to")}
                      placeholder="adresse@example.com"
                      id={`input-to-${index}`}
                    />
                    {emailConfig.to.length > 1 && (
                      <button
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => removeRecipient(index, "to")}
                        title="Supprimer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button className="add-recipient-btn" onClick={() => addRecipient("to")} id="btn-add-to">
                + Ajouter un destinataire
              </button>
            </div>

            {/* CC Recipients */}
            <div className="form-group">
              <label className="form-label">👥 Copie (CC)</label>
              <div className="recipient-list">
                {emailConfig.cc.map((email, index) => (
                  <div className="recipient-item" key={`cc-${index}`}>
                    <input
                      type="email"
                      className="form-input"
                      value={email}
                      onChange={(e) => updateRecipient(index, e.target.value, "cc")}
                      placeholder="copie@example.com"
                      id={`input-cc-${index}`}
                    />
                    <button
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => removeRecipient(index, "cc")}
                      title="Supprimer"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <button className="add-recipient-btn" onClick={() => addRecipient("cc")} id="btn-add-cc">
                + Ajouter en copie
              </button>
            </div>

            <div className="divider" />

            {/* Subject */}
            <div className="form-group">
              <label className="form-label">📝 Objet de l&apos;email</label>
              <input
                type="text"
                className="form-input"
                value={emailConfig.subject}
                onChange={(e) => setEmailConfig((prev) => ({ ...prev, subject: e.target.value }))}
                placeholder="Objet de l'email"
                id="input-subject"
              />
              <p className="form-help">
                Variables disponibles: {"{{reportName}}"}, {"{{date}}"}
              </p>
            </div>

            {/* Preview subject */}
            <div className="config-summary" style={{ marginBottom: 20 }}>
              <div className="config-summary-row">
                <span className="config-summary-label">Aperçu objet</span>
                <span className="config-summary-value" style={{ fontSize: 12, maxWidth: "60%", textAlign: "right" }}>
                  {formatSubject(emailConfig.subject)}
                </span>
              </div>
            </div>

            {/* Body */}
            <div className="form-group">
              <label className="form-label">💬 Corps de l&apos;email</label>
              <textarea
                className="form-textarea"
                value={emailConfig.body}
                onChange={(e) => setEmailConfig((prev) => ({ ...prev, body: e.target.value }))}
                placeholder="Corps du message..."
                rows={6}
                id="input-body"
              />
              <p className="form-help">
                Variables: {"{{reportName}}"}, {"{{date}}"}. Le PDF sera automatiquement attaché.
              </p>
            </div>
          </div>
        </div>

        {/* ===== ACTION FOOTER ===== */}
        <div className="action-footer slide-up" style={{ animationDelay: "0.2s" }}>
          <div className="action-footer-info">
            <span>📊</span>
            <span>
              {reportName || "Aucun rapport"} •{" "}
              {emailConfig.to.filter((e) => e.trim()).length} destinataire(s) •{" "}
              {parameters.filter((p) => p.value).length} paramètre(s) défini(s)
            </span>
          </div>
          <div className="btn-group">
            <button className="btn btn-ghost" onClick={() => window.location.reload()} id="btn-reset">
              🔄 Réinitialiser
            </button>
            <button
              className="btn btn-primary btn-lg"
              onClick={handleSend}
              disabled={isSending}
              id="btn-send"
            >
              {isSending ? (
                <>
                  <div className="spinner" />
                  Envoi en cours...
                </>
              ) : (
                <>🚀 Générer PDF &amp; Envoyer</>
              )}
            </button>
          </div>
        </div>

        {/* ===== HISTORY SECTION ===== */}
        <div className="card history-section slide-up" style={{ animationDelay: "0.3s" }} id="history-card">
          <div className="card-header">
            <div className="card-header-title">
              <div className="card-icon history">📜</div>
              <span className="card-title">Historique des envois</span>
            </div>
            <div className="btn-group">
              <span className="card-badge">{history.length} envoi(s)</span>
              {history.length > 0 && (
                <button className="btn btn-ghost btn-sm" onClick={clearHistory} id="btn-clear-history">
                  🗑️ Effacer
                </button>
              )}
            </div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {history.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📭</div>
                <div className="empty-state-title">Aucun envoi</div>
                <div className="empty-state-text">
                  L&apos;historique des envois apparaîtra ici
                </div>
              </div>
            ) : (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Rapport</th>
                    <th>Destinataires</th>
                    <th>Statut</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{entry.date}</td>
                      <td>{entry.reportName}</td>
                      <td>
                        {entry.recipients.map((r, i) => (
                          <span key={i}>
                            {r}
                            {i < entry.recipients.length - 1 && ", "}
                          </span>
                        ))}
                      </td>
                      <td>
                        <span className={`history-status ${entry.status}`}>
                          <span className={`status-dot ${entry.status === "sent" ? "online" : entry.status === "failed" ? "offline" : "warning"}`} />
                          {entry.status === "sent"
                            ? "Envoyé"
                            : entry.status === "failed"
                            ? "Échoué"
                            : "En attente"}
                        </span>
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12 }}>
                        {entry.message || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>

      {/* ===== SMTP SETTINGS PANEL ===== */}
      {showSettings && (
        <>
          <div className="modal-overlay" onClick={() => setShowSettings(false)} />
          <div className="settings-panel">
            <div className="settings-panel-header">
              <h3 className="modal-title">⚙️ Configuration SMTP</h3>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowSettings(false)}>
                ✕
              </button>
            </div>
            <div className="settings-panel-body">
              <div className="section-title">Serveur SMTP</div>
              <div className="form-group">
                <label className="form-label">🌐 Hôte SMTP</label>
                <input
                  type="text"
                  className="form-input"
                  value={smtpConfig.host}
                  onChange={(e) => setSmtpConfig((prev) => ({ ...prev, host: e.target.value }))}
                  placeholder="smtp.gmail.com"
                  id="input-smtp-host"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">🔌 Port</label>
                  <input
                    type="number"
                    className="form-input"
                    value={smtpConfig.port}
                    onChange={(e) => setSmtpConfig((prev) => ({ ...prev, port: parseInt(e.target.value) || 587 }))}
                    id="input-smtp-port"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">🔒 SSL/TLS</label>
                  <div className="toggle-group" onClick={() => setSmtpConfig((prev) => ({ ...prev, secure: !prev.secure }))}>
                    <div className={`toggle-track ${smtpConfig.secure ? "active" : ""}`}>
                      <div className="toggle-thumb" />
                    </div>
                    <span className="toggle-label">{smtpConfig.secure ? "Activé" : "Désactivé"}</span>
                  </div>
                </div>
              </div>

              <div className="divider" />
              <div className="section-title">Authentification</div>

              <div className="form-group">
                <label className="form-label">👤 Utilisateur</label>
                <input
                  type="text"
                  className="form-input"
                  value={smtpConfig.user}
                  onChange={(e) => setSmtpConfig((prev) => ({ ...prev, user: e.target.value }))}
                  placeholder="votre@email.com"
                  id="input-smtp-user"
                />
              </div>
              <div className="form-group">
                <label className="form-label">🔑 Mot de passe</label>
                <input
                  type="password"
                  className="form-input"
                  value={smtpConfig.password}
                  onChange={(e) => setSmtpConfig((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="••••••••••"
                  id="input-smtp-password"
                />
                <p className="form-help">
                  Pour Gmail, utilisez un mot de passe d&apos;application
                </p>
              </div>

              <div className="divider" />
              <div className="section-title">Expéditeur</div>

              <div className="form-group">
                <label className="form-label">📛 Nom d&apos;expéditeur</label>
                <input
                  type="text"
                  className="form-input"
                  value={smtpConfig.fromName}
                  onChange={(e) => setSmtpConfig((prev) => ({ ...prev, fromName: e.target.value }))}
                  placeholder="Crystal Report Sender"
                  id="input-smtp-from-name"
                />
              </div>
              <div className="form-group">
                <label className="form-label">📧 Email d&apos;expéditeur</label>
                <input
                  type="email"
                  className="form-input"
                  value={smtpConfig.fromEmail}
                  onChange={(e) => setSmtpConfig((prev) => ({ ...prev, fromEmail: e.target.value }))}
                  placeholder="noreply@example.com"
                  id="input-smtp-from-email"
                />
              </div>

              {/* Quick presets */}
              <div className="divider" />
              <div className="section-title">Préréglages rapides</div>
              <div className="btn-group" style={{ flexWrap: "wrap" }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSmtpConfig((prev) => ({ ...prev, host: "smtp.gmail.com", port: 587, secure: false }))}
                >
                  Gmail
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSmtpConfig((prev) => ({ ...prev, host: "smtp.office365.com", port: 587, secure: false }))}
                >
                  Outlook 365
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSmtpConfig((prev) => ({ ...prev, host: "smtp.mail.yahoo.com", port: 465, secure: true }))}
                >
                  Yahoo
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSmtpConfig((prev) => ({ ...prev, host: "mail.ovh.net", port: 587, secure: false }))}
                >
                  OVH
                </button>
              </div>
            </div>
            <div className="settings-panel-footer">
              <button className="btn btn-ghost" onClick={() => setShowSettings(false)}>
                Annuler
              </button>
              <button className="btn btn-primary" onClick={saveSmtpConfig} id="btn-save-smtp">
                💾 Sauvegarder
              </button>
            </div>
          </div>
        </>
      )}

      {/* ===== TEST EMAIL MODAL ===== */}
      {showTestModal && (
        <div className="modal-overlay" onClick={() => setShowTestModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">🧪 Envoyer un email de test</h3>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowTestModal(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">📧 Adresse email de test</label>
                <input
                  type="email"
                  className="form-input"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="test@example.com"
                  id="input-test-email"
                  autoFocus
                  onKeyDown={(e) => e.key === "Enter" && handleTestEmail()}
                />
                <p className="form-help">
                  Un email de test sera envoyé pour vérifier la configuration SMTP
                </p>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowTestModal(false)}>
                Annuler
              </button>
              <button className="btn btn-accent" onClick={handleTestEmail} disabled={isSending} id="btn-send-test">
                {isSending ? (
                  <>
                    <div className="spinner" />
                    Envoi...
                  </>
                ) : (
                  "📤 Envoyer le test"
                )}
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
            <button className="toast-close" onClick={() => removeToast(toast.id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
