
import { useEffect, useRef, useState, useCallback } from "react";
import axios from "axios";
import {
  Shield, ShieldCheck, UploadCloud, FileText, FileSearch,
  AlertTriangle, CheckCircle2, Download, Loader2, X,
  RotateCcw, LockKeyhole, ChevronDown, LayoutDashboard,
  History, Settings, Info, Sun, Moon, User, LogOut,
  Menu, RefreshCw, Trash2, Eye, Clock3, Database,
  Code2, Mail, Bell, Palette, ExternalLink, MousePointer2
} from "lucide-react";
import ManualRedactionStudio from "./ManualRedactionStudio";
import "./App.css";

const API = "/api";

const NAV_ITEMS = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Scan Document", icon: FileSearch },
  { name: "Manual Redaction", icon: MousePointer2 },
  { name: "History", icon: History },
  { name: "Settings", icon: Settings },
  { name: "About", icon: Info }
];

function getErrorMessage(error) {
  if (error.response?.data instanceof Blob) {
    return "The server returned an error while processing your request. Check the backend terminal.";
  }

  return (
    error.response?.data?.message ||
    error.response?.data?.error ||
    error.message ||
    "Something went wrong."
  );
}

function App() {
  const fileInput = useRef(null);

  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);
  const [redacting, setRedacting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloadReady, setDownloadReady] = useState(false);

  const [activeTab, setActiveTab] = useState("Dashboard");
  const [history, setHistory] = useState([]);
  const [summary, setSummary] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("privacyshield-theme") !== "light"
  );

  const [notifications, setNotifications] = useState(
    () => localStorage.getItem("privacyshield-notifications") !== "off"
  );

  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const items = result?.items || [];
  const categoryCounts = result?.categoryCounts || {};
  const risk = result?.risk;
  const score = risk?.score ?? 0;

  const notify = (message) => {
    if (notifications) setNotice(message);
  };

  // Save theme preference.
  useEffect(() => {
    localStorage.setItem(
      "privacyshield-theme",
      darkMode ? "dark" : "light"
    );
  }, [darkMode]);

  // Save notification preference.
  useEffect(() => {
    localStorage.setItem(
      "privacyshield-notifications",
      notifications ? "on" : "off"
    );
  }, [notifications]);

  // Load dashboard and history data.
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");

    const requests = await Promise.allSettled([
      axios.get(`${API}/reports/scans`),
      axios.get(`${API}/reports/summary`),
      axios.get(`${API}/reports/audit-logs`)
    ]);

    const [scansResponse, summaryResponse, logsResponse] = requests;

    if (scansResponse.status === "fulfilled") {
      const data = scansResponse.value.data;

      const records = Array.isArray(data)
        ? data
        : data?.scans || data?.content || data?.data || [];

      setHistory(
        [...records].sort((a, b) => {
          return (
            new Date(b.scannedAt || b.createdAt || b.timestamp).getTime() -
            new Date(a.scannedAt || a.createdAt || a.timestamp).getTime()
          );
        })
      );
    } else {
      setHistoryError(getErrorMessage(scansResponse.reason));
    }

    if (summaryResponse.status === "fulfilled") {
      setSummary(summaryResponse.value.data);
    }

    if (logsResponse.status === "fulfilled") {
      const data = logsResponse.value.data;

      setAuditLogs(
        Array.isArray(data)
          ? data
          : data?.auditLogs || data?.logs || data?.content || data?.data || []
      );
    }

    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Automatically scan uploaded PDF.
  useEffect(() => {
    if (!file) return;

    let cancelled = false;

    async function scanPDF() {
      const form = new FormData();
      form.append("file", file);

      setLoading(true);
      setError("");
      setNotice("");
      setResult(null);
      setSelected([]);
      setDownloadReady(false);

      try {
        const response = await axios.post(
          `${API}/documents/scan`,
          form
        );

        if (cancelled) return;

        const detectedItems = response.data?.items || [];

        setResult(response.data);

        setSelected([
          ...new Set(
            detectedItems
              .map((item) => item.value)
              .filter(Boolean)
          )
        ]);

        notify(
          detectedItems.length
            ? `${detectedItems.length} sensitive items detected. Review the checklist.`
            : "Scan completed. No sensitive text was detected."
        );

        loadHistory();
      } catch (err) {
        if (!cancelled) setError(getErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    scanPDF();

    return () => {
      cancelled = true;
    };
  }, [file, loadHistory]);

  const handleFile = (newFile) => {
    if (!newFile) return;

    setError("");
    setNotice("");
    setResult(null);
    setSelected([]);
    setDownloadReady(false);

    if (
      newFile.type !== "application/pdf" &&
      !newFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please upload a PDF file only.");
      return;
    }

    if (newFile.size > 25 * 1024 * 1024) {
      setError("Please upload a PDF smaller than 25 MB.");
      return;
    }

    setFile(newFile);
    setActiveTab("Scan Document");
  };

  const toggleItem = (value) => {
    setSelected((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    );

    setDownloadReady(false);
  };

  const selectAll = () => {
    setSelected([
      ...new Set(items.map((item) => item.value).filter(Boolean))
    ]);

    setDownloadReady(false);
  };

  const clearAll = () => {
    setSelected([]);
    setDownloadReady(false);
  };

  // Automatic redaction of detected values.
  const redactPDF = async () => {
    if (!file) {
      setError("Please upload a PDF first.");
      return;
    }

    if (!selected.length) {
      setError("Select at least one item to redact.");
      return;
    }

    setRedacting(true);
    setError("");
    setNotice("");
    setDownloadReady(false);

    try {
      const form = new FormData();

      form.append("file", file);
      form.append("valuesToRedact", selected.join(","));
      form.append("useCategoryTags", "true");

      const response = await axios.post(
        `${API}/documents/redact`,
        form,
        { responseType: "blob" }
      );

      const contentType = response.headers["content-type"] || "";

      if (
        contentType.includes("application/json") ||
        contentType.includes("text/plain")
      ) {
        const message = await response.data.text();
        throw new Error(message || "The server did not return a PDF.");
      }

      const blob = new Blob([response.data], {
        type: "application/pdf"
      });

      if (!blob.size) {
        throw new Error("The generated PDF is empty.");
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `PrivacyShield-Redacted-${file.name}`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 3000);

      setDownloadReady(true);
      notify("Your redacted PDF download has started.");

      loadHistory();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRedacting(false);
    }
  };

  const resetScan = () => {
    setFile(null);
    setResult(null);
    setSelected([]);
    setError("");
    setNotice("");
    setDownloadReady(false);

    if (fileInput.current) {
      fileInput.current.value = "";
    }
  };

  const navigate = (tab) => {
    setActiveTab(tab);
    setProfileOpen(false);
    setMobileMenuOpen(false);
    setError("");
    setNotice("");

    if (tab === "History" || tab === "Dashboard") {
      loadHistory();
    }
  };

  const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString();
  };

  const getHistoryValue = (record, keys) => {
    for (const key of keys) {
      if (record?.[key] !== undefined && record?.[key] !== null) {
        return record[key];
      }
    }

    return "—";
  };

  const renderAlerts = () => (
    <>
      {error && (
        <div className="alert error">
          <X size={18} />
          <span>{error}</span>

          <button onClick={() => setError("")} aria-label="Dismiss error">
            <X size={15} />
          </button>
        </div>
      )}

      {notice && notifications && (
        <div className="alert success">
          <CheckCircle2 size={18} />
          <span>{notice}</span>

          <button onClick={() => setNotice("")} aria-label="Dismiss message">
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );

  const renderPageHeading = (title, description, Icon) => (
    <div className="page-heading">
      <div className="page-heading-icon">
        <Icon size={28} />
      </div>

      <div className="page-heading-copy">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </div>
  );

  const renderUploadPanel = () => (
    <div className="panel scanner-panel">
      <div className="panel-heading">
        <div className="heading-icon">
          <UploadCloud size={23} />
        </div>

        <div>
          <h2>Upload Your PDF</h2>
          <p>Your document will be scanned automatically.</p>
        </div>
      </div>

      <label
        className="upload-zone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          handleFile(event.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,application/pdf"
          onChange={(event) => handleFile(event.target.files?.[0])}
        />

        <UploadCloud size={43} />

        <strong>
          {file ? file.name : "Drag & drop your PDF here"}
        </strong>

        <span>
          {file ? "PDF selected" : "or choose a PDF from your computer"}
        </span>

        <span className="file-types">PDF · Maximum 25 MB</span>
      </label>

      <button
        className="choose-file"
        onClick={() => fileInput.current?.click()}
      >
        <FileText size={17} /> Choose PDF
      </button>

      {loading && (
        <div className="alert success">
          <Loader2 className="spin" size={18} />
          Scanning uploaded PDF...
        </div>
      )}

      {renderAlerts()}

      <button className="reset-button reset-full" onClick={resetScan}>
        <RotateCcw size={17} /> Start New Scan
      </button>
    </div>
  );

  const renderChecklist = () => {
    if (!result) return null;

    return (
      <section className="panel findings-panel">
        <div className="panel-title">
          <AlertTriangle size={22} />
          <h2>Sensitive Information Checklist</h2>
          <span className="finding-count">{items.length} detected</span>
        </div>

        <p className="section-description">
          All detected values are selected automatically. Uncheck any value
          you want to keep visible in the PDF.
        </p>

        <div className="checklist-actions">
          <button onClick={selectAll}>Select all</button>
          <button onClick={clearAll}>Clear all</button>
        </div>

        {items.length === 0 ? (
          <p className="empty-message">
            No sensitive text was detected. Image-only scanned documents may
            require OCR and may not be detected by the current text scanner.
          </p>
        ) : (
          <div className="findings-list">
            {items.map((item, index) => (
              <label
                className="finding-item"
                key={`${item.id ?? index}-${item.value}`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(item.value)}
                  onChange={() => toggleItem(item.value)}
                />

                <span className="finding-category">{item.category}</span>
                <strong>{item.value}</strong>

                <span className="masked-value">
                  {item.maskedValue || "Will be redacted"}
                </span>
              </label>
            ))}
          </div>
        )}

        <button
          className="redact-button"
          onClick={redactPDF}
          disabled={redacting || loading || !selected.length || !items.length}
        >
          {redacting
            ? <Loader2 className="spin" size={18} />
            : <ShieldCheck size={18} />}

          {redacting
            ? "Protecting PDF..."
            : `Redact selected information (${selected.length})`}
        </button>

        {downloadReady && (
          <p className="settings-saved">
            <CheckCircle2 size={16} /> Redacted PDF download started.
          </p>
        )}
      </section>
    );
  };

  const renderDashboard = () => (
    <>
      {renderPageHeading(
        "Welcome to PrivacyShield!",
        "Upload your PDF. Detect sensitive information. Protect your privacy.",
        Shield
      )}

      <section className="stats-grid">
        <div className="stat-card purple">
          <div className="stat-icon"><FileText size={30} /></div>
          <div>
            <span>Documents Scanned</span>
            <strong>
              {summary?.totalScans ?? summary?.totalDocuments ?? history.length}
            </strong>
          </div>
          <small>From scan history</small>
        </div>

        <div className="stat-card blue">
          <div className="stat-icon"><FileSearch size={30} /></div>
          <div>
            <span>Detected Items</span>
            <strong>{result?.totalDetected ?? items.length}</strong>
          </div>
          <small>Current scan</small>
        </div>

        <div className="stat-card red">
          <div className="stat-icon"><AlertTriangle size={30} /></div>
          <div>
            <span>Selected for Redaction</span>
            <strong>{selected.length}</strong>
          </div>
          <small>Current selection</small>
        </div>

        <div className="stat-card green">
          <div className="stat-icon"><ShieldCheck size={30} /></div>
          <div>
            <span>Privacy Score</span>
            <strong>{result ? `${score}%` : "—"}</strong>
          </div>
          <small>{result ? "Current scan" : "Awaiting scan"}</small>
        </div>
      </section>

      <section className="workspace-grid">
        {renderUploadPanel()}

        <div className="right-column">
          <div className="panel results-panel">
            <div className="panel-title">
              <ShieldCheck size={22} />
              <h2>Detection Summary</h2>
            </div>

            <div className="result-content">
              <div className="score-gauge" style={{ "--score": `${score}%` }}>
                <div className="gauge-inner">
                  <strong>{result ? `${score}%` : "—"}</strong>
                  <span>Privacy Score</span>
                </div>
              </div>

              <div className="result-summary">
                <div className="status-pill">
                  <CheckCircle2 size={16} />
                  {loading
                    ? "Scanning"
                    : result
                      ? "Scan complete"
                      : "Awaiting upload"}
                </div>

                <strong>
                  {result
                    ? `${result.totalDetected ?? items.length} items detected`
                    : "Upload a PDF to begin"}
                </strong>

                {Object.entries(categoryCounts).map(([category, count]) => (
                  <div className="category-row" key={category}>
                    <AlertTriangle size={14} />
                    <span>{category.replaceAll("_", " ")}</span>
                    <b>{count}</b>
                  </div>
                ))}

                {risk?.summary && (
                  <span className="result-hint">{risk.summary}</span>
                )}
              </div>
            </div>
          </div>

          <div className="panel activity-panel">
            <div className="panel-title">
              <Clock3 size={22} />
              <h2>Recent Activity</h2>

              <button
                className="text-action"
                onClick={() => navigate("History")}
              >
                View all →
              </button>
            </div>

            {history.slice(0, 3).length ? (
              history.slice(0, 3).map((record, index) => (
                <div className="activity-row" key={record.id ?? index}>
                  <FileText size={17} />

                  <span>
                    {getHistoryValue(record, ["fileName", "filename", "name"])}
                  </span>

                  <b className="safe-tag">Scanned</b>

                  <small>
                    {formatDate(
                      getHistoryValue(record, [
                        "createdAt",
                        "scannedAt",
                        "scanDate",
                        "timestamp"
                      ])
                    )}
                  </small>
                </div>
              ))
            ) : (
              <div className="empty-activity">
                <History size={25} />
                <span>No saved scans found yet.</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {renderChecklist()}
    </>
  );

  const renderScanPage = () => (
    <>
      {renderPageHeading(
        "Scan Document",
        "Upload a PDF and automatically find sensitive information.",
        FileSearch
      )}

      {renderUploadPanel()}
      {renderChecklist()}
    </>
  );

  const renderHistoryPage = () => (
    <>
      {renderPageHeading(
        "Scan History",
        "Review documents processed by PrivacyShield.",
        History
      )}

      <section className="panel history-panel">
        <div className="panel-title">
          <Database size={22} />
          <h2>Previous Scans</h2>

          <button
            className="secondary-button history-refresh"
            onClick={loadHistory}
            disabled={historyLoading}
          >
            {historyLoading
              ? <Loader2 className="spin" size={16} />
              : <RefreshCw size={16} />}

            Refresh
          </button>
        </div>

        {historyError && (
          <div className="alert error">
            <X size={17} />
            Could not load scan history: {historyError}
          </div>
        )}

        {historyLoading ? (
          <div className="loading-panel">
            <Loader2 className="spin" size={22} />
            Loading scan history...
          </div>
        ) : history.length === 0 ? (
          <div className="empty-activity">
            <History size={25} />
            <span>No scan records are available from the backend.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Findings</th>
                  <th>Risk</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {history.map((record, index) => (
                  <tr key={record.id ?? index}>
                    <td>
                      {getHistoryValue(record, [
                        "fileName",
                        "filename",
                        "name"
                      ])}
                    </td>

                    <td>
                      {getHistoryValue(record, [
                        "findingsCount",
                        "totalFindings",
                        "totalDetected"
                      ])}
                    </td>

                    <td>
                      {getHistoryValue(record, [
                        "riskLevel",
                        "risk",
                        "status"
                      ])}
                    </td>

                    <td>
                      {formatDate(
                        getHistoryValue(record, [
                          "scannedAt",
                          "createdAt",
                          "scanDate",
                          "timestamp"
                        ])
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel history-panel">
        <div className="panel-title">
          <LockKeyhole size={22} />
          <h2>Audit Activity</h2>
        </div>

        {auditLogs.length ? (
          <div className="audit-list">
            {auditLogs.map((log, index) => (
              <div className="audit-item" key={log.id ?? index}>
                <ShieldCheck size={19} />

                <div>
                  <strong>
                    {getHistoryValue(log, [
                      "action",
                      "event",
                      "activity"
                    ])}
                  </strong>

                  <p>
                    {getHistoryValue(log, [
                      "details",
                      "description",
                      "message"
                    ])}
                  </p>

                  <small>
                    {formatDate(
                      getHistoryValue(log, [
                        "createdAt",
                        "timestamp",
                        "date"
                      ])
                    )}
                  </small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-activity">
            <Clock3 size={23} />
            <span>No audit log entries returned by the backend.</span>
          </div>
        )}
      </section>
    </>
  );

  const renderSettingsPage = () => (
    <>
      {renderPageHeading(
        "Settings",
        "Manage the appearance and preferences of your dashboard.",
        Settings
      )}

      <section className="panel settings-panel">
        <div className="settings-section">
          <h2><Palette size={19} /> Appearance</h2>
          <p>Choose how PrivacyShield looks on your device.</p>

          <div className="theme-options">
            <button
              className={`theme-option ${darkMode ? "selected" : ""}`}
              onClick={() => setDarkMode(true)}
            >
              <Moon size={19} /> Dark mode
            </button>

            <button
              className={`theme-option ${!darkMode ? "selected" : ""}`}
              onClick={() => setDarkMode(false)}
            >
              <Sun size={19} /> Light mode
            </button>
          </div>
        </div>

        <div className="settings-section">
          <h2><Bell size={19} /> Notifications</h2>

          <label className="setting-toggle">
            <div>
              <strong>Show status notifications</strong>
              <p>
                Show success and status messages after scans and downloads.
              </p>
            </div>

            <input
              type="checkbox"
              checked={notifications}
              onChange={(event) => setNotifications(event.target.checked)}
            />

            <span className="toggle-track" />
          </label>
        </div>

        <div className="settings-section">
          <h2><ShieldCheck size={19} /> Privacy</h2>

          <p>
            Your PDF is sent to your configured PrivacyShield backend for
            processing. Do not upload documents unless you are authorised
            to process them.
          </p>
        </div>

        <div className="settings-saved">
          <CheckCircle2 size={16} />
          Preferences are saved in this browser.
        </div>
      </section>
    </>
  );

  const renderAboutPage = () => (
    <>
      {renderPageHeading(
        "About PrivacyShield",
        "A document privacy and sensitive information protection project.",
        Info
      )}

      <section className="panel about-hero">
        <div className="about-logo">
          <Shield size={58} />
        </div>

        <h2>PrivacyShield</h2>

        <p>
          PrivacyShield helps users identify sensitive information in PDF
          documents, choose what should be redacted, and export a processed
          PDF document.
        </p>

        <span className="version-pill">Version 1.0.0</span>
      </section>

      <div className="about-grid">
        <div className="panel about-card">
          <div><Eye size={25} /></div>
          <h3>Detect</h3>
          <p>
            Scan PDF text and identify sensitive values supported by the
            backend detector.
          </p>
        </div>

        <div className="panel about-card">
          <div><LockKeyhole size={25} /></div>
          <h3>Redact</h3>
          <p>
            Select detected values and request a redacted PDF from the backend.
          </p>
        </div>

        <div className="panel about-card">
          <div><History size={25} /></div>
          <h3>Track</h3>
          <p>
            View scan history and audit activity returned by the backend.
          </p>
        </div>

        <div className="panel about-card">
          <div><Code2 size={25} /></div>
          <h3>Technology</h3>
          <p>
            React, Vite, Java, Spring Boot, PDF processing and PostgreSQL.
          </p>
        </div>
      </div>
    </>
  );

  return (
    <div className={`app-shell ${darkMode ? "" : "light-theme"}`}>
      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-icon">
            <Shield size={45} />
            <LockKeyhole className="brand-lock" size={18} />
          </div>

          <h2>PrivacyShield</h2>
          <p>Scan. Detect. Protect.</p>
        </div>

        <nav className="navigation">
          {NAV_ITEMS.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={`nav-item ${
                activeTab === name ? "active" : ""
              }`}
              onClick={() => navigate(name)}
            >
              <Icon size={20} />
              <span>{name}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-promo">
          <ShieldCheck size={32} />
          <strong>Your Privacy</strong>
          <span>Our Priority</span>
        </div>

        <div className="sidebar-version">
          PrivacyShield · v1.0.0
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button
            className="mobile-menu-button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label="Toggle navigation"
          >
            <Menu size={22} />
          </button>

          <div className="breadcrumb">
            Workspace <span>/</span> {activeTab}
          </div>

          <div className="profile-area">
            <button
              className="icon-button"
              onClick={() => setDarkMode((value) => !value)}
              title="Toggle theme"
            >
              {darkMode ? <Sun size={20} /> : <Moon size={20} />}
            </button>

            <button
              className="profile profile-trigger"
              onClick={() => setProfileOpen((open) => !open)}
            >
              <div className="avatar">J</div>
              <strong>Jayesh</strong>
              <ChevronDown size={16} />
            </button>

            {profileOpen && (
              <div className="profile-menu">
                <div className="profile-menu-heading">
                  <div className="avatar">J</div>

                  <div>
                    <strong>Jayesh</strong>
                    <small>PrivacyShield user</small>
                  </div>
                </div>

                <button onClick={() => navigate("Settings")}>
                  <Settings size={16} /> Settings
                </button>

                <button onClick={() => navigate("About")}>
                  <Info size={16} /> About PrivacyShield
                </button>

                <button
                  onClick={() => {
                    setProfileOpen(false);
                    resetScan();
                    navigate("Dashboard");
                  }}
                >
                  <LogOut size={16} /> Clear current scan
                </button>
              </div>
            )}
          </div>
        </header>

        {activeTab === "Dashboard" && renderDashboard()}

        {activeTab === "Scan Document" && renderScanPage()}

        {/* NEW: Manual PDF selection and redaction page */}
        {activeTab === "Manual Redaction" && <ManualRedactionStudio />}

        {activeTab === "History" && renderHistoryPage()}

        {activeTab === "Settings" && renderSettingsPage()}

        {activeTab === "About" && renderAboutPage()}

        <footer className="footer">
          <span>
            <strong>PrivacyShield</strong> v1.0.0 | Detect · Redact · Protect
          </span>

          <span>
            <ShieldCheck size={15} />
            Protecting your digital identity
          </span>
        </footer>
      </main>
    </div>
  );
}

export default App;
