import { useEffect, useState } from "react";
import { BookOpen, Download, FileText, FlaskConical, GraduationCap, Handshake, Layers3, UserRound } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import PageHeader from "../components/common/PageHeader.jsx";
import { api, getErrorMessage } from "../services/api.js";
import { useAuth } from "../context/AuthContext.jsx";

const tabs = [
  ["overview", "Overview", UserRound],
  ["publications", "Publications", BookOpen],
  ["projects", "Projects", FlaskConical],
  ["activities", "Research activities", GraduationCap],
  ["collaborations", "Collaborations", Handshake],
  ["documents", "Documents", FileText],
  ["outputs", "Research outputs", Layers3]
];

const dateLabel = (value) => value ? new Date(value).toLocaleDateString() : "Not recorded";
const statusLabel = (value) => String(value || "").replaceAll("_", " ");

export default function ResearcherProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [record, setRecord] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [error, setError] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setRecord(null);
    setError("");
    api.get(`/researchers/${id}/profile`).then(({ data }) => setRecord(data)).catch((requestError) => setError(getErrorMessage(requestError)));
  }, [id]);

  async function downloadDocument(item) {
    try {
      const { data } = await api.get(`/documents/${item._id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = item.originalName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }

  if (error) return <div className="alert alert-error">{error}<Link to="/app/researchers">Return to researchers</Link></div>;
  if (!record) return <div className="loading-card">Loading researcher profile…</div>;

  const { profile, publications, projects, collaborations, activities, documents } = record;
  const name = profile.user.name;
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const isOwner = String(user?.id) === String(profile.user._id);
  const canViewEmail = isOwner || ["super_admin", "directorate_admin", "research_coordinator"].includes(user?.role);

  return <div className="page-stack researcher-profile-page">
    <PageHeader eyebrow="RESEARCHER DIRECTORY" title="Academic profile" description="Research expertise, contributions, and institutional activity." breadcrumbs={[{ label: "Home", to: "/app", current: false }, { label: "Researchers", to: "/app/researchers", current: false }, { label: name, to: `/app/researchers/${id}`, current: true }]} />
    <section className="researcher-profile-hero panel">
      <div className="researcher-profile-portrait">{profile.profilePhotoUrl && !photoFailed ? <img src={profile.profilePhotoUrl} alt={`${name} profile`} onError={() => setPhotoFailed(true)} /> : <span>{initials}</span>}</div>
      <div className="researcher-profile-identity"><span className="eyebrow">MEKDELA AMBA UNIVERSITY</span><h2>{name}</h2><p>{profile.academicRank || "Academic researcher"}{profile.specialization ? ` · ${profile.specialization}` : ""}</p><div className="researcher-affiliation">{[profile.college, profile.department, profile.campus].filter(Boolean).join(" · ") || "University research community"}</div></div>
      <div className="researcher-profile-metrics"><div><strong>{publications.length}</strong><span>Publications</span></div><div><strong>{projects.length}</strong><span>Projects</span></div><div><strong>{collaborations.length}</strong><span>Collaborations</span></div></div>
    </section>
    {error && <div className="alert alert-error">{error}</div>}
    <nav className="researcher-tabs" role="tablist" aria-label="Researcher profile sections">{tabs.map(([key, label, Icon]) => <button type="button" key={key} role="tab" aria-selected={activeTab === key} className={activeTab === key ? "active" : ""} onClick={() => setActiveTab(key)}><Icon size={16} /><span>{label}</span></button>)}</nav>
    <section className="panel researcher-tab-panel" role="tabpanel">
      {activeTab === "overview" && <div className="researcher-overview-grid"><div className="researcher-bio"><span className="eyebrow">ACADEMIC BIOGRAPHY</span><h3>About {name.split(" ")[0]}</h3><p>{profile.biography || profile.experience || "No biography has been added to this profile yet."}</p><h3>Research interests</h3><div className="researcher-tag-list">{(profile.researchInterests || []).length ? profile.researchInterests.map((interest) => <span key={interest}>{interest}</span>) : <small>No research interests recorded.</small>}</div></div><dl className="researcher-facts"><Fact label="Employee ID" value={profile.employeeId} /><Fact label="Academic rank" value={profile.academicRank} /><Fact label="College" value={profile.college} /><Fact label="Department" value={profile.department || profile.user.department} /><Fact label="Campus" value={profile.campus} /><Fact label="Email" value={canViewEmail ? profile.user.email : "Available to authorized viewers"} /><Fact label="ORCID iD" value={profile.orcid} /></dl><div className="researcher-qualifications"><h3>Qualifications</h3>{profile.qualifications?.length ? <ul>{profile.qualifications.map((qualification) => <li key={qualification}>{qualification}</li>)}</ul> : <p>No qualifications recorded.</p>}</div></div>}
      {activeTab === "publications" && <RecordList items={publications} empty="No publications are linked to this researcher." render={(item) => <article className="profile-record-row" key={item._id}><span className="profile-record-icon"><BookOpen size={18} /></span><div><h3>{item.title}</h3><p>{[item.authors?.join(", "), item.journal, item.year].filter(Boolean).join(" · ")}</p>{item.doi && <small>DOI: {item.doi}</small>}</div></article>} />}
      {activeTab === "projects" && <RecordList items={projects} empty="No projects are linked to this researcher." render={(item) => <article className="profile-record-row" key={item._id}><span className="profile-record-icon"><FlaskConical size={18} /></span><div><h3>{item.title}</h3><p>{item.projectNumber || "Project"} · {statusLabel(item.status)} · {dateLabel(item.startDate)} to {dateLabel(item.endDate)}</p><div className="profile-project-progress"><span style={{ width: `${item.progress || 0}%` }} /></div></div><b>{item.progress || 0}%</b></article>} />}
      {activeTab === "activities" && <RecordList items={activities} empty="No research activities have been recorded." render={(item) => <article className="profile-record-row" key={item._id}><span className="profile-record-icon"><GraduationCap size={18} /></span><div><h3>{item.action?.replaceAll(".", " ") || "Research activity"}</h3><p>{item.targetType || "Research record"} · {dateLabel(item.createdAt)}</p></div></article>} />}
      {activeTab === "collaborations" && <RecordList items={collaborations} empty="No project collaborations are recorded." render={(item) => <article className="profile-record-row" key={item._id}><span className="profile-record-icon"><Handshake size={18} /></span><div><h3>{item.title || item.partnerInstitution}</h3><p>{item.partnerInstitution} · {statusLabel(item.status)}</p></div></article>} />}
      {activeTab === "documents" && <RecordList items={documents} empty="No documents are available to this viewer." render={(item) => <article className="profile-record-row" key={item._id}><span className="profile-record-icon"><FileText size={18} /></span><div><h3>{item.originalName}</h3><p>{item.category || "Research document"} · {dateLabel(item.createdAt)}</p></div><button className="icon-button" aria-label={`Download ${item.originalName}`} onClick={() => downloadDocument(item)}><Download size={17} /></button></article>} />}
      {activeTab === "outputs" && <div className="research-output-summary"><div><BookOpen size={20} /><strong>{publications.length}</strong><span>Scholarly publications</span></div><div><FlaskConical size={20} /><strong>{projects.length}</strong><span>Research projects</span></div><div><Handshake size={20} /><strong>{collaborations.length}</strong><span>Collaborations</span></div><div><FileText size={20} /><strong>{documents.length}</strong><span>Accessible documents</span></div></div>}
    </section>
  </div>;
}

function Fact({ label, value }) {
  return <div><dt>{label}</dt><dd>{value || "Not recorded"}</dd></div>;
}

function RecordList({ items, empty, render }) {
  return items.length ? <div className="researcher-record-list">{items.map(render)}</div> : <div className="researcher-empty">{empty}</div>;
}