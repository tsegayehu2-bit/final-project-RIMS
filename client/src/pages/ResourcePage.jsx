import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowUpDown, Building2, Check, CheckCircle2, ChevronLeft, ChevronRight, Eye, Plus, Search, Trash2, X } from "lucide-react";
import PageHeader from "../components/common/PageHeader.jsx";
import { api, getErrorMessage } from "../services/api.js";

const definitions = {
  proposals: { title: "Research proposals", description: "Prepare, submit, and track proposal reviews.", fields: [["title", "Proposal title", "text", true], ["researchArea", "Research area", "area", true], ["college", "College", "text", true], ["department", "Department", "text", true], ["coInvestigators", "Co-investigators (comma-separated)", "list", false], ["abstract", "Abstract", "textarea", true], ["background", "Background", "textarea", false], ["problemStatement", "Problem statement", "textarea", false], ["generalObjective", "General objective", "textarea", false], ["specificObjectives", "Specific objectives (comma-separated)", "list", false], ["methodology", "Research methodology", "textarea", false], ["expectedOutcomes", "Expected outcomes", "textarea", false], ["requestedBudget", "Requested budget (ETB)", "number", true], ["startDate", "Start date", "date", false], ["endDate", "End date", "date", false], ["keywords", "Keywords (comma-separated)", "list", false], ["attachment", "Proposal attachment", "document", false]], columns: ["proposalNumber", "title", "researchArea", "status"], createRoles: ["principal_investigator", "research_coordinator", "directorate_admin", "super_admin"] },
  projects: { title: "Research projects", description: "Monitor approved projects, budgets, and progress.", fields: [["title", "Project title", "text", true], ["proposal", "Approved proposal", "approvedProposal", true], ["approvedBudget", "Approved budget (ETB)", "number", false], ["fundingSource", "Funding source", "text", false], ["description", "Description", "textarea", false], ["objectives", "Project objectives (comma-separated)", "list", false], ["deliverables", "Deliverables (comma-separated)", "list", false], ["startDate", "Start date", "date", false], ["endDate", "End date", "date", false]], columns: ["projectNumber", "title", "status", "progress"], createRoles: ["principal_investigator", "research_coordinator", "directorate_admin", "super_admin"] },
  researchers: { title: "Researchers", description: "Academic profiles, expertise, and institutional affiliations.", fields: [["user", "User account", "user", true], ["employeeId", "Employee ID", "text", false], ["profilePhotoUrl", "Profile photograph URL", "url", false], ["college", "College", "text", false], ["department", "Department", "text", true], ["campus", "Campus", "text", false], ["academicRank", "Academic rank", "text", false], ["specialization", "Research specialization", "text", false], ["qualifications", "Qualifications (comma-separated)", "list", false], ["researchInterests", "Research interests (comma-separated)", "list", false], ["biography", "Academic biography", "textarea", false], ["orcid", "ORCID iD", "text", false], ["experience", "Research experience", "textarea", false]], columns: ["user", "academicRank", "department", "specialization"], createRoles: ["research_coordinator", "directorate_admin", "super_admin"] },
  publications: { title: "Publications", description: "Record and discover university research outputs.", fields: [["title", "Publication title", "text", true], ["authors", "Authors (comma-separated)", "list", false], ["journal", "Journal", "text", false], ["year", "Publication year", "number", false], ["type", "Publication type", "text", false], ["doi", "DOI", "text", false], ["keywords", "Keywords (comma-separated)", "list", false], ["abstract", "Abstract", "textarea", false]], columns: ["title", "journal", "year", "doi"], createRoles: ["principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"] },
  ethicsApplications: { title: "Ethics applications", description: "Submit applications for ethics review and follow decisions.", fields: [["title", "Application title", "text", true], ["proposal", "Related proposal", "proposal", false], ["riskLevel", "Research risk classification", "select:low,moderate,high", true], ["participantInformation", "Participant information", "textarea", false], ["consentDocument", "Consent document", "document", false], ["description", "Study summary", "textarea", true]], columns: ["title", "riskLevel", "status", "certificateNumber"], createRoles: ["principal_investigator", "directorate_admin", "super_admin"] },
  budgets: { title: "Funding and grants", description: "Track funding sources, approved allocations, and expenditure.", fields: [["title", "Budget record", "text", true], ["project", "Project", "project", true], ["category", "Category", "text", true], ["fundingSource", "Funding source", "text", false], ["amount", "Allocated amount (ETB)", "number", true], ["fiscalYear", "Fiscal year", "text", false]], columns: ["title", "category", "fundingSource", "amount", "fiscalYear"], createRoles: ["finance_officer", "directorate_admin", "super_admin"] },
  fundingOpportunities: { title: "Funding opportunities", description: "Manage open and upcoming research grant calls.", fields: [["title", "Opportunity title", "text", true], ["fundingSource", "Funding source", "text", true], ["amount", "Maximum award (ETB)", "number", false], ["openDate", "Opening date", "date", false], ["deadline", "Application deadline", "date", false], ["eligibility", "Eligibility requirements", "textarea", false], ["status", "Opportunity status", "select:upcoming,open,closed,awarded", true]], columns: ["title", "fundingSource", "amount", "deadline", "status"], createRoles: ["research_coordinator", "directorate_admin", "super_admin"] },
  grantApplications: { title: "Grant applications", description: "Prepare and track applications against university funding calls.", fields: [["title", "Application title", "text", true], ["opportunity", "Funding opportunity", "opportunity", true], ["proposal", "Related proposal", "proposal", false], ["requestedAmount", "Requested amount (ETB)", "number", true], ["description", "Application summary", "textarea", false]], columns: ["title", "opportunity", "requestedAmount", "status"], createRoles: ["principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"] },
  announcements: { title: "Research announcements", description: "Publish verified research news and institutional notices.", fields: [["title", "Announcement title", "text", true], ["body", "Announcement", "textarea", true], ["status", "Publication status", "select:draft,published", true], ["publishedAt", "Publish date", "date", false], ["expiresAt", "Expiry date", "date", false]], columns: ["title", "status", "publishedAt", "expiresAt"], createRoles: ["research_coordinator", "directorate_admin", "super_admin"] },
  departments: { title: "Departments", description: "University departments and their college affiliations.", fields: [["name", "Department name", "text", true], ["college", "College", "text", true], ["campus", "Campus", "text", false]], columns: ["name", "college", "campus"], createRoles: ["directorate_admin", "super_admin"] },
  campuses: { title: "University campuses", description: "Manage campus locations and institutional contact information.", fields: [["name", "Campus name", "text", true], ["code", "Campus code", "text", true], ["location", "Campus location", "text", true], ["description", "Campus description", "textarea", false], ["contactEmail", "Campus contact email", "email", false], ["phone", "Campus phone number", "tel", false], ["status", "Campus status", "select:active,inactive", true]], columns: ["name", "code", "location", "contactEmail", "phone", "status"], createRoles: ["directorate_admin", "super_admin"] },
  colleges: { title: "Colleges", description: "Manage colleges and their campus affiliations.", fields: [["name", "College name", "text", true], ["campus", "Campus", "text", true]], columns: ["name", "campus"], createRoles: ["directorate_admin", "super_admin"] },
  researchAreas: { title: "Research areas", description: "Configurable institutional research priorities.", fields: [["name", "Research area", "text", true]], columns: ["name", "active"], createRoles: ["research_coordinator", "directorate_admin", "super_admin"] },
  collaborations: { title: "Collaborations", description: "Research partners and collaborative projects.", fields: [["title", "Collaboration title", "text", true], ["partnerInstitution", "Partner institution", "text", true], ["contactEmail", "Contact email", "email", false]], columns: ["title", "partnerInstitution", "status"], createRoles: ["research_coordinator", "directorate_admin", "super_admin"] },
  progressReports: { title: "Progress reports", description: "Submit regular project progress reports.", fields: [["title", "Report title", "text", true], ["project", "Project", "project", true], ["period", "Reporting period", "text", true], ["progress", "Progress (%)", "number", true], ["accomplishments", "Accomplishments", "textarea", false], ["challenges", "Challenges", "textarea", false], ["nextSteps", "Next steps", "textarea", false]], columns: ["title", "period", "progress", "status"], createRoles: ["principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"] },
  milestones: { title: "Project milestones", description: "Track planned and completed project deliverables.", fields: [["title", "Milestone", "text", true], ["project", "Project", "project", true], ["description", "Details", "textarea", false], ["dueDate", "Due date", "date", false]], columns: ["title", "dueDate", "status"], createRoles: ["principal_investigator", "research_coordinator", "directorate_admin", "super_admin"] },
  expenditures: { title: "Expenditures", description: "Record and track project expenditure requests.", fields: [["title", "Expense description", "text", true], ["project", "Project", "project", true], ["category", "Category", "text", true], ["amount", "Amount", "number", true], ["incurredAt", "Date incurred", "date", false]], columns: ["title", "category", "amount", "status"], createRoles: ["finance_officer", "directorate_admin", "super_admin"] },
  budgetCategories: { title: "Budget categories", description: "Institutional budget codes and categories.", fields: [["name", "Category name", "text", true], ["code", "Budget code", "text", true], ["active", "Active", "checkbox", false], ["description", "Description", "textarea", false]], columns: ["name", "code", "active"], createRoles: ["finance_officer", "directorate_admin", "super_admin"] },
  budgetInstallments: { title: "Budget installments", description: "Track approved project installments and releases.", fields: [["title", "Installment title", "text", false], ["project", "Project", "project", true], ["budget", "Budget record", "text", false], ["installmentNumber", "Installment number", "number", true], ["amount", "Installment amount (ETB)", "number", true], ["dueDate", "Due date", "date", false]], columns: ["title", "project", "installmentNumber", "amount", "status"], createRoles: ["finance_officer", "directorate_admin", "super_admin"] },
  withdrawalRequests: { title: "Withdrawal requests", description: "Submit and review project fund withdrawals.", fields: [["title", "Request title", "text", false], ["project", "Project", "project", true], ["installment", "Budget installment", "text", false], ["amount", "Requested amount (ETB)", "number", true], ["purpose", "Purpose", "textarea", true]], columns: ["title", "project", "amount", "status"], createRoles: ["principal_investigator", "co_researcher", "finance_officer", "directorate_admin", "super_admin"] },
  advanceSettlements: { title: "Advance settlements", description: "Record advances, used funds, balances, and returns.", fields: [["title", "Settlement title", "text", false], ["project", "Project", "project", true], ["settlementDate", "Settlement date", "date", true], ["previousAdvance", "Previous advance (ETB)", "number", false], ["usedAmount", "Used amount (ETB)", "number", false], ["remainingAmount", "Remaining amount (ETB)", "number", false], ["returnedAmount", "Returned amount (ETB)", "number", false]], columns: ["project", "settlementDate", "usedAmount", "returnedAmount", "status"], createRoles: ["principal_investigator", "co_researcher", "finance_officer", "directorate_admin", "super_admin"] },
  paymentRequests: { title: "Payment requests", description: "Request finance verification and record external transactions.", fields: [["title", "Payment request", "text", false], ["project", "Project", "project", true], ["amount", "Payment amount (ETB)", "number", true], ["supportingDocument", "Supporting document", "document", false], ["description", "Payment details", "textarea", false]], columns: ["project", "amount", "status", "createdAt"], createRoles: ["principal_investigator", "co_researcher", "finance_officer", "directorate_admin", "super_admin"] },
  finalReports: { title: "Final research reports", description: "Submit completion details and final financial settlement.", fields: [["title", "Final report title", "text", false], ["project", "Project", "project", true], ["completionDetails", "Completion details", "textarea", true], ["completionDate", "Completion date", "date", false], ["document", "Report document", "document", false], ["financialSettlement", "Financial settlement (JSON)", "textarea", false]], columns: ["project", "completionDate", "status"], createRoles: ["principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"] },
  extensionRequests: { title: "Project extension requests", description: "Request institutional review of project end-date changes.", fields: [["title", "Request title", "text", false], ["project", "Project", "project", true], ["requestedEndDate", "Requested end date", "date", true], ["reason", "Reason", "textarea", true], ["supportingDocument", "Supporting document", "document", false]], columns: ["project", "requestedEndDate", "status", "createdAt"], createRoles: ["principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"] },
  transferRequests: { title: "PI transfer requests", description: "Request review before transferring principal investigator responsibility.", fields: [["title", "Transfer request", "text", false], ["project", "Project", "project", true], ["proposedPi", "Proposed PI", "user", true], ["reason", "Reason", "textarea", true], ["supportingDocument", "Supporting document", "document", false]], columns: ["project", "proposedPi", "status", "createdAt"], createRoles: ["principal_investigator", "directorate_admin", "super_admin", "research_coordinator"] },
  suspensionRequests: { title: "Project suspension requests", description: "Request review and effective-date planning for project suspension.", fields: [["title", "Suspension request", "text", false], ["project", "Project", "project", true], ["reason", "Reason", "textarea", true], ["effectiveDate", "Effective date", "date", false]], columns: ["project", "effectiveDate", "status", "createdAt"], createRoles: ["principal_investigator", "research_coordinator", "directorate_admin", "super_admin"] },
  terminationRequests: { title: "Project termination requests", description: "Request institutional review of project termination.", fields: [["title", "Termination request", "text", false], ["project", "Project", "project", true], ["reason", "Reason", "textarea", true], ["effectiveDate", "Effective date", "date", false], ["financialImplications", "Financial implications", "textarea", false]], columns: ["project", "effectiveDate", "status", "createdAt"], createRoles: ["principal_investigator", "research_coordinator", "directorate_admin", "super_admin"] },
  notifications: { title: "Notifications", description: "Updates and requests related to your research.", fields: [["recipient", "Recipient", "user", true], ["message", "Message", "textarea", true], ["link", "Related link", "text", false]], columns: ["message", "createdAt", "readAt"], createRoles: ["directorate_admin", "super_admin"] }
};

const statusOptions = {
  proposals: ["draft", "submitted", "department_screening", "college_review", "directorate_review", "revision_required", "approved", "rejected"],
  projects: ["planned", "active", "extended", "on_hold", "transferred", "suspended", "terminated", "completed", "cancelled"],
  ethicsApplications: ["draft", "submitted", "under_review", "revision_required", "approved", "rejected"],
  campuses: ["active", "inactive"],
  progressReports: ["submitted", "reviewed", "revision_required"],
  milestones: ["pending", "in_progress", "completed", "delayed"],
  expenditures: ["pending", "approved", "rejected"],
  fundingOpportunities: ["upcoming", "open", "closed", "awarded"],
  grantApplications: ["draft", "submitted", "under_review", "awarded", "rejected"],
  collaborations: ["proposed", "active", "completed"],
  announcements: ["draft", "published"]
};

const labelFor = (key) => key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
const displayValue = (value) => {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleDateString();
  if (Array.isArray(value)) return value.map(displayValue).join(", ");
  if (typeof value === "object") return value.title || value.name || value.fundingSource || value.email || value._id || JSON.stringify(value);
  return String(value);
};

export default function ResourcePage() {
  const { resource } = useParams();
  const [searchParams] = useSearchParams();
  const config = definitions[resource];
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [campusStats, setCampusStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [view, setView] = useState(searchParams.get("view") === "board" ? "board" : "table");
  const [sort, setSort] = useState("createdAt");
  const [order, setOrder] = useState("desc");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [detailsTarget, setDetailsTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [relationOptions, setRelationOptions] = useState({});
  const [assignmentTarget, setAssignmentTarget] = useState(null);
  const [reviewerOptions, setReviewerOptions] = useState([]);
  const [selectedReviewerIds, setSelectedReviewerIds] = useState([]);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [ethicsAssignmentTarget, setEthicsAssignmentTarget] = useState(null);
  const [ethicsReviewerOptions, setEthicsReviewerOptions] = useState([]);
  const [selectedEthicsReviewerIds, setSelectedEthicsReviewerIds] = useState([]);
  const [ethicsAssignmentBusy, setEthicsAssignmentBusy] = useState(false);
  const [teamTarget, setTeamTarget] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [newMemberId, setNewMemberId] = useState("");
  const [teamBusy, setTeamBusy] = useState(false);

  useEffect(() => {
    setSearch(searchParams.get("search") || "");
    setView(searchParams.get("view") === "board" ? "board" : "table");
    setStatusFilter(searchParams.get("status") || "");
    setPage(1);
  }, [searchParams]);

  useEffect(() => { api.get("/auth/me").then(({ data }) => setCurrentUser(data.user)).catch(() => setCurrentUser(null)); }, []);
  useEffect(() => {
    if (!formOpen || !config) return;
    const needed = [...new Set(config.fields.map(([, , type]) => type).filter((type) => ["project", "proposal", "approvedProposal", "user", "area", "document", "opportunity"].includes(type)))];
    Promise.all(needed.map(async (type) => {
      const endpoint = type === "project" ? "/projects" : type === "user" ? resource === "researchers" ? "/researchers/accounts" : "/users" : type === "area" ? "/researchAreas" : type === "document" ? "/documents" : type === "opportunity" ? "/fundingOpportunities" : "/proposals";
      const params = { limit: 100 };
      if (type === "approvedProposal") params.status = "approved";
      if (type === "opportunity") params.status = "open";
      const { data } = await api.get(endpoint, { params });
      return [type, data.items || []];
    })).then((entries) => {
      setRelationOptions(Object.fromEntries(entries));
    }).catch((requestError) => setError(getErrorMessage(requestError)));
  }, [formOpen, resource]);
  async function load(requestedPage = page) {
    if (!config) return;
    setLoading(true);
    setError("");
    try {
      const params = { page: requestedPage, limit: view === "board" ? 100 : 10, search: search || undefined, status: statusFilter || undefined, sort, order };
      if (resource === "campuses") {
        const [result, activeResult, inactiveResult] = await Promise.all([
          api.get("/campuses", { params }),
          api.get("/campuses", { params: { status: "active", limit: 1 } }),
          api.get("/campuses", { params: { status: "inactive", limit: 1 } })
        ]);
        setItems(result.data.items);
        setPages(result.data.pages || 1);
        setCampusStats({ total: (activeResult.data.total || 0) + (inactiveResult.data.total || 0), active: activeResult.data.total || 0, inactive: inactiveResult.data.total || 0 });
      } else {
        const { data } = await api.get(`/${resource}`, { params });
        setItems(data.items);
        setPages(data.pages || 1);
      }
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setLoading(false); }
  }
  async function openTeam(project) {
    try {
      const [membersResult, directoryResult] = await Promise.all([
        api.get(`/projects/${project._id}/members`),
        api.get("/researchers/directory")
      ]);
      setTeamMembers(membersResult.data.items);
      setDirectory(directoryResult.data.items);
      setNewMemberId("");
      setTeamTarget(project);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function addTeamMember(event) {
    event.preventDefault();
    if (!teamTarget || !newMemberId) return;
    setTeamBusy(true);
    setError("");
    try {
      await api.post(`/projects/${teamTarget._id}/members`, { userId: newMemberId });
      await openTeam(teamTarget);
      setNotice("Researcher added to the project team.");
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setTeamBusy(false); }
  }
  async function removeTeamMember(userId) {
    if (!teamTarget || !window.confirm("Remove this researcher from the project team?")) return;
    try {
      await api.delete(`/projects/${teamTarget._id}/members/${userId}`);
      await openTeam(teamTarget);
      setNotice("Researcher removed from the project team.");
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [resource, page, search, statusFilter, sort, order, view]);

  if (!config) return <div className="alert alert-error">This section is not available in the workspace.</div>;
  const canCreate = currentUser && config.createRoles.includes(currentUser.role);
  const canDelete = currentUser && config.createRoles.includes(currentUser.role)
    && ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"].includes(currentUser.role);
  const canEdit = currentUser && config.createRoles.includes(currentUser.role);
  async function createRecord(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    for (const [key, value] of Object.entries(values)) {
      const field = config.fields.find(([name]) => name === key);
      if (field?.[2] === "list") {
        values[key] = value.split(",").map((entry) => entry.trim()).filter(Boolean);
        continue;
      }
      if (value === "" && (!editingItem || ["number", "date", "project", "proposal", "approvedProposal", "user", "area", "document", "opportunity"].includes(field?.[2]))) {
        delete values[key];
        continue;
      }
      if (field?.[2] === "number") values[key] = Number(value);
    }
    try {
      if (editingItem) {
        await api.put(`/${resource}/${editingItem._id}`, values);
        setNotice("Record updated successfully.");
      } else {
        await api.post(`/${resource}`, values);
        setNotice("Record created successfully.");
      }
      setFormOpen(false);
      setEditingItem(null);
      form.reset();
      if (!editingItem) setPage(1);
      await load(editingItem ? page : 1);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setBusy(false); }
  }
  async function deleteItem(item) {
    if (!window.confirm(`Delete "${item.title || item.name || "this record"}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/${resource}/${item._id}`);
      setNotice("Record deleted.");
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function submitProposal(item) {
    try {
      await api.post(`/proposals/${item._id}/submit`);
      setNotice("Proposal submitted for review.");
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function submitGrantApplication(item) {
    try {
      await api.post(`/grantApplications/${item._id}/submit`);
      setNotice("Grant application submitted for review.");
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function reviewGrantApplication(item, decision) {
    const comments = window.prompt(decision === "rejected" ? "Document the reason for rejection:" : "Optional review comments:");
    if (comments === null) return;
    if (decision === "rejected" && !comments.trim()) return setError("A documented reason is required to reject a grant application.");
    try {
      await api.post(`/grantApplications/${item._id}/review`, { decision, comments });
      setNotice(`Grant application ${decision.replaceAll("_", " ")}.`);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function reviewProposal(item, decision) {
    const comments = window.prompt(`Optional comments for ${decision}:`) || "";
    if (decision === "reject" && !comments.trim()) return setError("A documented reason is required to reject a proposal.");
    try {
      await api.post(`/proposals/${item._id}/review`, { decision, comments });
      setNotice(`Proposal ${decision === "revision" ? "returned for revision" : `${decision}d`}.`);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function assignReviewer(item) {
    try {
      const { data: workflow } = await api.get("/workflow/proposals");
      const roles = workflow.stageRoles[item.status] || [];
      const results = await Promise.all(roles.map((role) => api.get("/users", { params: { role, limit: 100 } })));
      const uniqueReviewers = new Map(results.flatMap((result) => result.data.items).map((reviewer) => [reviewer._id, reviewer]));
      setReviewerOptions([...uniqueReviewers.values()]);
      setSelectedReviewerIds(item.assignments?.filter((assignment) => assignment.stage === item.status).map((assignment) => assignment.reviewer) || []);
      setAssignmentTarget(item);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function saveReviewers(event) {
    event.preventDefault();
    if (!assignmentTarget || selectedReviewerIds.length === 0) return;
    setAssignmentBusy(true);
    setError("");
    try {
      await api.post(`/proposals/${assignmentTarget._id}/assign`, { stage: assignmentTarget.status, reviewerIds: selectedReviewerIds });
      setNotice(`Assigned ${selectedReviewerIds.length} reviewer${selectedReviewerIds.length === 1 ? "" : "s"}.`);
      setAssignmentTarget(null);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setAssignmentBusy(false); }
  }
  async function registerProject(proposal) {
    try {
      await api.post("/projects", { title: proposal.title, proposal: proposal._id, principalInvestigator: proposal.owner });
      setNotice("Project registered from the approved proposal.");
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function reviewEthics(item, decision) {
    const comments = window.prompt(decision === "reject" ? "Document the reason for rejection:" : `Optional comments for ${decision}:`);
    if (comments === null) return;
    if (decision === "reject" && !comments.trim()) return setError("A documented reason is required to reject an ethics application.");
    try {
      await api.post(`/ethicsApplications/${item._id}/review`, { decision, comments });
      setNotice(`Ethics application ${decision === "revision" ? "returned for revision" : `${decision}d`}.`);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function assignEthicsReviewers(item) {
    try {
      const { data } = await api.get("/users", { params: { role: "ethics_reviewer", limit: 100 } });
      setEthicsReviewerOptions(data.items || []);
      setSelectedEthicsReviewerIds(item.assignedReviewers?.map((reviewer) => String(reviewer._id || reviewer)) || []);
      setEthicsAssignmentTarget(item);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function saveEthicsReviewers(event) {
    event.preventDefault();
    if (!ethicsAssignmentTarget || selectedEthicsReviewerIds.length === 0) return;
    setEthicsAssignmentBusy(true);
    setError("");
    try {
      await api.post(`/ethicsApplications/${ethicsAssignmentTarget._id}/assign`, { reviewerIds: selectedEthicsReviewerIds });
      setNotice("Ethics reviewers assigned.");
      setEthicsAssignmentTarget(null);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setEthicsAssignmentBusy(false); }
  }
  async function reviewProgress(item) {
    const feedback = window.prompt("Enter coordinator feedback:");
    if (!feedback) return;
    try {
      await api.post(`/progressReports/${item._id}/review`, { decision: "reviewed", feedback });
      setNotice("Progress report reviewed.");
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function reviewExpenditure(item, decision) {
    const comment = window.prompt(`Optional decision comment for ${decision}:`) || "";
    try {
      await api.post(`/expenditures/${item._id}/review`, { decision, comment });
      setNotice(`Expenditure ${decision}.`);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }
  async function markNotificationRead(item) {
    try {
      await api.patch(`/notifications/${item._id}/read`);
      await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  }

  const columns = config.columns;
  return <div className={`page-stack ${resource === "campuses" ? "campus-management-page" : ""}`}>
    <PageHeader
      eyebrow={resource === "campuses" ? "UNIVERSITY ADMINISTRATION" : "RESEARCH WORKSPACE"}
      title={config.title}
      description={config.description}
      breadcrumbs={[{ label: "Home", to: "/app", current: false }, { label: config.title, to: `/app/${resource}`, current: true }]}
      actions={canCreate ? <button className="button button-primary" onClick={() => { setEditingItem(null); setFormOpen(!formOpen); }}><Plus size={17} /> {resource === "campuses" ? "Register campus" : "New record"}</button> : null}
    />
    {notice && <div className="alert alert-success"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {error && <div className="alert alert-error">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {resource === "campuses" && <div className="campus-summary-grid" aria-label="Campus summary">
      <div className="campus-summary-card"><span className="campus-summary-icon"><Building2 size={19} /></span><span className="campus-summary-label">Total campuses</span><strong>{campusStats.total.toLocaleString()}</strong><small>Registered university locations</small></div>
      <div className="campus-summary-card"><span className="campus-summary-icon campus-summary-positive"><CheckCircle2 size={19} /></span><span className="campus-summary-label">Active campuses</span><strong>{campusStats.active.toLocaleString()}</strong><small>Available for university operations</small></div>
      <div className="campus-summary-card"><span className="campus-summary-icon campus-summary-neutral"><Building2 size={19} /></span><span className="campus-summary-label">Inactive campuses</span><strong>{campusStats.inactive.toLocaleString()}</strong><small>Retained in the campus directory</small></div>
    </div>}
    {ethicsAssignmentTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEthicsAssignmentTarget(null); }}><section className="panel assignment-modal" role="dialog" aria-modal="true" aria-labelledby="ethics-assignment-title"><div className="panel-heading"><div><h3 id="ethics-assignment-title">Assign ethics reviewers</h3><p className="muted">{ethicsAssignmentTarget.title}</p></div><button type="button" className="icon-button" onClick={() => setEthicsAssignmentTarget(null)} aria-label="Close dialog"><X size={18} /></button></div><form onSubmit={saveEthicsReviewers}><div className="reviewer-options">{ethicsReviewerOptions.map((reviewer) => <label className="reviewer-option" key={reviewer._id}><input type="checkbox" checked={selectedEthicsReviewerIds.includes(String(reviewer._id))} onChange={(event) => setSelectedEthicsReviewerIds((ids) => event.target.checked ? [...ids, String(reviewer._id)] : ids.filter((id) => id !== String(reviewer._id)))} /><span><b>{reviewer.name}</b><small>{reviewer.email} · {reviewer.department || "Ethics reviewer"}</small></span></label>)}{ethicsReviewerOptions.length === 0 && <div className="empty-state">No active ethics reviewers are available.</div>}</div><div className="form-actions"><button type="button" className="button button-quiet" onClick={() => setEthicsAssignmentTarget(null)}>Cancel</button><button className="button button-primary" disabled={ethicsAssignmentBusy || selectedEthicsReviewerIds.length === 0}>{ethicsAssignmentBusy ? "Assigning…" : "Assign reviewers"}</button></div></form></section></div>}
    {detailsTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsTarget(null); }}><section className="panel record-details-modal" role="dialog" aria-modal="true" aria-labelledby="record-details-title"><div className="panel-heading"><div><h3 id="record-details-title">{detailsTarget.title || detailsTarget.name || config.title}</h3><p className="muted">Record details</p></div><button type="button" className="icon-button" onClick={() => setDetailsTarget(null)} aria-label="Close details"><X size={18} /></button></div><dl className="record-details-grid">{Object.entries(detailsTarget).filter(([key]) => !["_id", "__v", "createdBy", "reviewHistory", "history"].includes(key)).map(([key, value]) => <div key={key}><dt>{labelFor(key)}</dt><dd>{displayValue(value)}</dd></div>)}</dl>{(detailsTarget.reviewHistory || detailsTarget.history || []).length > 0 && <div className="record-history"><h4>Review history</h4>{(detailsTarget.reviewHistory || detailsTarget.history).map((entry, index) => <article key={`${entry._id || entry.at || index}`}><b>{labelFor(entry.decision || entry.action || entry.status || "updated")}</b><p>{entry.comments || entry.comment || "No comments recorded."}</p><time>{entry.at ? new Date(entry.at).toLocaleString() : "Date not recorded"}</time></article>)}</div>}</section></div>}
    {assignmentTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAssignmentTarget(null); }}><section className="panel assignment-modal" role="dialog" aria-modal="true" aria-labelledby="assignment-title"><div className="panel-heading"><div><h3 id="assignment-title">Assign proposal reviewer</h3><p className="muted">{assignmentTarget.title} · {labelFor(assignmentTarget.status)}</p></div><button type="button" className="icon-button" onClick={() => setAssignmentTarget(null)} aria-label="Close dialog"><X size={18} /></button></div><form onSubmit={saveReviewers}><div className="reviewer-options">{reviewerOptions.map((reviewer) => <label className="reviewer-option" key={reviewer._id}><input type="checkbox" checked={selectedReviewerIds.includes(reviewer._id)} onChange={(event) => setSelectedReviewerIds((ids) => event.target.checked ? [...ids, reviewer._id] : ids.filter((id) => id !== reviewer._id))} /><span><b>{reviewer.name}</b><small>{reviewer.email} · {reviewer.department || "No department listed"}</small></span></label>)}{reviewerOptions.length === 0 && <div className="empty-state">No active reviewers are available for this stage. Ask an administrator to provision a coordinator account.</div>}</div><div className="form-actions"><button type="button" className="button button-quiet" onClick={() => setAssignmentTarget(null)}>Cancel</button><button className="button button-primary" disabled={assignmentBusy || selectedReviewerIds.length === 0}>{assignmentBusy ? "Assigning…" : "Assign reviewers"}</button></div></form></section></div>}
    {teamTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setTeamTarget(null); }}><section className="panel assignment-modal" role="dialog" aria-modal="true" aria-labelledby="team-title"><div className="panel-heading"><div><h3 id="team-title">Project research team</h3><p className="muted">{teamTarget.title}</p></div><button type="button" className="icon-button" onClick={() => setTeamTarget(null)} aria-label="Close dialog"><X size={18} /></button></div><form className="team-add-form" onSubmit={addTeamMember}><label>Researcher<select value={newMemberId} onChange={(event) => setNewMemberId(event.target.value)} required><option value="">Select a researcher…</option>{directory.filter((person) => !teamMembers.some((member) => member.user?._id === person.userId)).map((person) => <option value={person.userId} key={person.userId}>{person.name} · {person.department || person.campus || "Researcher"}</option>)}</select></label><button className="button button-primary" disabled={teamBusy || !newMemberId}>{teamBusy ? "Adding…" : "Add member"}</button></form><div className="reviewer-options">{teamMembers.map((member) => <div className="reviewer-option" key={member._id}><span><b>{member.user?.name || "Researcher"}</b><small>{member.role?.replaceAll("_", " ")} · {member.user?.department || "No department listed"}</small></span><button className="text-action text-danger" onClick={() => removeTeamMember(member.user?._id)}>Remove</button></div>)}{teamMembers.length === 0 && <div className="empty-state">No co-researchers have been added to this project.</div>}</div></section></div>}
    {formOpen && <form key={editingItem?._id || "new"} className="panel record-form" onSubmit={createRecord}>
      <div className="panel-heading"><div><h3>{editingItem ? (resource === "campuses" ? "Edit campus" : "Edit record") : (resource === "campuses" ? "Register a campus" : "Create a record")}</h3><p className="muted">Fields marked required must be filled in.</p></div><button type="button" className="icon-button" onClick={() => { setFormOpen(false); setEditingItem(null); }}><X size={18} /></button></div>
      <div className="form-grid">{config.fields.map(([name, label, type, required]) => {
        const rawValue = editingItem?.[name];
        const value = type === "date" && rawValue ? new Date(rawValue).toISOString().slice(0, 10) : rawValue?._id || rawValue || "";
        const options = relationOptions[type] || [];
        const staticOptions = type.startsWith("select:") ? type.slice(7).split(",").map((option) => ({ value: option, label: labelFor(option), key: option })) : null;
        const fieldOptions = staticOptions || options.filter((option) => type !== "area" || option.active !== false).map((option) => ({
          value: type === "area" ? option.name : option._id,
          label: option.title || option.name || option.email || option.originalName || `${option.name} (${option.proposalNumber})`,
          key: option._id
        }));
        const isSelect = Boolean(staticOptions) || ["project", "proposal", "approvedProposal", "user", "area", "document", "opportunity"].includes(type);
        return <label key={name} className={type === "textarea" ? "span-two" : ""}>
          {label}{required && <span className="required-mark"> *</span>}
          {type === "textarea" ? <textarea name={name} required={required} rows="4" maxLength="10000" defaultValue={value} /> : isSelect ? <select name={name} required={required} defaultValue={value}>
            <option value="">Select…</option>{fieldOptions.map((option) => <option value={option.value} key={option.key}>{option.label}</option>)}
          </select> : <input name={name} type={type === "list" ? "text" : type} required={required} min={type === "number" ? 0 : undefined} max={name === "progress" ? 100 : undefined} defaultValue={value} />}
        </label>;
      })}</div>
      <div className="form-actions"><button type="button" className="button button-quiet" onClick={() => { setFormOpen(false); setEditingItem(null); }}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : editingItem ? "Save changes" : resource === "proposals" ? "Save draft" : resource === "campuses" ? "Save campus" : "Save record"}</button></div>
    </form>}
    {resource === "proposals" && <div className="proposal-view-switch" role="tablist" aria-label="Proposal views"><button type="button" role="tab" aria-selected={view === "board"} className={view === "board" ? "is-selected" : ""} onClick={() => { setView("board"); setPage(1); }}>Approval board</button><button type="button" role="tab" aria-selected={view === "table"} className={view === "table" ? "is-selected" : ""} onClick={() => { setView("table"); setPage(1); }}>Table</button></div>}
    {resource === "proposals" && view === "board" ? <ProposalBoard items={items} loading={loading} currentUser={currentUser} onSubmit={submitProposal} onAssign={assignReviewer} onReview={reviewProposal} onRegisterProject={registerProject} /> : <section className="panel table-panel">
      <div className="table-toolbar"><div><h3>{resource === "campuses" ? "Campus directory" : "Records"}</h3><span>{loading ? "Updating…" : `${items.length} shown`}</span></div><div className="table-toolbar-filters">{statusOptions[resource] && <select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="">All statuses</option>{statusOptions[resource].map((status) => <option value={status} key={status}>{labelFor(status)}</option>)}</select>}<label className="searchbox"><Search size={17} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={resource === "campuses" ? "Search campuses…" : "Search records…"} /></label></div></div>
      <div className="table-overflow"><table><thead><tr>{columns.map((column) => <th key={column}><button type="button" className="table-sort-button" onClick={() => { setSort(column); setOrder((current) => sort === column && current === "asc" ? "desc" : "asc"); setPage(1); }} aria-label={`Sort by ${labelFor(column)}`}><span>{labelFor(column)}</span><ArrowUpDown size={12} /></button></th>)}<th className="action-head">Actions</th></tr></thead><tbody>
        {items.map((item) => <tr key={item._id}>{columns.map((column) => <td key={column}>{column === "status" ? <span className={`status-badge status-${item[column]}`}>{labelFor(item[column] || "unknown")}</span> : resource === "researchers" && column === "user" ? <Link to={`/app/researchers/${item._id}`} className="researcher-name-link">{displayValue(item[column])}</Link> : displayValue(item[column])}</td>)}<td><div className="row-actions">
          {resource === "proposals" && ["draft", "revision_required"].includes(item.status) && (String(item.owner?._id || item.owner) === String(currentUser?.id) || ["super_admin", "directorate_admin"].includes(currentUser?.role)) && <button className="text-action" onClick={() => submitProposal(item)}>Submit</button>}
          {resource === "proposals" && item.status === "approved" && (String(item.owner?._id || item.owner) === String(currentUser?.id) || ["super_admin", "directorate_admin", "research_coordinator"].includes(currentUser?.role)) && <button className="text-action" onClick={() => registerProject(item)}>Register project</button>}
          {resource === "grantApplications" && item.status === "draft" && (String(item.applicant?._id || item.applicant) === String(currentUser?.id) || ["super_admin", "directorate_admin"].includes(currentUser?.role)) && <button className="text-action" onClick={() => submitGrantApplication(item)}>Submit application</button>}
          {resource === "grantApplications" && ["submitted", "under_review"].includes(item.status) && ["super_admin", "directorate_admin", "research_coordinator", "finance_officer"].includes(currentUser?.role) && <><button className="text-action" onClick={() => reviewGrantApplication(item, item.status === "submitted" ? "under_review" : "awarded")}>{item.status === "submitted" ? "Start review" : "Award"}</button><button className="text-action text-danger" onClick={() => reviewGrantApplication(item, "rejected")}>Reject</button></>}
          {resource === "ethicsApplications" && ["draft", "revision_required"].includes(item.status) && (String(item.owner?._id || item.owner) === String(currentUser?.id) || ["super_admin", "directorate_admin"].includes(currentUser?.role)) && <button className="text-action" onClick={async () => { try { await api.post(`/ethicsApplications/${item._id}/submit`); setNotice("Ethics application submitted."); await load(); } catch (requestError) { setError(getErrorMessage(requestError)); } }}>Submit</button>}
          {resource === "ethicsApplications" && ["submitted", "under_review", "revision_required"].includes(item.status) && ["ethics_reviewer", "directorate_admin", "super_admin"].includes(currentUser?.role) && <><button className="text-action" onClick={() => reviewEthics(item, "approve")}>Approve</button><button className="text-action text-danger" onClick={() => reviewEthics(item, "revision")}>Revise</button><button className="text-action text-danger" onClick={() => reviewEthics(item, "reject")}>Reject</button></>}
          {resource === "ethicsApplications" && ["submitted", "under_review", "revision_required"].includes(item.status) && ["directorate_admin", "super_admin"].includes(currentUser?.role) && <button className="text-action" onClick={() => assignEthicsReviewers(item)}>Assign reviewers</button>}
          {resource === "progressReports" && item.status === "submitted" && ["research_coordinator", "directorate_admin", "super_admin"].includes(currentUser?.role) && <button className="text-action" onClick={() => reviewProgress(item)}>Review report</button>}
          {resource === "expenditures" && item.status === "pending" && ["directorate_admin", "super_admin"].includes(currentUser?.role) && <><button className="text-action" onClick={() => reviewExpenditure(item, "approved")}>Approve</button><button className="text-action text-danger" onClick={() => reviewExpenditure(item, "rejected")}>Reject</button></>}
          <button className="icon-button" aria-label={`View ${item.title || item.name || "record"}`} onClick={() => setDetailsTarget(item)}><Eye size={16} /></button>
          {resource === "notifications" && !item.readAt && <button className="text-action" onClick={() => markNotificationRead(item)}>Mark read</button>}
          {resource === "projects" && (item.principalInvestigator === currentUser?.id || ["super_admin", "directorate_admin", "research_coordinator"].includes(currentUser?.role)) && <button className="text-action" onClick={() => openTeam(item)}>Team</button>}
          {canEdit && resource !== "notifications" && <button className="text-action" onClick={() => { setEditingItem(item); setFormOpen(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>}
          {resource === "proposals" && ((item.status === "submitted" && ["department_coordinator", "super_admin", "directorate_admin"].includes(currentUser?.role)) || (item.status === "department_screening" && ["college_coordinator", "super_admin", "directorate_admin"].includes(currentUser?.role)) || (item.status === "college_review" && ["research_coordinator", "super_admin", "directorate_admin"].includes(currentUser?.role)) || (item.status === "directorate_review" && ["directorate_admin", "super_admin"].includes(currentUser?.role))) && <><button className="text-action" onClick={() => reviewProposal(item, "approve")}>{item.status === "directorate_review" ? "Final approve" : "Approve stage"}</button><button className="text-action text-danger" onClick={() => reviewProposal(item, "revision")}>Revise</button></>}
          {resource === "proposals" && ["submitted", "department_screening", "college_review", "directorate_review"].includes(item.status) && ["super_admin", "directorate_admin"].includes(currentUser?.role) && <button className="text-action" onClick={() => assignReviewer(item)}>Assign reviewer</button>}
          {canDelete && (resource !== "proposals" || item.status === "draft" || ["super_admin", "directorate_admin", "research_coordinator"].includes(currentUser?.role)) && <button className="icon-button danger-icon" aria-label="Delete record" onClick={() => deleteItem(item)}><Trash2 size={16} /></button>}
        </div></td></tr>)}
        {!loading && items.length === 0 && <tr><td colSpan={columns.length + 1}><div className="empty-state">{search ? "No records match your search." : "There are no records yet."}</div></td></tr>}
      </tbody></table></div>
      <div className="pagination"><span>Page {page} of {pages}</span><div><button className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button><button className="icon-button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button></div></div>
    </section>}
  </div>;
}

function ProposalBoard({ items, loading, currentUser, onSubmit, onAssign, onReview, onRegisterProject }) {
  const stages = ["submitted", "department_screening", "college_review", "directorate_review"];
  const groups = [
    { title: "New requests", statuses: ["submitted", "revision_required"] },
    { title: "Under consideration", statuses: ["department_screening", "college_review", "directorate_review"] },
    { title: "Approved", statuses: ["approved"] },
    { title: "Rejected", statuses: ["rejected"] }
  ];
  const canEmergencyReview = ["super_admin", "directorate_admin"].includes(currentUser?.role);
  const stageRoles = { submitted: ["department_coordinator"], department_screening: ["college_coordinator"], college_review: ["research_coordinator"], directorate_review: ["directorate_admin"] };
  return <div className="proposal-board" aria-label="Proposal approval stages">
    {groups.map((group) => {
      const records = items.filter((item) => group.statuses.includes(item.status));
      return <section className="proposal-board-column" key={group.title}>
        <div className="proposal-board-heading"><h3>{group.title}</h3><span>{records.length}</span></div>
        {records.map((item) => {
          const progress = item.status === "approved" ? 100 : item.status === "rejected" ? 0 : Math.round((Math.max(0, stages.indexOf(item.status)) + 1) / stages.length * 100);
          const canSubmit = ["draft", "revision_required"].includes(item.status) && (String(item.owner?._id || item.owner) === String(currentUser?.id) || canEmergencyReview);
          const canReview = stages.includes(item.status) && (canEmergencyReview || stageRoles[item.status]?.includes(currentUser?.role));
          const canAssign = stages.includes(item.status) && canEmergencyReview;
          const canRegister = item.status === "approved" && (String(item.owner?._id || item.owner) === String(currentUser?.id) || ["super_admin", "directorate_admin", "research_coordinator"].includes(currentUser?.role));
          return <article className="proposal-board-card" key={item._id}>
            <div className="proposal-card-top"><span>{item.proposalNumber || "Unsubmitted"}</span><span className={`status-badge status-${item.status}`}>{labelFor(item.status)}</span></div>
            <h4>{item.title}</h4><p>{item.owner?.name || "Principal investigator"} · {item.researchArea || "Research area not set"}</p>
            <div className="proposal-card-budget">Requested <b>ETB {Number(item.requestedBudget || 0).toLocaleString()}</b></div>
            <div className="approval-progress"><span style={{ width: `${progress}%` }} /></div>
            <small className="approval-progress-label">{item.status === "rejected" ? "Decision recorded" : `${progress}% approval progress`}</small>
            {(canSubmit || canReview || canAssign || canRegister) && <div className="proposal-card-actions">
              {canSubmit && <button className="text-action" onClick={() => onSubmit(item)}>Submit</button>}
              {canReview && <><button className="text-action" onClick={() => onReview(item, "approve")}>Approve stage</button><button className="text-action text-danger" onClick={() => onReview(item, "revision")}>Request revision</button><button className="text-action text-danger" onClick={() => onReview(item, "reject")}>Reject</button></>}
              {canAssign && <button className="text-action" onClick={() => onAssign(item)}>Assign reviewer</button>}
              {canRegister && <button className="text-action" onClick={() => onRegisterProject(item)}>Register project</button>}
            </div>}
          </article>;
        })}
        {records.length === 0 && <div className="proposal-board-empty">{loading ? "Loading proposals…" : "No proposals in this stage."}</div>}
      </section>;
    })}
  </div>;
}
