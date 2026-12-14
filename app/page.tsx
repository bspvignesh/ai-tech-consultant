"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Archive, Bell, ChevronDown, CircleHelp, FileText, Inbox, LayoutDashboard,
  MessageSquareText, Plus, Search, Send, Settings, ShieldCheck, Sparkles,
  Upload, Users
} from "lucide-react";
import type { KnowledgeResponse } from "../task2-inbox-agent/src/knowledge-client/client";
import emailDataset from "../task2-inbox-agent/tests/emails.json";
import knowledgeQuestions from "../task1-knowledge-brain/evaluation/knowledge_cases.json";

type View = "chat" | "inbox" | "scope";
type Message = { question: string; response?: KnowledgeResponse; error?: string; escalation?: string };
type Email = {
  id: number; name: string; subject: string; preview: string; body: string;
  time: string; category: string; risk: "Low" | "Medium" | "High"; expectedAction: string;
};
type ScopeData = {
  project_id?: string;
  version_id: string;
  version: number;
  requirements: Array<{
    id: string;
    description: string;
    status: string;
    priority: string;
    source: string;
    acceptance: string;
    feasibility?: { classification: string; evidence: Array<{ title: string; url: string }> };
  }>;
  tasks: Array<{ task: string; low: number; likely: number; high: number }>;
  totals: { low: number; likely: number; high: number };
  open_questions: string[];
  proposal?: { summary: string; approach: string; assumptions: string[] };
  analysis_mode?: string;
  warning?: string | null;
  approval_required?: boolean;
  approved?: boolean;
};
type ScopeChanges = { changes: Array<{ type: string; requirement: string; description: string; out_of_scope: boolean }> };
type ScopeProjectSummary = { project_id: string; title: string; approved_version_id: string | null; version_count: number };
type ScopeProjectHistory = {
  project_id: string;
  title: string;
  approved_version_id: string | null;
  latest_version: ScopeData | null;
  versions: ScopeData[];
  transcripts: Array<{ kind: string; transcript: string; created_at: string }>;
  approvals: Array<{ version_id: string; approved_at: string }>;
  comparisons: Array<{ baseline_version_id: string; created_at: string; changes: ScopeChanges["changes"] }>;
};
type IngestionStatus = {
  job_id: string | null;
  status: string;
  discovered?: number;
  processed?: number;
  added?: number;
  updated?: number;
  removed?: number;
  failed?: number;
  error?: string | null;
};

const KNOWLEDGE_API = "/api/knowledge";
const SCOPE_API = "/api/scope";
const sampleSenders = ["Sarah Mitchell", "Michael Chen", "Emma Rodriguez", "David Kim", "Olivia Patel", "Noah Wilson"];
const emails: Email[] = emailDataset.map((item, index) => {
  const name = sampleSenders[index % sampleSenders.length];
  const body = item.body;
  return {
    id: index + 1,
    name,
    subject: item.subject,
    preview: body.length > 56 ? `${body.slice(0, 56)}…` : body,
    body,
    time: `Sample ${String(index + 1).padStart(2, "0")}`,
    category: item.category,
    risk: item.risk === "high" ? "High" : item.risk === "medium" ? "Medium" : "Low",
    expectedAction: item.expected_action,
  };
});
const suggestedQuestions = knowledgeQuestions.map(item => item.question);

async function postJson<T>(url: string, body: unknown, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`The service returned HTTP ${response.status}.`);
    return await response.json() as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("The service took too long to respond. Check that it is running and try again.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach the service. Check that it is running at the configured address and that CORS is enabled.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`The service returned HTTP ${response.status}.`);
  return await response.json() as T;
}

export default function Home() {
  const [view, setView] = useState<View>("chat");
  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Sparkles size={18} /></div><span>Nexus AI</span></div>
        <nav className="nav">
          <button aria-label="Knowledge Chat" title="Knowledge Chat" className={view === "chat" ? "nav-item active" : "nav-item"} onClick={() => setView("chat")}><MessageSquareText size={18} /><span>Knowledge Chat</span></button>
          <button aria-label={`Inbox Review, ${emails.length} sample emails`} title="Inbox Review" className={view === "inbox" ? "nav-item active" : "nav-item"} onClick={() => setView("inbox")}><Inbox size={18} /><span>Inbox Review</span><b>{emails.length}</b></button>
          <button aria-label="Scope Builder" title="Scope Builder" className={view === "scope" ? "nav-item active" : "nav-item"} onClick={() => setView("scope")}><FileText size={18} /><span>Scope Builder</span></button>
        </nav>
        <div className="nav-section">WORKSPACE</div>
        <nav className="nav">
          <div className="nav-item nav-static"><LayoutDashboard size={18} /><span>Overview</span></div>
          <div className="nav-item nav-static"><Users size={18} /><span>Team</span></div>
          <div className="nav-item nav-static"><Archive size={18} /><span>Archived</span></div>
        </nav>
        <div className="sidebar-bottom">
          <div className="nav-item nav-static"><CircleHelp size={18} /><span>Help & support</span></div>
          <div className="nav-item nav-static"><Settings size={18} /><span>Settings</span></div>
          <div className="profile"><div className="avatar">AR</div><div><strong>Alex Rivera</strong><small>Workspace admin</small></div><ChevronDown size={16} /></div>
        </div>
      </aside>
      {view === "chat" && <KnowledgeChat />}
      {view === "inbox" && <InboxView />}
      {view === "scope" && <ScopeView />}
    </main>
  );
}

function TopBar({ title, subtitle }: { title: string; subtitle: string }) {
  return <header className="topbar"><div><h1>{title}</h1><p>{subtitle}</p></div><div className="top-actions"><button className="icon-button" title="Search is not available in this demo"><Search size={18} /></button><button className="icon-button" title="No new notifications"><Bell size={18} /></button></div></header>;
}

function KnowledgeChat() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [serviceState, setServiceState] = useState<"checking" | "online" | "offline">("checking");
  const [ingestion, setIngestion] = useState<IngestionStatus | null>(null);
  const [ingestionBusy, setIngestionBusy] = useState(false);
  const [ingestionError, setIngestionError] = useState("");

  async function checkService() {
    setServiceState("checking");
    try {
      const response = await fetch(`${KNOWLEDGE_API}/health`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("Not healthy");
      setServiceState("online");
    } catch {
      setServiceState("offline");
    }
  }

  useEffect(() => {
    let active = true;
    fetch(`${KNOWLEDGE_API}/health`, { signal: AbortSignal.timeout(5000) })
      .then(response => {
        if (!response.ok) throw new Error("Not healthy");
        if (active) setServiceState("online");
      })
      .catch(() => {
        if (active) setServiceState("offline");
      });
    return () => { active = false; };
  }, []);

  async function refreshIngestion() {
    const result = await getJson<IngestionStatus>(`${KNOWLEDGE_API}/ingestion`);
    setIngestion(result);
  }

  async function startIngestion() {
    setIngestionBusy(true);
    setIngestionError("");
    try {
      const response = await fetch(`${KNOWLEDGE_API}/ingestion`, { method: "POST" });
      if (!response.ok) throw new Error(`The service returned HTTP ${response.status}.`);
      await refreshIngestion();
    } catch (error) {
      setIngestionError(error instanceof Error ? error.message : "Could not start knowledge ingestion.");
    } finally {
      setIngestionBusy(false);
    }
  }

  useEffect(() => {
    getJson<IngestionStatus>(`${KNOWLEDGE_API}/ingestion`)
      .then(setIngestion)
      .catch(error => setIngestionError(error instanceof Error ? error.message : "Could not read ingestion status."));
  }, []);

  useEffect(() => {
    if (ingestion?.status !== "running" && ingestion?.status !== "queued") return;
    const timer = window.setInterval(() => {
      refreshIngestion().catch(error => setIngestionError(error instanceof Error ? error.message : "Could not read ingestion status."));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [ingestion?.status]);

  async function submitQuestion(value: string) {
    if (!value || loading) return;
    setQuestion("");
    setLoading(true);
    setMessages(current => [...current, { question: value }]);
    try {
      const response = await postJson<KnowledgeResponse>(`${KNOWLEDGE_API}/query`, { question: value });
      let escalation: string | undefined;
      if (response.needs_human) {
        try {
          const task = await postJson<{ id: string }>(`${KNOWLEDGE_API}/escalations`, { question: value, sources: response.sources, reason: response.answer });
          escalation = task.id;
        } catch (error) {
          escalation = `Could not create an expert task: ${error instanceof Error ? error.message : "Unknown error"}`;
        }
      }
      setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, response, escalation } : message));
      setServiceState("online");
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An unexpected error occurred.";
      setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, error: errorMessage } : message));
      setServiceState("offline");
    } finally {
      setLoading(false);
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = question.trim();
    await submitQuestion(value);
  }

  return (
    <section className="content">
      <TopBar title="Knowledge Chat" subtitle="Answers are retrieved from your Knowledge Brain API" />
      <div className="chat-layout">
        <div className="chat-main">
          <div className="chat-header">
            <div className="bot-avatar"><Sparkles size={16} /></div>
            <div><strong>Nexus Assistant</strong><small><span className={serviceState === "online" ? "service-dot online" : "service-dot"} />{serviceState === "checking" ? "Checking knowledge service…" : serviceState === "online" ? "Knowledge service connected" : "Knowledge service unavailable"}</small></div>
            <button className="connection-button" onClick={() => void checkService()}>Check connection</button>
          </div>
          <div className="conversation">
            {!messages.length && !loading && <div className="chat-empty"><div className="bot-avatar"><Sparkles size={20} /></div><h2>Ask your Knowledge Brain</h2><p>These are 5 evaluation examples, not a limit. Type any product question below.</p><div className="suggested-questions">{suggestedQuestions.map((suggestion, index) => <button key={suggestion} onClick={() => void submitQuestion(suggestion)} disabled={loading}><span>Example {index + 1}</span>{suggestion}</button>)}</div></div>}
            {messages.map((message, index) => <div className="chat-exchange" key={`${index}-${message.question}`}>
              <div className="message user">{message.question}</div>
              {message.response && <div className={`message bot ${message.response.needs_human ? "insuff" : ""}`}>
                <div className="bot-label"><Sparkles size={14} /> Nexus Assistant</div>
                <p>{message.response.answer}</p>
                {message.response.status === "answered" && <div className="sources"><span>Sources</span>{message.response.sources.map(source => <EvidenceLink key={source.url} source={source} relevance={source.relevance} />)}</div>}
                <div className="response-meta">{message.response.answer_mode === "groq" ? "AI response · Groq" : "Retrieved source text"} · Evidence match: {Math.round(message.response.confidence * 100)}%{message.response.needs_human ? " · Human review recommended" : ""}</div>
                {message.response.warning && <div className="inline-notice">{message.response.warning}</div>}
                {message.escalation && <div className="inline-notice">{message.escalation.startsWith("ESC-") ? `Expert task created: ${message.escalation}` : message.escalation}</div>}
              </div>}
              {message.error && <div className="inline-error"><strong>Knowledge service unavailable</strong><p>{message.error}</p><small>API address: {KNOWLEDGE_API}</small><button onClick={() => { setQuestion(message.question); }}>Put question back in the box</button></div>}
            </div>)}
            {loading && <div className="loading-message"><span className="spinner" /> Searching the Knowledge Brain…</div>}
          </div>
          <form className="composer" onSubmit={submit}>
            <input value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ask a question about your product..." aria-label="Question" disabled={loading} />
            <button type="submit" disabled={loading || !question.trim()} aria-label="Send question"><Send size={17} /></button>
          </form>
        </div>
        <aside className="chat-side">
          <div className="side-card"><div className="side-title"><strong>Knowledge service</strong><button onClick={() => void checkService()} aria-label="Refresh service status">↻</button></div>
            <div className="connection-status"><span className={serviceState === "online" ? "service-dot online" : "service-dot"} />{serviceState === "online" ? "Connected" : serviceState === "checking" ? "Checking…" : "Not connected"}</div>
            <div className="service-address"><span>Connection</span><code>Website server → Knowledge Brain</code></div>
            <p className="side-hint">The server uses the private <code>KNOWLEDGE_API_URL</code> setting. This address is not exposed in your browser.</p>
          </div>
          <div className="side-card"><div className="side-title"><strong>Knowledge library</strong><button onClick={() => void refreshIngestion()} aria-label="Refresh ingestion status">↻</button></div>
            <p className="side-hint">Import or refresh help-center pages. The first run may take several minutes; it resumes if the service restarts.</p>
            {ingestion && <div className="service-address"><span>{ingestion.status.replaceAll("_", " ")}</span><code>{ingestion.processed || 0} / {ingestion.discovered || 0} pages · {ingestion.failed || 0} failed</code></div>}
            {ingestionError && <p className="inline-error">{ingestionError}</p>}
            <button className="open-source" disabled={ingestionBusy} onClick={() => void startIngestion()}>{ingestionBusy ? "Starting…" : ingestion?.status === "running" || ingestion?.status === "queued" ? "Refresh status" : "Import / refresh help center"}</button>
            {ingestion?.error && <p className="side-hint">{ingestion.error}</p>}
          </div>
          <div className="status-card"><ShieldCheck size={18} /><div><strong>Evidence-based answers</strong><p>Sources and confidence come from the API response.</p></div></div>
        </aside>
      </div>
    </section>
  );
}

function InboxView() {
  const [selected, setSelected] = useState<Email>(emails[0]);
  const [emailSearch, setEmailSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [draft, setDraft] = useState("");
  const [sources, setSources] = useState<KnowledgeResponse["sources"]>([]);
  const [draftState, setDraftState] = useState<"loading" | "ready" | "error" | "sent" | "rejected" | "escalated">("loading");
  const [notice, setNotice] = useState("");
  const [edited, setEdited] = useState(false);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewHistory, setReviewHistory] = useState<Array<{ outcome: string; reviewer: string; reviewed_at: string; reason?: string | null }>>([]);
  const visibleEmails = emails.filter(email => {
    const matchesText = `${email.subject} ${email.body} ${email.name}`.toLowerCase().includes(emailSearch.toLowerCase());
    const matchesCategory = categoryFilter === "All categories" || email.category === categoryFilter;
    return matchesText && matchesCategory;
  });

  function selectEmail(email: Email) {
    setSelected(email);
    setDraftState("loading");
    setNotice("");
    setEdited(false);
    setSources([]);
    setDraft("");
    setDraftId(null);
    setReviewHistory([]);
  }

  useEffect(() => {
    let active = true;
    postJson<{
      draftId: number;
      suggestedReply: string;
      evidence: KnowledgeResponse["sources"];
      warning?: string | null;
      riskLevel: "low" | "medium" | "high";
      history?: Array<{ outcome: string; reviewer: string; reviewed_at: string; reason?: string | null }>;
    }>(`/api/inbox/${selected.id}/draft`, {}).then(result => {
      if (!active) return;
      setDraftId(result.draftId);
      setSources(result.evidence);
      setDraft(result.suggestedReply);
      setNotice(result.warning || "");
      setReviewHistory(result.history || []);
      setDraftState("ready");
    }).catch(error => {
      if (!active) return;
      setDraft("");
      setNotice(error instanceof Error ? error.message : "Knowledge service unavailable.");
      setDraftState("error");
    });
    return () => { active = false; };
  }, [selected]);

  async function recordReview(outcome: "approved" | "rejected" | "escalated") {
    if (!draftId) { setNotice("Wait for the draft to finish before recording a review."); return; }
    setSavingReview(true);
    try {
      const result = await postJson<{
        outcome: string;
        consecutiveApprovals: number;
        eligibleForControlledTrial: boolean;
        message: string;
        history: Array<{ outcome: string; reviewer: string; reviewed_at: string; reason?: string | null }>;
      }>(`/api/inbox/${selected.id}/review`, {
        draftId,
        outcome,
        finalReply: outcome === "approved" ? draft : "",
        reason: outcome === "rejected" ? "Reviewer rejected this draft." : undefined,
      });
      if (outcome === "approved") setDraftState("sent");
      else if (outcome === "rejected") setDraftState("rejected");
      else setDraftState("escalated");
      setReviewHistory(result.history);
      setNotice(`${result.message} Consecutive unchanged approvals for this kind: ${result.consecutiveApprovals}.${result.eligibleForControlledTrial ? " Eligible for a controlled review, but automatic sending remains disabled." : ""}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save this review.");
    } finally {
      setSavingReview(false);
    }
  }

  async function requestExpert() {
    if (!draftId || savingReview) return;
    setSavingReview(true);
    try {
      await postJson(`${KNOWLEDGE_API}/escalations`, { question: selected.body, reason: "Inbox reviewer requested expert assistance." });
      const result = await postJson<{
        history: Array<{ outcome: string; reviewer: string; reviewed_at: string; reason?: string | null }>;
      }>(`/api/inbox/${selected.id}/review`, {
        draftId,
        outcome: "escalated",
        reason: "Inbox reviewer requested expert assistance.",
      });
      setReviewHistory(result.history);
      setDraftState("escalated");
      setNotice("Expert assistance requested and review recorded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create expert task.");
    } finally {
      setSavingReview(false);
    }
  }

  return <section className="content">
    <TopBar title="Inbox Review" subtitle="Draft replies using Knowledge Brain evidence; sending is simulated in this demo" />
    <div className="inbox-layout">
      <div className="email-list"><div className="list-toolbar"><strong>{visibleEmails.length} of {emails.length} sample emails</strong><span>From tests/emails.json</span></div>
        <div className="email-filters"><label className="email-search"><Search size={14} /><input value={emailSearch} onChange={event => setEmailSearch(event.target.value)} placeholder="Search emails" aria-label="Search sample emails" /></label><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)} aria-label="Filter by category"><option>All categories</option>{Array.from(new Set(emails.map(email => email.category))).map(category => <option key={category}>{category}</option>)}</select></div>
        {visibleEmails.map(email => <button key={email.id} className={`email-row ${selected.id === email.id ? "selected" : ""}`} onClick={() => selectEmail(email)}>
          <div className="email-avatar">{email.name.split(" ").map(part => part[0]).join("")}</div><div className="email-copy"><div><strong>{email.name}</strong><small>{email.time}</small></div><b>{email.subject}</b><p>{email.preview}</p><span className={`pill ${email.risk === "High" ? "high" : ""}`}>{email.category}</span></div>
        </button>)}
        {!visibleEmails.length && <div className="no-emails">No sample emails match those filters.</div>}
      </div>
      <div className="email-detail"><div className="detail-header"><div><small>FROM · SAMPLE EMAIL</small><strong>{selected.name} &lt;{selected.name.toLowerCase().replace(" ", ".")}@example.com&gt;</strong></div></div><div className="email-body"><h2>{selected.subject}</h2><p>{selected.body}</p></div></div>
      <aside className="draft-panel">
        <div className="draft-heading"><div><small>KNOWLEDGE-GROUNDED DRAFT</small><strong>{draftState === "loading" ? "Preparing draft…" : draftState === "ready" ? "Ready for review" : draftState === "error" ? "Draft unavailable" : draftState === "sent" ? "Approved · simulated send" : draftState === "rejected" ? "Draft rejected" : "Escalated to expert"}</strong></div><span className={`pill ${selected.risk === "High" ? "high" : ""}`}>{selected.category}</span></div>
        {selected.risk === "High" && <div className="inline-notice">High-risk request: human approval is required. No refund, price, or commitment will be sent automatically.</div>}
        <div className="expected-action">Expected dataset handling: <strong>{selected.expectedAction.replaceAll("_", " ")}</strong></div>
        {draftState === "error" ? <div className="inline-error"><strong>Could not prepare a grounded draft</strong><p>{notice}</p></div> : <textarea className="draft-editor" value={draft} onChange={event => { setDraft(event.target.value); setEdited(true); }} disabled={draftState === "loading" || draftState === "sent"} aria-label="Reply draft" />}
        {sources.length > 0 && <div className="draft-sources"><strong>Evidence from Knowledge Brain</strong>{sources.map(source => <EvidenceLink key={source.url} source={source} />)}</div>}
        {reviewHistory.length > 0 && <div className="draft-history"><strong>Previous review history</strong>{reviewHistory.slice(0, 4).map((entry, index) => <p key={`${entry.reviewed_at}-${index}`}>{entry.outcome} · {entry.reviewer} · {new Date(entry.reviewed_at).toLocaleString()}</p>)}</div>}
        {notice && draftState !== "error" && <div className="inline-notice">{notice}</div>}
        {draftState === "ready" && <div className="draft-actions">
          <button className="reject" disabled={savingReview} onClick={() => void recordReview("rejected")}>Reject</button>
          <button className="approve" disabled={savingReview} onClick={() => { if (!draft.trim()) { setNotice("Write a reply before approving."); return; } void recordReview("approved"); }}>{savingReview ? "Saving…" : "Approve"}</button>
          <button className="edit" onClick={() => { setNotice("Edit the reply in the box above, then approve it."); }}>Edit reply</button>
          <button className="reject" disabled={savingReview} onClick={() => void requestExpert()}>{savingReview ? "Saving…" : "Ask expert"}</button>
        </div>}
      </aside>
    </div>
  </section>;
}

function ScopeView() {
  const [transcript, setTranscript] = useState("Client: Our website search is not great. Customers struggle to find products.\nConsultant: What would help?\nClient: We need better search relevance and filters for category, location, and price. The mobile experience should work well too. AI search would be nice, but we cannot confirm it yet.");
  const [scope, setScope] = useState<ScopeData | null>(null);
  const [changes, setChanges] = useState<ScopeChanges | null>(null);
  const [projects, setProjects] = useState<ScopeProjectSummary[]>([]);
  const [projectHistory, setProjectHistory] = useState<ScopeProjectHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("Scope of work");
  const [projectName, setProjectName] = useState("Website search upgrade");
  const [projectId, setProjectId] = useState("website-search-upgrade");
  const [notice, setNotice] = useState("");

  async function refreshProjects() {
    const result = await getJson<{ projects: ScopeProjectSummary[] }>(`${SCOPE_API}/projects`);
    setProjects(result.projects);
  }

  async function loadProject(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await getJson<ScopeProjectHistory>(`${SCOPE_API}/projects/${encodeURIComponent(id)}`);
      setProjectHistory(result);
      setProjectId(result.project_id);
      setProjectName(result.title);
      setScope(result.latest_version);
      setChanges(result.comparisons[0] ? { changes: result.comparisons[0].changes } : null);
      const savedTranscript = result.transcripts.find(item => item.kind === "scope");
      if (savedTranscript) setTranscript(savedTranscript.transcript);
      setActiveTab("Scope of work");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the saved project.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    getJson<{ projects: ScopeProjectSummary[] }>(`${SCOPE_API}/projects`)
      .then(result => setProjects(result.projects))
      .catch(requestError => setError(requestError instanceof Error ? requestError.message : "Could not load saved projects."));
  }, []);

  function startNewProject() {
    setProjectId(`project-${Date.now()}`);
    setProjectName("New project");
    setTranscript("");
    setScope(null);
    setChanges(null);
    setProjectHistory(null);
    setActiveTab("Scope of work");
    setError("");
    setNotice("Enter a project name and transcript, then generate a draft.");
  }

  async function generateScope() {
    if (!projectName.trim()) { setError("Enter a project name first."); return; }
    if (!transcript.trim()) { setError("Add or upload a meeting transcript first."); return; }
    setBusy(true); setError(""); setNotice(""); setChanges(null);
    try {
      const result = await postJson<ScopeData>(`${SCOPE_API}/projects/generate`, { project_id: projectId, title: projectName, transcript, meeting_date: new Date().toISOString().slice(0, 10) }, 120000);
      setScope(result);
      await refreshProjects();
      const history = await getJson<ScopeProjectHistory>(`${SCOPE_API}/projects/${encodeURIComponent(projectId)}`);
      setProjectHistory(history);
      setActiveTab("Scope of work");
      setNotice(result.warning || "Draft saved. Review the Task 1 feasibility evidence and estimates before approving.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not generate scope.");
    } finally { setBusy(false); }
  }

  async function compareChanges() {
    if (!scope || !projectHistory?.approved_version_id) {
      setError("Approve a scope version before comparing a follow-up transcript.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await postJson<ScopeChanges>(`${SCOPE_API}/projects/compare`, { project_id: projectId, title: projectName, transcript, meeting_date: new Date().toISOString().slice(0, 10) });
      setChanges(result);
      const history = await getJson<ScopeProjectHistory>(`${SCOPE_API}/projects/${encodeURIComponent(projectId)}`);
      setProjectHistory(history);
      setActiveTab("Changes");
      setNotice("Compared against the saved approved version. Review every proposed change before treating it as contractual.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not compare changes.");
    } finally { setBusy(false); }
  }

  async function approveScope() {
    if (!scope?.version_id) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await postJson(`${SCOPE_API}/projects/${encodeURIComponent(projectId)}/approve`, { version_id: scope.version_id });
      const history = await getJson<ScopeProjectHistory>(`${SCOPE_API}/projects/${encodeURIComponent(projectId)}`);
      setProjectHistory(history);
      setScope(history.latest_version);
      await refreshProjects();
      setNotice("Approval was saved to the project history. Nothing was sent to a client.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save approval.");
    } finally { setBusy(false); }
  }

  function loadTranscript(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setTranscript(String(reader.result || ""));
    reader.onerror = () => setError("Could not read that file. Try a plain-text .txt file.");
    reader.readAsText(file);
  }

  const tabs = ["Scope of work", "Requirements", "Estimates", "Proposal", "Changes"];
  const approved = Boolean(scope && projectHistory?.approved_version_id === scope.version_id);
  return <section className="content">
    <TopBar title="Scope Builder" subtitle="Upload a meeting transcript, generate structured scope, and review changes" />
    <div className="scope-layout">
      <aside className="project-list">
        <button className="secondary" onClick={startNewProject}>New project</button>
        {projects.map(project => <button key={project.project_id} className={`project ${projectId === project.project_id ? "active" : ""}`} onClick={() => void loadProject(project.project_id)} disabled={busy}><div className="project-icon"><FileText size={16} /></div><div><strong>{project.title}</strong><small>{project.version_count} saved version{project.version_count === 1 ? "" : "s"}{project.approved_version_id ? " · approved baseline" : ""}</small></div></button>)}
        <label className="field-label">PROJECT NAME<input value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
      </aside>
      <div className="scope-main">
        <div className="scope-toolbar"><div><small>PROJECT WORKSPACE</small><h2>{projectName}</h2></div><div><label className="secondary upload-button"><Upload size={15} /> Upload .txt<input type="file" accept=".txt,text/plain" onChange={event => loadTranscript(event.target.files?.[0])} /></label><button className="primary" onClick={() => void generateScope()} disabled={busy}><Sparkles size={15} />{busy ? "Working…" : "Generate scope"}</button></div></div>
        <div className="transcript-input"><label htmlFor="transcript">Meeting transcript</label><textarea id="transcript" value={transcript} onChange={event => setTranscript(event.target.value)} placeholder="Paste or upload a meeting transcript…" /></div>
        <div className="tabs">{tabs.map(tab => <button key={tab} className={activeTab === tab ? "tab active" : "tab"} onClick={() => { setActiveTab(tab); if (tab === "Changes" && !changes) void compareChanges(); }}>{tab}{tab === "Requirements" && scope ? <b>{scope.requirements.length}</b> : null}</button>)}</div>
        <div className="scope-document">
          {error && <div className="inline-error"><strong>Could not complete this action</strong><p>{error}</p><small>Scope API address: {SCOPE_API}</small></div>}
          {notice && <div className="inline-notice">{notice}</div>}
          {!scope && !error && <div className="scope-placeholder"><FileText size={24} /><strong>Scope has not been generated yet</strong><p>Review the transcript above and select “Generate scope”.</p></div>}
          {scope && activeTab === "Scope of work" && <><div className="document-status"><span className="draft-dot" />{approved ? "Approved for internal demo · not sent" : "Draft · Awaiting human approval"}</div><h3>{projectName}</h3><p className="lede">Generated from the transcript. Unconfirmed details remain open questions for review.</p><h4>Project objective</h4><p>Improve the customer experience based on the submitted meeting transcript.</p><h4>Requirements at a glance</h4>{scope.requirements.slice(0, 4).map(requirement => <Requirement key={requirement.id} item={requirement} />)}<h4>Estimate range</h4><div className="estimate-grid"><div><small>LOW</small><strong>{scope.totals.low}h</strong></div><div><small>LIKELY</small><strong>{scope.totals.likely}h</strong></div><div><small>HIGH</small><strong>{scope.totals.high}h</strong></div></div></>}
          {scope && activeTab === "Requirements" && <><h3>Extracted requirements</h3>{scope.requirements.map(requirement => <Requirement key={requirement.id} item={requirement} />)}</>}
          {scope && activeTab === "Estimates" && <><h3>Task estimates</h3><div className="estimate-table">{scope.tasks.map(task => <div className="estimate-row" key={task.task}><strong>{task.task}</strong><span>{task.low}h – {task.high}h</span><b>{task.likely}h likely</b></div>)}</div><p className="lede">These are draft estimates and need review by a qualified project estimator.</p></>}
          {scope && activeTab === "Proposal" && <><h3>Proposal draft</h3><p className="lede">Internal draft generated from the current requirements and estimates. Review open questions before sharing with a client.</p><h4>Summary</h4><p>{scope.proposal?.summary || `Draft proposal for ${projectName}.`}</p><h4>Approach</h4><p>{scope.proposal?.approach || "Confirm requirements and feasibility before committing to delivery."}</p><h4>Proposed work</h4>{scope.requirements.map(requirement => <Requirement key={requirement.id} item={requirement} />)}<h4>Effort range</h4><p>{scope.totals.low}–{scope.totals.high} hours, with {scope.totals.likely} hours as the current likely estimate. No price or delivery date is committed.</p><h4>Open questions</h4>{scope.open_questions.map(question => <p key={question}>• {question}</p>)}</>}
          {activeTab === "Changes" && <><h3>Follow-up change comparison</h3>{!changes && !busy && <button className="secondary" onClick={() => void compareChanges()}>Compare follow-up with baseline</button>}{changes && (changes.changes.length ? changes.changes.map((change, index) => <div className="requirement" key={`${change.type}-${index}`}><span>{change.type.toUpperCase()}</span><div><strong>{change.requirement}</strong><p>{change.description}</p><small>{change.out_of_scope ? "Potentially out of scope · review required" : "Review impact and re-estimate"}</small></div></div>) : <p>No changes were detected from the supplied transcript.</p>)}</>}
        </div>
      </div>
      <aside className="approval-panel"><h3>Review & approval</h3><div className="approval-state"><ShieldCheck size={18} /><div><strong>{approved ? "Approved version" : "Human review required"}</strong><p>{approved ? "Saved to project history · no client email sent" : "Nothing is sent to a client"}</p></div></div><div className="approval-section"><small>BEFORE APPROVAL</small>{scope ? scope.open_questions.map(question => <p key={question}>• {question}</p>) : <p>Generate scope to see open questions.</p>}</div><button className="approve-scope" disabled={!scope || approved || busy} onClick={() => void approveScope()}>{busy ? "Saving…" : approved ? "Approved" : "Approve internal draft"}</button><button className="secondary compare-button" onClick={() => void compareChanges()} disabled={busy || !projectHistory?.approved_version_id}>Compare with approved baseline</button><div className="approval-section"><small>SAVED HISTORY</small>{projectHistory?.approvals.slice(0, 3).map(item => <p key={item.approved_at}>Approved version · {new Date(item.approved_at).toLocaleString()}</p>)}{projectHistory?.comparisons.slice(0, 3).map(item => <p key={item.created_at}>Follow-up comparison · {item.changes.length} change(s)</p>)}{!projectHistory?.approvals.length && !projectHistory?.comparisons.length && <p>No approvals or comparisons saved yet.</p>}</div></aside>
    </div>
  </section>;
}

function Requirement({ item }: { item: ScopeData["requirements"][number] }) {
  return <div className="requirement"><span>{item.id}</span><div><strong>{item.description}</strong><p>{item.acceptance}</p><small>{item.status} · {item.priority} · Source: {item.source}{item.feasibility ? ` · Product check: ${item.feasibility.classification}` : ""}</small>{item.feasibility?.evidence?.map(source => <EvidenceLink key={source.url} source={source} />)}</div></div>;
}

function EvidenceLink({ source, relevance }: { source: { title: string; url: string }; relevance?: number }) {
  if (!/^https?:\/\//i.test(source.url)) {
    return <span className="internal-evidence"><FileText size={14} />{source.title} · internal expert answer</span>;
  }
  return <a href={source.url} target="_blank" rel="noreferrer"><FileText size={14} />{source.title}{relevance === undefined ? " ↗" : <b>{Math.round(relevance * 100)}% relevant ↗</b>}</a>;
}
