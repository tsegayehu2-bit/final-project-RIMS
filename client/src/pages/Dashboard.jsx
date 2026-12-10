import { useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, Clock3, FileCheck2, FileText, FolderKanban, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import PageHeader from "../components/common/PageHeader.jsx";
import { api, getErrorMessage } from "../services/api.js";

const CHART_COLORS = ["#00875A", "#00A878", "#667D9D", "#D79B38", "#C76565", "#8A9A7B"];
const numberFormat = new Intl.NumberFormat();
const moneyFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const statusLabel = (value) => String(value || "unknown").replaceAll("_", " ");

const cardSpecs = [
  ["activeProposals", "Active proposals", FileCheck2, "/app/proposals"],
  ["activeProjects", "Active projects", FolderKanban, "/app/projects"],
  ["researchers", "Total researchers", Users, "/app/researchers"],
  ["publications", "Total publications", BookOpen, "/app/publications"],
  ["pendingProposals", "Pending approvals", Clock3, "/app/proposals"]
];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/dashboard").then(({ data: result }) => setData(result)).catch((requestError) => setError(getErrorMessage(requestError)));
  }, []);
  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <div className="loading-card">Loading your research overview…</div>;

  const proposalData = data.proposalStatuses.map((row) => ({ name: statusLabel(row._id), value: row.count }));
  const projectData = data.projectsByStatus.map((row) => ({ name: statusLabel(row._id), count: row.count }));
  const publicationData = data.publicationYears.map((row) => ({ year: row._id ?? "Not specified", count: row.count }));
  const fundingData = data.funding.byYear.map((row) => ({ year: row._id || "Unspecified", amount: row.amount }));
  const ethicsData = data.ethicsStatuses.map((row) => ({ name: statusLabel(row._id), value: row.count }));
  const noResearchRecords = [data.totals.proposals, data.totals.projects, data.totals.researchers, data.totals.publications].every((count) => count === 0);

  return <div className="page-stack dashboard-overview">
    <PageHeader
      eyebrow="RESEARCH AND GRANT ADMINISTRATION"
      title="Research overview"
      description="Live portfolio activity, approvals, funding, and research outputs."
      breadcrumbs={[{ label: "Home", to: "/app", current: true }]}
      showBackToHome={false}
      actions={<Link to="/app/proposals" className="button button-primary">Open proposals <ArrowUpRight size={17} /></Link>}
    />
    {noResearchRecords && <p className="muted" role="status">No proposals, projects, researcher profiles, or publications are currently available to your account. Researcher counts reflect linked profiles; user accounts alone are not researcher records.</p>}
    <div className="dashboard-kpis">
      {cardSpecs.map(([key, title, Icon, to], index) => <Link className="stat-card" to={to} key={key}>
        <span className={`stat-icon stat-tone-${index}`}><Icon size={19} /></span><span className="stat-label">{title}</span>
        <strong>{numberFormat.format(data.totals[key] || 0)}</strong><span className="stat-link">View records <ArrowUpRight size={14} /></span>
      </Link>)}
    </div>
    <div className="dashboard-overview-grid">
      <section className="panel dashboard-panel dashboard-panel-wide"><PanelHeading title="Recent proposals" subtitle="Latest proposal activity" to="/app/proposals" />
        {data.recentProposals.length ? <div className="dashboard-proposal-list">{data.recentProposals.map((proposal) => <Link to="/app/proposals" className="dashboard-proposal-row" key={proposal._id}>
          <span className="proposal-row-icon"><FileText size={17} /></span><span className="proposal-row-main"><b>{proposal.title}</b><small>{proposal.proposalNumber || "Draft"} · {proposal.owner?.name || "Researcher"}</small></span><span className={`status-badge status-${proposal.status}`}>{statusLabel(proposal.status)}</span>
        </Link>)}</div> : <EmptyState>No proposals are available in this workspace.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Projects by status" subtitle="Current project portfolio" to="/app/projects" />
        {projectData.length ? <ResponsiveContainer width="100%" height={240}><BarChart data={projectData} margin={{ top: 8, right: 8, left: -20, bottom: 4 }}><CartesianGrid stroke="#edf1f4" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip /><Bar dataKey="count" name="Projects" fill="#00875A" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <EmptyState>No project records yet.</EmptyState>}
      </section>
      {data.funding.visible && <section className="panel dashboard-panel"><PanelHeading title="Research funding" subtitle="Approved allocations and expenditure" to="/app/budgets" />
        <div className="funding-summary"><div><span>Allocated</span><b>ETB {moneyFormat.format(data.funding.allocated)}</b></div><div><span>Spent</span><b>ETB {moneyFormat.format(data.funding.spent)}</b></div><div><span>Balance</span><b>ETB {moneyFormat.format(data.funding.remaining)}</b></div></div>
        {fundingData.length ? <ResponsiveContainer width="100%" height={190}><BarChart data={fundingData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="#edf1f4" vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 9 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value) => `ETB ${moneyFormat.format(value)}`} /><Bar dataKey="amount" name="Allocated" fill="#00A878" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <EmptyState>No funding allocations have been recorded.</EmptyState>}
      </section>}
      <section className="panel dashboard-panel"><PanelHeading title="Publications by year" subtitle="Recorded scholarly outputs" to="/app/publications" />
        {publicationData.length ? <ResponsiveContainer width="100%" height={220}><LineChart data={publicationData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="#edf1f4" vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip /><Line type="monotone" dataKey="count" name="Publications" stroke="#00875A" strokeWidth={3} dot={{ r: 3, fill: "#00875A" }} /></LineChart></ResponsiveContainer> : <EmptyState>No publication activity yet.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Proposal approval summary" subtitle="Current review stages" to="/app/proposals" />
        {proposalData.length ? <BreakdownChart rows={proposalData} /> : <EmptyState>No proposals awaiting review.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Compliance status" subtitle="Ethics application decisions" to="/app/ethicsApplications" />
        {ethicsData.length ? <BreakdownChart rows={ethicsData} /> : <EmptyState>No ethics applications recorded.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Upcoming deadlines" subtitle="Open milestones on your projects" to="/app/milestones" />
        {data.upcomingDeadlines.length ? <div className="dashboard-compact-list">{data.upcomingDeadlines.map((milestone) => <div className="deadline-row" key={milestone._id}><span className="deadline-date"><CalendarDays size={15} />{new Date(milestone.dueDate).toLocaleDateString()}</span><div><b>{milestone.title}</b><small>{milestone.project?.title || "Research project"}</small></div></div>)}</div> : <EmptyState>No upcoming milestone deadlines.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Recent reports" subtitle="Project progress updates" to="/app/progressReports" />
        {data.recentReports.length ? <div className="dashboard-compact-list">{data.recentReports.map((report) => <div className="report-activity-row" key={report._id}><span className="report-progress-ring">{report.progress}%</span><div><b>{report.title}</b><small>{report.project?.title || "Research project"} · {statusLabel(report.status)}</small></div></div>)}</div> : <EmptyState>No progress reports have been submitted.</EmptyState>}
      </section>
      <section className="panel dashboard-panel"><PanelHeading title="Recent activities" subtitle="Latest workspace updates" />
        {data.recentActivity.length ? <div className="dashboard-compact-list">{data.recentActivity.map((item) => <div className="activity-item" key={item._id}><span className="activity-mark"><CheckCircle2 size={15} /></span><div><b>{item.action?.replaceAll(".", " ")}</b><p>{item.createdBy?.name || "System"} · {item.targetType || "record"}</p></div><time>{new Date(item.createdAt).toLocaleDateString()}</time></div>)}</div> : <EmptyState>Activity will appear as records are created and reviewed.</EmptyState>}
      </section>
    </div>
  </div>;
}

function PanelHeading({ title, subtitle, to }) {
  return <div className="panel-heading"><div><h3>{title}</h3><p className="muted">{subtitle}</p></div>{to && <Link to={to} className="subtle-link" aria-label={`View ${title}`}><ArrowUpRight size={15} /></Link>}</div>;
}

function EmptyState({ children }) {
  return <div className="dashboard-empty">{children}</div>;
}

function BreakdownChart({ rows }) {
  return <div className="breakdown-content"><ResponsiveContainer width="100%" height={190}><PieChart><Pie data={rows} dataKey="value" nameKey="name" innerRadius={52} outerRadius={75} paddingAngle={3}>{rows.map((entry, index) => <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer><div className="breakdown-legend">{rows.map((entry, index) => <span key={entry.name}><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />{entry.name}<b>{entry.value}</b></span>)}</div></div>;
}
