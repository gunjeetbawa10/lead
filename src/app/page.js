"use client";
import { useState, useRef, useEffect } from "react";

const NICHES = [
  "yoga studio", "accountant", "plumber", "electrician", "dentist",
  "hair salon", "barber", "restaurant", "physiotherapist", "roofer",
  "carpenter", "painter", "locksmith", "florist", "gym", "lawyer",
  "cleaning service", "mechanic", "photographer", "architect",
];

const CITIES = [
  "London", "Dublin", "Manchester", "Birmingham", "Leeds", "Liverpool",
  "Edinburgh", "Glasgow", "Bristol", "Cardiff", "Belfast", "Dublin",
  "Cork", "Galway", "Berlin", "Amsterdam", "Paris", "Barcelona",
];

// Injected via dangerouslySetInnerHTML so SSR does not HTML-escape quotes in
// font-family (avoids hydration mismatch vs client).
const DASHBOARD_CSS = `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: #e5e5e5; border-radius: 4px; }
        .mono { font-family: 'JetBrains Mono', monospace; }
        input, select {
          font-family: 'Inter', sans-serif;
          background: #fff;
          border: 1.5px solid #e5e5e5;
          color: #0a0a0a;
          padding: 10px 14px;
          border-radius: 8px;
          font-size: 14px;
          outline: none;
          width: 100%;
          transition: border-color 0.15s;
        }
        input:focus, select:focus { border-color: #0a0a0a; }
        select option { background: #fff; }
        .btn-primary {
          background: #0a0a0a;
          color: #fff;
          border: none;
          padding: 12px 28px;
          border-radius: 8px;
          font-family: 'Inter', sans-serif;
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          transition: opacity 0.15s;
          letter-spacing: 0.01em;
        }
        .btn-primary:hover { opacity: 0.85; }
        .btn-primary:disabled { opacity: 0.35; cursor: not-allowed; }
        .btn-ghost {
          background: transparent;
          color: #6b7280;
          border: 1.5px solid #e5e5e5;
          padding: 10px 20px;
          border-radius: 8px;
          font-family: 'Inter', sans-serif;
          font-size: 13px;
          cursor: pointer;
          transition: all 0.15s;
        }
        .btn-ghost:hover { border-color: #0a0a0a; color: #0a0a0a; }
        .card {
          border: 1.5px solid #e5e5e5;
          border-radius: 12px;
          padding: 24px;
        }
        .stat {
          border: 1.5px solid #e5e5e5;
          border-radius: 10px;
          padding: 16px 20px;
          text-align: center;
        }
        .tag {
          display: inline-block;
          background: #f5f5f5;
          color: #6b7280;
          font-size: 11px;
          padding: 3px 10px;
          border-radius: 99px;
          font-family: 'JetBrains Mono', monospace;
        }
        .divider { height: 1px; background: #f0f0f0; margin: 0; }
        label { font-size: 11px; color: #6b7280; letter-spacing: 0.08em; text-transform: uppercase; display: block; margin-bottom: 6px; font-weight: 500; }
        .spinning { animation: spin 1s linear infinite; display: inline-block; }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        .fade-in { animation: fadeIn 0.3s ease; }
      `;

export default function Dashboard() {
  const [niche, setNiche] = useState("");
  const [customNiche, setCustomNiche] = useState("");
  const [city, setCity] = useState("");
  const [customCity, setCustomCity] = useState("");
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState([]);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState("run");
  const logRef = useRef(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  const handleRun = async () => {
    const targetNiche = customNiche.trim() || niche;
    const targetCity = customCity.trim() || city;

    if (!targetNiche || !targetCity) {
      alert("Please select or enter a niche and city");
      return;
    }

    setRunning(true);
    setLogs([]);
    setResult(null);

    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ niche: targetNiche, city: targetCity }),
      });

      const data = await res.json();

      if (data.logs) setLogs(data.logs);

      if (data.success && data.result) {
        setResult({ ...data.result, niche: targetNiche, city: targetCity });
        setHistory(h => [{
          niche: targetNiche,
          city: targetCity,
          ...data.result,
          date: new Date().toLocaleString(),
        }, ...h.slice(0, 19)]);
      } else {
        setLogs(l => [...l, { msg: data.error || "Unknown error", type: "error", time: new Date().toLocaleTimeString() }]);
      }
    } catch (e) {
      setLogs(l => [...l, { msg: `Request failed: ${e.message}`, type: "error", time: new Date().toLocaleTimeString() }]);
    }

    setRunning(false);
  };

  const logColor = { success: "#16a34a", error: "#dc2626", warn: "#d97706", info: "#6b7280" };

  return (
    <div style={{ minHeight: "100vh", background: "#fff", color: "#0a0a0a" }}>
      <style dangerouslySetInnerHTML={{ __html: DASHBOARD_CSS }} />

      {/* TOP NAV */}
      <div style={{ borderBottom: "1.5px solid #f0f0f0", padding: "0 32px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 56 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#0a0a0a" }} />
          <span style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-0.02em" }}>LeadPro</span>
          <span className="tag">v1.0</span>
        </div>

        <div style={{ display: "flex", gap: 4 }}>
          {["run", "history", "setup"].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              background: tab === t ? "#0a0a0a" : "transparent",
              color: tab === t ? "#fff" : "#6b7280",
              border: "none",
              padding: "6px 16px",
              borderRadius: 6,
              fontSize: 13,
              fontFamily: "'Inter', sans-serif",
              cursor: "pointer",
              fontWeight: tab === t ? 500 : 400,
              transition: "all 0.15s",
            }}>{t.charAt(0).toUpperCase() + t.slice(1)}</button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              window.location.href = "/login";
            }}
            style={{ fontSize: 12, padding: "6px 12px" }}
          >
            Sign out
          </button>
          <div className="mono" style={{ fontSize: 11, color: "#9ca3af" }}>
            {new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", height: "calc(100vh - 56px)" }}>

        {/* MAIN */}
        <div style={{ overflowY: "auto", padding: 32 }}>

          {/* ── RUN TAB ── */}
          {tab === "run" && (
            <div style={{ maxWidth: 640 }}>
              <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em", marginBottom: 6 }}>
                Find Local Businesses
              </h1>
              <p style={{ color: "#6b7280", fontSize: 15, marginBottom: 32 }}>
                Scrape Google Maps → save to Notion → send emails automatically.
              </p>

              {/* Search form */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <label>Business Type</label>
                    <select value={niche} onChange={e => { setNiche(e.target.value); setCustomNiche(""); }}>
                      <option value="">Select a niche...</option>
                      {NICHES.map(n => <option key={n} value={n}>{n.charAt(0).toUpperCase() + n.slice(1)}</option>)}
                    </select>
                    <div style={{ marginTop: 8 }}>
                      <input
                        value={customNiche}
                        onChange={e => { setCustomNiche(e.target.value); setNiche(""); }}
                        placeholder="Or type your own..."
                      />
                    </div>
                  </div>
                  <div>
                    <label>City</label>
                    <select value={city} onChange={e => { setCity(e.target.value); setCustomCity(""); }}>
                      <option value="">Select a city...</option>
                      {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <div style={{ marginTop: 8 }}>
                      <input
                        value={customCity}
                        onChange={e => { setCustomCity(e.target.value); setCity(""); }}
                        placeholder="Or type your own..."
                      />
                    </div>
                  </div>
                </div>

                {/* Selected preview */}
                {(niche || customNiche) && (city || customCity) && (
                  <div style={{ background: "#f9f9f9", borderRadius: 8, padding: "10px 14px", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, color: "#6b7280" }}>Running:</span>
                    <span className="mono" style={{ fontSize: 13, fontWeight: 500 }}>
                      "{customNiche || niche}" in "{customCity || city}"
                    </span>
                  </div>
                )}

                <button
                  className="btn-primary"
                  onClick={handleRun}
                  disabled={running || ((!niche && !customNiche) || (!city && !customCity))}
                  style={{ width: "100%" }}
                >
                  {running ? (
                    <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                      <span className="spinning">◌</span> Running pipeline...
                    </span>
                  ) : "▶  Run Now"}
                </button>
              </div>

              {/* Result summary */}
              {result && (
                <div className="card fade-in" style={{ marginBottom: 20, borderColor: "#0a0a0a" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>Run Complete</span>
                    <span className="mono" style={{ fontSize: 11, color: "#6b7280" }}>{result.niche} · {result.city}</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                    {[
                      ["Found", result.found, "#0a0a0a"],
                      ["Saved", result.saved, "#16a34a"],
                      ["Emails Sent", result.sent, "#2563eb"],
                      ["Revenue", `€${result.sent * 500}`, "#d97706"],
                    ].map(([l, v, c]) => (
                      <div key={l} className="stat">
                        <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 6, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.06em" }}>{l}</div>
                        <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: c }}>{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Auto schedule info */}
              <div className="card" style={{ borderStyle: "dashed" }}>
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <div style={{ fontSize: 20 }}>⏰</div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Automatic Schedule</div>
                    <p style={{ fontSize: 13, color: "#6b7280", lineHeight: 1.7, marginBottom: 10 }}>
                      Deployed to Vercel, this runs automatically <strong>Monday–Friday at 9am UTC</strong> using the cities and niches in your <code style={{ background: "#f5f5f5", padding: "1px 6px", borderRadius: 4, fontSize: 12 }}>TARGET_CITIES</code> and <code style={{ background: "#f5f5f5", padding: "1px 6px", borderRadius: 4, fontSize: 12 }}>TARGET_NICHES</code> env vars.
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {["Mon–Fri 9am UTC only", "Skips weekends", "50 email daily cap", "Skips duplicates", "Anti-spam timing"].map(t => (
                        <span key={t} className="tag">✓ {t}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── HISTORY TAB ── */}
          {tab === "history" && (
            <div style={{ maxWidth: 640 }}>
              <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em", marginBottom: 6 }}>History</h1>
              <p style={{ color: "#6b7280", fontSize: 15, marginBottom: 32 }}>Your pipeline runs this session.</p>

              {history.length === 0 ? (
                <div className="card" style={{ textAlign: "center", padding: 56, borderStyle: "dashed" }}>
                  <div style={{ fontSize: 32, marginBottom: 12 }}>○</div>
                  <div style={{ fontWeight: 500, marginBottom: 6 }}>No runs yet</div>
                  <div style={{ fontSize: 13, color: "#9ca3af" }}>Run the pipeline to see history here</div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {history.map((h, i) => (
                    <div key={i} className="card fade-in">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                        <div>
                          <span style={{ fontWeight: 600, fontSize: 15 }}>{h.niche}</span>
                          <span style={{ color: "#9ca3af", marginLeft: 8, fontSize: 14 }}>in {h.city}</span>
                        </div>
                        <span className="mono" style={{ fontSize: 11, color: "#9ca3af" }}>{h.date}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                        {[["Found", h.found, "#0a0a0a"], ["Saved", h.saved, "#16a34a"], ["Sent", h.sent, "#2563eb"], ["Revenue", `€${h.sent * 500}`, "#d97706"]].map(([l, v, c]) => (
                          <div key={l} className="stat">
                            <div style={{ fontSize: 10, color: "#9ca3af", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{l}</div>
                            <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: c }}>{v}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── SETUP TAB ── */}
          {tab === "setup" && (
            <div style={{ maxWidth: 640 }}>
              <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em", marginBottom: 6 }}>Setup Guide</h1>
              <p style={{ color: "#6b7280", fontSize: 15, marginBottom: 32 }}>All configuration goes in your <code style={{ background: "#f5f5f5", padding: "2px 8px", borderRadius: 4 }}>.env.local</code> file — not in this dashboard.</p>

              {[
                {
                  num: "00", title: "Site password (optional)",
                  vars: [
                    { key: "DASHBOARD_PASSWORD", desc: "If set, /login is required before the app and /api/run work." },
                    { key: "DASHBOARD_AUTH_SECRET", desc: "Optional. Separate secret used to sign the session cookie (defaults to password)." },
                  ],
                  note: "Cron still uses CRON_SECRET on /api/cron, not this password.",
                },
                {
                  num: "01", title: "Apify — Google Maps Scraper",
                  link: "apify.com/account/integrations",
                  href: "https://apify.com/account/integrations",
                  vars: [
                    { key: "APIFY_API_TOKEN", desc: "Your Apify API token" },
                  ],
                  note: "Free $5 credit/month (~500 searches). Use actor: compass~crawler-google-places"
                },
                {
                  num: "02", title: "Gmail — Email Sending",
                  link: "myaccount.google.com/apppasswords",
                  href: "https://myaccount.google.com/apppasswords",
                  vars: [
                    { key: "GMAIL_USER", desc: "Your Gmail address" },
                    { key: "GMAIL_APP_PASSWORD", desc: "16-char App Password (not your real password)" },
                    { key: "YOUR_NAME", desc: "Your full name for email signature" },
                    { key: "YOUR_PHONE", desc: "Your phone number for email signature" },
                  ],
                  note: "Enable 2FA first, then generate App Password under Security → App Passwords"
                },
                {
                  num: "03", title: "Notion — Lead Database",
                  link: "notion.so/my-integrations",
                  href: "https://notion.so/my-integrations",
                  vars: [
                    { key: "NOTION_API_KEY", desc: "Integration secret (starts with secret_)" },
                    { key: "NOTION_DATABASE_ID", desc: "32-char ID from your database URL" },
                    { key: "NOTION_PHONE_PROPERTY", desc: "Optional. Exact column name if not auto-detected (e.g. phone)." },
                    { key: "NOTION_CITY_PROPERTY", desc: "Optional. Exact column name if city is not auto-detected." },
                    { key: "NOTION_CATEGORY_PROPERTY", desc: "Optional. Exact column name for niche/category if not Category/Niche." },
                  ],
                  note: "Create integration → share database with it → copy Database ID from URL. On each run the app reads your database schema and maps phone/city to the correct columns and API types."
                },
                {
                  num: "04", title: "Auto-Run Config",
                  vars: [
                    { key: "TARGET_CITIES", desc: "e.g. London,Dublin,Manchester" },
                    { key: "TARGET_NICHES", desc: "e.g. yoga studio,accountant,plumber" },
                    { key: "CRON_SECRET", desc: "Any random string to protect /api/cron" },
                  ],
                  note: "These control what runs automatically Mon–Fri at 9am via Vercel cron"
                },
                {
                  num: "05", title: "Notion Database Columns",
                  vars: [],
                  note: `Create these columns in your Notion database (exact names, case sensitive):
• Name — Title (default, already exists)
• Phone — type "Phone" (not Plain text) so numbers save correctly
• Email — type "Email"
• City — type "Text" (Plain text; Notion API: rich_text)
• Category or Niche — type "Text" (same value: whatever you searched, e.g. accountant, yoga studio)
• Address — Text
• Website — URL
• Rating — Text
• Status — Select (add: Saved, Sent, No Email, Failed)`
                },
                {
                  num: "06", title: "Deploy to Vercel",
                  vars: [],
                  note: `1. npm i -g vercel
2. vercel (in project folder)
3. vercel.com → your project → Settings → Environment Variables
4. Add all env vars from .env.local
5. Cron runs automatically Mon–Fri 9am UTC

Free alternative for cron: use cron-job.org to hit /api/cron every weekday at 9am`
                },
              ].map(({ num, title, link, href, vars, note }) => (
                <div key={num} className="card" style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                    <div className="mono" style={{ fontSize: 11, color: "#9ca3af", minWidth: 24, paddingTop: 2 }}>{num}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                        <span style={{ fontWeight: 600, fontSize: 15 }}>{title}</span>
                        {href && <a href={href} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: "#6b7280", textDecoration: "none" }}>{link} →</a>}
                      </div>
                      {vars.length > 0 && (
                        <div style={{ background: "#f9f9f9", borderRadius: 8, padding: "12px 14px", marginBottom: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                          {vars.map(({ key, desc }) => (
                            <div key={key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                              <code className="mono" style={{ fontSize: 12, color: "#0a0a0a", minWidth: 220, fontWeight: 500 }}>{key}=</code>
                              <span style={{ fontSize: 12, color: "#6b7280" }}>{desc}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <p style={{ fontSize: 13, color: "#6b7280", lineHeight: 1.7, whiteSpace: "pre-line" }}>{note}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: ACTIVITY LOG */}
        <div style={{ borderLeft: "1.5px solid #f0f0f0", display: "flex", flexDirection: "column", background: "#fafafa" }}>
          <div style={{ padding: "14px 20px", borderBottom: "1.5px solid #f0f0f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="mono" style={{ fontSize: 11, color: "#9ca3af", letterSpacing: "0.1em" }}>ACTIVITY LOG</span>
            {logs.length > 0 && (
              <button onClick={() => setLogs([])} className="btn-ghost" style={{ padding: "4px 10px", fontSize: 11 }}>Clear</button>
            )}
          </div>

          <div ref={logRef} style={{ flex: 1, overflowY: "auto", padding: "14px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
            {logs.length === 0 && (
              <div style={{ color: "#d1d5db", fontSize: 12, textAlign: "center", marginTop: 40, fontStyle: "italic" }}>
                Logs will appear here...
              </div>
            )}
            {logs.map((e, i) => (
              <div key={i} style={{ fontSize: 12, lineHeight: 1.5 }}>
                <div className="mono" style={{ color: "#d1d5db", fontSize: 10, marginBottom: 2 }}>{e.time}</div>
                <div className="mono" style={{ color: logColor[e.type] || "#6b7280", wordBreak: "break-word" }}>{e.msg}</div>
              </div>
            ))}
          </div>

          {/* Stats */}
          {result && (
            <div style={{ borderTop: "1.5px solid #f0f0f0", padding: "16px 20px" }}>
              <div className="mono" style={{ fontSize: 10, color: "#d1d5db", letterSpacing: "0.1em", marginBottom: 10 }}>LAST RUN</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[["Found", result.found, "#0a0a0a"], ["Saved", result.saved, "#16a34a"], ["Sent", result.sent, "#2563eb"], [`€${result.sent * 500}`, "Revenue", "#d97706"]].map(([v, l, c], i) => (
                  <div key={i} style={{ background: "#fff", border: "1.5px solid #f0f0f0", borderRadius: 8, padding: "8px 10px" }}>
                    <div style={{ fontSize: 10, color: "#9ca3af", marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.05em" }}>{l}</div>
                    <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: c }}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
