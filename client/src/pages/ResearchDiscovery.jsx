import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, FlaskConical, Search, Sparkles, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage } from "../services/api.js";

const categoryLabels = {
  proposal: "Approved proposal",
  ongoing_project: "Ongoing project",
  completed_research: "Completed research",
  publication: "Publication"
};

const initialFilters = { search: "", category: "", college: "", department: "", year: "", sort: "year" };

export default function ResearchDiscovery() {
  const [filters, setFilters] = useState(initialFilters);
  const [activeFilters, setActiveFilters] = useState({});
  const [page, setPage] = useState(1);
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState("");
  const [catalogBusy, setCatalogBusy] = useState(true);
  const [recommendation, setRecommendation] = useState(null);
  const [recommendationError, setRecommendationError] = useState("");
  const [recommendationBusy, setRecommendationBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCatalogBusy(true);
    setCatalogError("");
    api.get("/public/research", { params: { ...activeFilters, page, limit: 10, order: "desc" } })
      .then(({ data }) => { if (!cancelled) setCatalog(data); })
      .catch((error) => { if (!cancelled) setCatalogError(getErrorMessage(error)); })
      .finally(() => { if (!cancelled) setCatalogBusy(false); });
    return () => { cancelled = true; };
  }, [activeFilters, page]);

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  function searchResearch(event) {
    event.preventDefault();
    const next = Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim()));
    setPage(1);
    setActiveFilters(next);
  }

  function clearFilters() {
    setFilters(initialFilters);
    setActiveFilters({});
    setPage(1);
  }

  async function getRecommendations(event) {
    event.preventDefault();
    setRecommendationBusy(true);
    setRecommendationError("");
    setRecommendation(null);
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const { data } = await api.post("/public/recommendations", values);
      setRecommendation(data);
    } catch (error) {
      setRecommendationError(getErrorMessage(error));
    } finally {
      setRecommendationBusy(false);
    }
  }

  return <main className="research-discovery">
    <header className="research-discovery-header">
      <Link to="/" className="research-back-link"><ArrowLeft size={16} /><img className="research-back-logo" src="/mau-logo.jpg" alt="" aria-hidden="true" /> MAU-RIMS home</Link>
      <span className="research-eyebrow">MEKDELA AMBA UNIVERSITY · RESEARCH PORTAL</span>
      <h1>Discover university research</h1>
      <p>Search approved proposals, active and completed research projects, and publication records. Recommendations are grounded in records available in MAU-RIMS.</p>
    </header>

    <section className="research-discovery-section" aria-labelledby="repository-heading">
      <div className="research-section-heading">
        <div><span className="research-section-icon"><Search size={19} /></span><div><h2 id="repository-heading">Research repository</h2><p>Combine the filters to find relevant university research.</p></div></div>
      </div>
      <form className="research-filter-form" onSubmit={searchResearch}>
        <label className="research-filter-wide">Search title or keywords<input name="search" value={filters.search} onChange={updateFilter} maxLength="160" placeholder="Research title, topic, or keyword" /></label>
        <label>Category<select name="category" value={filters.category} onChange={updateFilter}><option value="">All categories</option><option value="proposal">Approved proposals</option><option value="ongoing_project">Ongoing projects</option><option value="completed_research">Completed research</option><option value="publication">Publications</option></select></label>
        <label>College<input name="college" value={filters.college} onChange={updateFilter} maxLength="160" placeholder="College name" /></label>
        <label>Department<input name="department" value={filters.department} onChange={updateFilter} maxLength="160" placeholder="Department name" /></label>
        <label>Year<input name="year" type="number" min="1900" max="2200" value={filters.year} onChange={updateFilter} placeholder="Any year" /></label>
        <label>Sort by<select name="sort" value={filters.sort} onChange={updateFilter}><option value="year">Year</option><option value="title">Title</option><option value="updatedAt">Recently updated</option></select></label>
        <div className="research-filter-actions"><button className="research-action-primary" type="submit" disabled={catalogBusy}><Search size={16} /> Search records</button><button className="research-action-secondary" type="button" onClick={clearFilters}>Clear filters</button></div>
      </form>

      {catalogError && <p className="research-error" role="alert">{catalogError}</p>}
      <div className="research-catalog-summary" aria-live="polite">
        {catalogBusy ? "Searching the repository…" : `${catalog?.total || 0} records found`}
      </div>
      <div className="research-table-wrap">
        <table className="research-table">
          <thead><tr><th>Category</th><th>Research record</th><th>College / department</th><th>Year</th><th>Source</th></tr></thead>
          <tbody>
            {catalog?.items?.map((record) => <tr key={`${record.category}-${record.id}`}>
              <td><span className={`research-category research-category-${record.category}`}>{categoryLabels[record.category] || record.category}</span></td>
              <td><strong>{record.title}</strong>{(record.journal || record.authors?.length) && <small>{[record.journal, record.authors?.map((author) => typeof author === "string" ? author : author.name).filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</small>}</td>
              <td>{[record.college, record.department, record.affiliation].filter(Boolean).join(" · ") || "Not specified"}</td>
              <td>{record.year || "—"}</td>
              <td>{record.source}</td>
            </tr>)}
            {!catalogBusy && !catalogError && !catalog?.items?.length && <tr><td className="research-empty-cell" colSpan="5">No matching public research records were found.</td></tr>}
          </tbody>
        </table>
      </div>
      {catalog?.pages > 1 && <nav className="research-pagination" aria-label="Research results pages">
        <button type="button" className="research-action-secondary" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || catalogBusy}><ArrowLeft size={15} /> Previous</button>
        <span>Page {catalog.page} of {catalog.pages}</span>
        <button type="button" className="research-action-secondary" onClick={() => setPage((current) => Math.min(catalog.pages, current + 1))} disabled={page >= catalog.pages || catalogBusy}>Next <ArrowRight size={15} /></button>
      </nav>}
    </section>

    <section className="research-discovery-section research-recommendation-section" aria-labelledby="recommendation-heading">
      <div className="research-section-heading">
        <div><span className="research-section-icon"><Sparkles size={19} /></span><div><h2 id="recommendation-heading">Research recommendations</h2><p>Find related records, thematic areas, and researcher profiles using database matching.</p></div></div>
      </div>
      <form className="research-recommendation-form" onSubmit={getRecommendations}>
        <label>Research interest<input name="researchInterest" required minLength="2" maxLength="500" placeholder="e.g. Artificial intelligence in agriculture" /></label>
        <label>Keywords<input name="keywords" required minLength="1" maxLength="500" placeholder="e.g. machine learning, crop disease" /></label>
        <label className="research-filter-wide">Community problem<textarea name="communityProblem" required minLength="3" maxLength="1000" rows="3" placeholder="Describe the problem your research aims to address." /></label>
        <button className="research-action-primary" type="submit" disabled={recommendationBusy}>{recommendationBusy ? "Finding related records…" : "Analyze research"} <ArrowRight size={16} /></button>
      </form>
      {recommendationError && <p className="research-error" role="alert">{recommendationError}</p>}
      {recommendation && <div className="research-recommendation-results" aria-live="polite">
        <p className="research-engine-note">{recommendation.notice}</p>
        <div className="research-recommendation-grid">
          <section className="research-recommendation-card"><h3><FlaskConical size={17} /> Related university records</h3>
            {recommendation.relatedResearch.length ? <ul>{recommendation.relatedResearch.map((record) => <li key={`${record.category}-${record.id}`}><strong>{record.title}</strong><span>{categoryLabels[record.category] || record.category}{record.year ? ` · ${record.year}` : ""} · {record.source}</span><small>{record.reason}</small></li>)}</ul> : <p className="research-no-results">No matching public records were found for these terms.</p>}
          </section>
          <section className="research-recommendation-card"><h3><FlaskConical size={17} /> Thematic areas</h3>
            {recommendation.thematicAreas.length ? <ul>{recommendation.thematicAreas.map((area) => <li key={area.name}><strong>{area.name}</strong><span>{area.source}</span></li>)}</ul> : <p className="research-no-results">No matching active thematic areas were found.</p>}
          </section>
          <section className="research-recommendation-card"><h3><UsersRound size={17} /> Potential supervisors</h3>
            {recommendation.supervisors.length ? <ul>{recommendation.supervisors.map((supervisor) => <li key={`${supervisor.name}-${supervisor.department}`}><strong>{supervisor.name}</strong><span>{[supervisor.specialization, supervisor.department, supervisor.college].filter(Boolean).join(" · ") || "Researcher profile"}</span><small>{supervisor.reason} · {supervisor.source}</small></li>)}</ul> : <p className="research-no-results">No matching researcher profiles were found.</p>}
            <p className="research-contact-note">{recommendation.contactNote}</p>
          </section>
        </div>
      </div>}
    </section>
    <footer className="research-discovery-footer"><Link to="/">Return to MAU-RIMS home</Link><span>Recommendations are based on available university records and are not an external AI-generated assessment.</span></footer>
  </main>;
}
