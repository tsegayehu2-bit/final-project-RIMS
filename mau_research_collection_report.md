# MAU-RIMS Research Collection Report

**Preview date:** 2026-11-06  
**Workflow stage:** Stage 1, research and preview only. No database writes were made.

## Existing Architecture Inspected

The existing application is a React/Vite client with an Express API and Mongoose models. Relevant models are `Proposal`, `Project`, `Publication`, `Researcher`, `Department`, `College`, and `Campus` in `server/models/index.js`. The generic authenticated resource API exposes proposals, projects, researchers, and publications; `/api/public/summary` currently reads all publication records without verification-status filtering. There is no `CompletedResearch` model or source-verification/import-history model. Proposal `status` is an internal workflow value and is not evidence that an external proposal is approved.

Existing client modules include the generic `ResourcePage`, the public `Landing` page, the dashboard, and researcher profiles. The current publication schema can store title, author strings, journal, year, DOI, type, abstract, and keywords, but not publisher source URLs, ISSN, page metadata, source IDs, import provenance, or verification decisions. Proposal and project fields do not provide a safe external-record import workflow. No schema/API/frontend changes were made because this is the administrator-review preview stage and the existing public endpoint would not safely distinguish imported records.

## Existing Database Read

A read-only connection to the configured MongoDB Atlas database succeeded. Aggregate counts only were read; no documents, credentials, or personal account data were emitted.

| Collection/model | Existing records |
| --- | ---: |
| Proposals | 0 |
| Projects | 0 |
| Publications | 0 |
| Researchers | 0 |
| Departments | 0 |
| Colleges | 0 |
| Campuses | 4 |

No existing proposal, project, publication, researcher, department, or college records matched the screened candidates. Campus records were not associated with imported work.

## Sources Searched

- [NADRE MAU community](https://nadre.ethernet.edu.et/communities/mau-community/): 78 community results reported. Two record detail pages and their REST metadata were inspected.
- [MAU Research and Publication Directorate page](https://mkau.edu.et/wordpress_e/?page_id=2178): content extraction failed; no record claims were made from it.
- [MAU institutional homepage](https://mkau.edu.et/): content extraction failed; no record claims were made from it.
- [OpenAlex MAU institution](https://openalex.org/institutions/I4405255390): confirms institution identity and ROR `02yxgb786`; the institution page reports 736 works, while the institution-filtered works query reports 731. A newest-first first-page sample was examined; the full query was not exhaustively reviewed.
- [Crossref](https://api.crossref.org/works/10.36253/jaeid-18344) and the original JAEID article page were checked for the selected JAEID publication.
- [Crossref](https://api.crossref.org/works/10.1186/s12870-026-09541-3), OpenAlex, and [Europe PMC full-text XML](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC13647506/fullTextXML) were checked for a candidate BMC Plant Biology article. Springer publisher pages redirect to an identity gateway in this environment.

## Preview Counts

The two source totals are discovery counts, not unique or individually verified records. Four distinct candidates were screened and normalized:

| Category/status | Count |
| --- | ---: |
| Verified proposals | 0 |
| Verified completed-research records | 0 |
| Verified publications | 1 |
| Pending-verification records | 3 |
| Confirmed duplicate records in screened candidates | 0 |
| Screened candidate records | 4 |

The 78 NADRE records were listed as Thesis resources. The two inspected entries are categorized only as `thesis_degree_unspecified`; they are not classified as staff research projects. Their repository pages assign DOI URLs on `handle.test.datacite.org`, which did not independently resolve in this check. They remain pending, and their degree level/completion dates are not inferred.

The one verified publication is Esubalew Molla's 2026 JAEID article, DOI `10.36253/jaeid-18344`. The publisher page and Crossref agree on the article identity and bibliographic details; OpenAlex identifies the author affiliation as Mekdela Amba University, Department of Forestry. The publisher page does not supply a campus or college.

The BMC Plant Biology article remains pending even though Crossref, OpenAlex, and Europe PMC establish the record and MAU affiliation for three co-authors. The author name varies across sources, and the article's stated factorial design/plot count is internally inconsistent (3 x 3 x 3 with three replications implies 81 plots, versus the article's stated 84 plots including three controls). Research Directorate or journal confirmation is required.

## Exclusions and Unscreened Material

- No actual registered/submitted MAU research proposal was located in the sources that could be inspected. The Directorate page was not extractable, so this is not a claim that no proposals exist.
- No verified staff-led completed institutional research project/report was identified. The two NADRE theses are kept pending and are not promoted as staff projects.
- Remaining NADRE community items and the remaining OpenAlex result set were not individually inspected; they are excluded from this preview, not rejected as false.
- No unsupported authors, departments, colleges, campus relationships, proposal statuses, project completion dates, or budgets were added.
- Publisher-reported references within the JAEID article were not imported as separate MAU publications.

## Files Created

- `mau_research_verified.json`: one source-verified publication with source links, DOI, affiliation evidence, and nulls for unavailable fields.
- `mau_research_pending_verification.json`: two repository theses and one journal publication requiring follow-up; each includes source URLs and specific pending reasons.
- `mau_research_duplicates.json`: no duplicates found within the screened set or against the empty research collections; notes the limited screening scope.
- `mau_research_collection_report.md`: this report.

## Integration, API, and Frontend

No API endpoints were added. The existing authenticated `/api/dashboard` summary endpoint and `Dashboard.jsx` page already use the configured API URL, JWT cookie, role-scoped queries, and loading/error/empty states; live browser testing returned HTTP 200 with a response matching the UI.

The zero-statistics root cause is database content, not endpoint wiring or a failed request: all queried research/activity collections are empty. There are 3 active `principal_investigator` accounts and 0 linked `Researcher` profiles, so the profile-based researcher card correctly reports 0 and the researcher directory has no records. No accounts were converted into profiles or displayed as researchers without profile review.

The dashboard metric definitions were tightened without changing its layout: active proposals count submitted/review stages and revision-required work, while pending approvals count only submitted/review stages; approved proposals are terminal for the proposal workflow. Publications without a year remain represented in the year chart under “Not specified.” The dashboard page was not redesigned. No database records, schema changes, importer, or import history entries were created. Import remains deferred until administrator approval and a compatible provenance/review design exist.

## Validation and Remaining Confirmation

- MongoDB read-only connection and collection counts: successful.
- Existing backend test suite after the dashboard metric update: 9 passed, 0 failed.
- Preview JSON validation: all three JSON files parse; the combined screened set has 1 verified record, 3 pending records, 4 unique record IDs, source URLs on every record, and 0 duplicate entries.
- Research Directorate confirmation is needed for NADRE thesis DOI resolution, degree levels, completion dates, proposal availability, and the BMC author-name variation.
- Continue systematic record-by-record source inspection and duplicate review before treating this sample as a comprehensive institutional catalog.
- No administrator-approved import was requested or executed.
