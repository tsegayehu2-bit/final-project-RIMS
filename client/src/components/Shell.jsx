import { Fragment, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Bell, BookOpen, Building2, ChartNoAxesCombined, CheckSquare, ClipboardList, FileText, FlaskConical, FolderKanban, LayoutDashboard, LogOut, MapPinned, Megaphone, Menu, Search, Settings, UserRound, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";

const navItems = [
  { group: "WORKSPACE", to: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { group: "RESEARCH", to: "/app/proposals", label: "Proposals", icon: ClipboardList },
  { group: "RESEARCH", to: "/app/proposals?view=board", label: "Approvals", icon: CheckSquare },
  { group: "RESEARCH", to: "/app/projects", label: "Projects", icon: FolderKanban },
  { group: "RESEARCH", to: "/app/ethicsApplications", label: "Ethics review", icon: FileText },
  { group: "RESEARCH", to: "/app/fundingOpportunities", label: "Funding opportunities", icon: ChartNoAxesCombined },
  { group: "RESEARCH", to: "/app/grantApplications", label: "Grant applications", icon: ClipboardList },
  { group: "RESEARCH", to: "/app/budgets", label: "Approved budgets", icon: ChartNoAxesCombined, roles: ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"] },
  { group: "RESEARCH", to: "/app/budgetInstallments", label: "Budget installments", icon: ChartNoAxesCombined, roles: ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"] },
  { group: "RESEARCH", to: "/app/withdrawalRequests", label: "Withdrawal requests", icon: ChartNoAxesCombined },
  { group: "RESEARCH", to: "/app/advanceSettlements", label: "Advance settlements", icon: ChartNoAxesCombined },
  { group: "RESEARCH", to: "/app/paymentRequests", label: "Payments", icon: ChartNoAxesCombined, roles: ["super_admin", "directorate_admin", "finance_officer", "management"] },
  { group: "RESEARCH", to: "/app/progressReports", label: "Monitoring and evaluation", icon: ClipboardList },
  { group: "RESEARCH", to: "/app/finalReports", label: "Final reports", icon: FileText },
  { group: "RESEARCH", to: "/app/extensionRequests", label: "Project extensions", icon: ClipboardList },
  { group: "RESEARCH", to: "/app/transferRequests", label: "PI transfers", icon: Users },
  { group: "RESEARCH", to: "/app/suspensionRequests", label: "Suspensions", icon: ClipboardList },
  { group: "RESEARCH", to: "/app/terminationRequests", label: "Terminations", icon: ClipboardList },
  { group: "DIRECTORY", to: "/app/researchers", label: "Researchers", icon: Users },
  { group: "DIRECTORY", to: "/app/researchAreas", label: "Research areas", icon: FlaskConical },
  { group: "DIRECTORY", to: "/app/publications", label: "Publications", icon: BookOpen },
  { group: "DIRECTORY", to: "/app/collaborations", label: "Collaborations", icon: Users },
  { group: "RECORDS", to: "/app/milestones", label: "Milestones", icon: CheckSquare },
  { group: "RECORDS", to: "/app/expenditures", label: "Expenditures", icon: ChartNoAxesCombined, roles: ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"] },
  { group: "RECORDS", to: "/app/documents", label: "Documents", icon: FileText },
  { group: "RECORDS", to: "/app/reports", label: "Reports", icon: ChartNoAxesCombined, roles: ["super_admin", "directorate_admin", "research_coordinator", "management", "finance_officer"] },
  { group: "ADMINISTRATION", to: "/app/announcements", label: "Announcements", icon: Megaphone, roles: ["super_admin", "directorate_admin", "research_coordinator"] },
  { group: "ADMINISTRATION", to: "/app/campuses", label: "Campuses", icon: MapPinned },
  { group: "ADMINISTRATION", to: "/app/colleges", label: "Colleges", icon: Building2 },
  { group: "ADMINISTRATION", to: "/app/departments", label: "Departments", icon: Building2 },
  { group: "ADMINISTRATION", to: "/app/notifications", label: "Notifications", icon: Bell },
  { group: "ADMINISTRATION", to: "/app/workflow", label: "Settings", icon: Settings, roles: ["super_admin"] }
];

export default function Shell() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const visibleNavItems = navItems.filter((item) => !item.roles || item.roles.includes(user?.role));

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setSearchResults([]);
      setSearchBusy(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchBusy(true);
      const endpoints = [
        ["proposals", "/proposals"],
        ["projects", "/projects"],
        ["researchers", "/researchers/directory"],
        ["publications", "/publications"]
      ];
      const groups = await Promise.all(endpoints.map(async ([resource, endpoint]) => {
        try {
          const { data } = await api.get(endpoint, { params: { search: term, limit: 4 } });
          return (data.items || []).map((item) => ({
            resource,
            title: item.title || item.name || "Research record",
            subtitle: item.department || item.status?.replaceAll("_", " ") || item.journal || "University research",
            searchValue: item.title || item.name || term
          }));
        } catch { return []; }
      }));
      if (!cancelled) {
        setSearchResults(groups.flat().slice(0, 8));
        setSearchBusy(false);
      }
    }, 220);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);

  async function signOut() {
    await logout();
    navigate("/");
  }
  function openSearchResult(result) {
    navigate(`/app/${result.resource}?search=${encodeURIComponent(result.searchValue)}`);
    setQuery("");
    setSearchResults([]);
  }
  return (
    <div className="app-shell">
      {open && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <Link to="/app" className="brand"><img className="brand-mark" src="/mau-logo.jpg" alt="" aria-hidden="true" /><span><b>MAU-RIMS</b><small>Mekdela Amba University</small></span></Link>
        <nav className="side-nav">
          {visibleNavItems.map(({ group, to, label, icon: Icon, exact }, index) => <Fragment key={to}>
            {(index === 0 || visibleNavItems[index - 1].group !== group) && <div className="side-label">{group}</div>}
            <NavLink to={to} end={exact} onClick={() => setOpen(false)} className={({ isActive }) => {
              const isBoardLink = to.includes("view=board");
              const isBoardView = location.pathname === "/app/proposals" && new URLSearchParams(location.search).get("view") === "board";
              const active = isBoardLink ? isBoardView : isActive && !(to === "/app/proposals" && isBoardView);
              return `nav-link ${active ? "nav-active" : ""}`;
            }}><Icon size={18} /><span>{label}</span></NavLink>
          </Fragment>)}
          {["super_admin", "directorate_admin"].includes(user?.role) && <><div className="side-label">ADMINISTRATION</div><NavLink to="/app/users" onClick={() => setOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><Users size={18} /><span>Users</span></NavLink></>}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-chip"><span className="avatar">{user?.name?.slice(0, 1).toUpperCase()}</span><div className="user-meta"><b>{user?.name}</b><small>{user?.role?.replaceAll("_", " ")}</small></div></div>
          <NavLink to="/app/profile" onClick={() => setOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><UserRound size={18} /><span>My profile</span></NavLink>
          <button className="nav-link signout" onClick={signOut}><LogOut size={18} /><span>Sign out</span></button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="topbar-title"><span className="eyebrow">MEKDELA AMBA UNIVERSITY</span><h1>Research and Grant Administration</h1></div>
          <div className="global-search"><Search size={17} /><input aria-label="Search research records" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search proposals, projects, researchers…" />
            {query.trim().length >= 2 && <div className="global-search-results" role="listbox">{searchBusy && <span className="global-search-empty">Searching records…</span>}{!searchBusy && searchResults.length === 0 && <span className="global-search-empty">No matching records found.</span>}{searchResults.map((result, index) => <button type="button" role="option" key={`${result.resource}-${index}`} onClick={() => openSearchResult(result)}><b>{result.title}</b><small>{result.resource} · {result.subtitle}</small></button>)}</div>}
          </div>
          <Link className="top-user top-notifications" to="/app/notifications" aria-label="Notifications"><Bell size={18} /><span>Notifications</span></Link>
          <Link className="top-profile" to="/app/profile" aria-label={`Profile for ${user?.name || "user"}`}><span className="avatar">{user?.name?.slice(0, 1).toUpperCase()}</span><span>{user?.name}</span><UserRound size={15} /></Link>
        </header>
        <section className="page-content"><Outlet /></section>
      </main>
    </div>
  );
}
