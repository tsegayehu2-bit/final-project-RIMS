import { Router } from "express";
import { and, asc, count, desc, eq, gt, ilike, lte, or, isNull, sql } from "drizzle-orm";
import { body, validationResult } from "express-validator";
import { db, pool } from "../db/index.js";
import { announcements, projects, publications, proposals, researchers, researchAreas, users } from "../db/schema.js";

const router = Router();
const publicCategories = ["proposal", "ongoing_project", "completed_research", "publication"];
const stopWords = new Set(["and", "are", "for", "from", "how", "into", "its", "our", "the", "this", "was", "with", "you"]);
const publicResearchCte = `
  WITH public_research AS (
    SELECT
      proposal.id::text AS id,
      proposal.title,
      'proposal'::text AS category,
      proposal.research_area AS "researchArea",
      proposal.college,
      proposal.department,
      NULL::text AS affiliation,
      NULL::text AS journal,
      NULL::jsonb AS authors,
      proposal.keywords,
      EXTRACT(YEAR FROM proposal.created_at)::int AS year,
      proposal.updated_at AS "updatedAt",
      'Approved proposal'::text AS source,
      concat_ws(' ', proposal.abstract, proposal.background, proposal.problem_statement, proposal.methodology, proposal.expected_outcomes) AS "searchText"
    FROM proposals AS proposal
    WHERE proposal.status = 'approved'

    UNION ALL

    SELECT
      project.id::text AS id,
      project.title,
      CASE WHEN project.status = 'completed' THEN 'completed_research' ELSE 'ongoing_project' END AS category,
      proposal.research_area AS "researchArea",
      proposal.college,
      proposal.department,
      NULL::text AS affiliation,
      NULL::text AS journal,
      NULL::jsonb AS authors,
      COALESCE(proposal.keywords, '[]'::jsonb) AS keywords,
      EXTRACT(YEAR FROM COALESCE(project.end_date, project.start_date, project.created_at::date))::int AS year,
      project.updated_at AS "updatedAt",
      CASE WHEN project.status = 'completed' THEN 'Completed research project' ELSE 'Ongoing research project' END AS source,
      concat_ws(' ', project.description, proposal.abstract, proposal.research_area, proposal.keywords::text) AS "searchText"
    FROM projects AS project
    LEFT JOIN proposals AS proposal ON proposal.id = project.proposal_id
    WHERE project.status IN ('active', 'extended', 'completed')

    UNION ALL

    SELECT
      publication.id::text AS id,
      publication.title,
      'publication'::text AS category,
      NULL::text AS "researchArea",
      NULL::text AS college,
      NULL::text AS department,
      publication.affiliation,
      publication.journal,
      publication.authors,
      publication.keywords,
      COALESCE(publication.year, EXTRACT(YEAR FROM publication.created_at)::int) AS year,
      publication.updated_at AS "updatedAt",
      'Publication record'::text AS source,
      concat_ws(' ', publication.abstract, publication.journal, publication.doi, publication.keywords::text, publication.authors::text) AS "searchText"
    FROM publications AS publication
  )
`;

function readQueryText(value, maxLength) {
  if (value === undefined) return { value: null, valid: true };
  if (typeof value !== "string" || value.length > maxLength) return { value: null, valid: false };
  return { value: value.trim() || null, valid: true };
}

function recommendationTokens(values) {
  return [...new Set(values.join(" ").toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])]
    .filter((token) => !stopWords.has(token))
    .slice(0, 12);
}

function searchableValues(record) {
  return [
    record.title, record.researchArea, record.college, record.department,
    record.affiliation, record.journal, record.authors, record.keywords,
    record.specialization, record.researchInterests
  ].flat().filter(Boolean).join(" ").toLocaleLowerCase();
}

router.get("/research", async (req, res, next) => {
  const search = readQueryText(req.query.search, 160);
  const college = readQueryText(req.query.college, 160);
  const department = readQueryText(req.query.department, 160);
  const category = readQueryText(req.query.category, 40);
  if (![search, college, department, category].every((filter) => filter.valid)) {
    return res.status(400).json({ message: "Search, college, department, and category filters must be short text values" });
  }
  if (category.value && !publicCategories.includes(category.value)) {
    return res.status(400).json({ message: "Invalid research category" });
  }

  const yearValue = req.query.year;
  const year = yearValue === undefined ? null : Number(yearValue);
  if (yearValue !== undefined && (typeof yearValue !== "string" || !/^\d{4}$/.test(yearValue) || year < 1900 || year > 2200)) {
    return res.status(400).json({ message: "Year must be between 1900 and 2200" });
  }
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
  if (!Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ message: "Page must be positive and limit must be between 1 and 100" });
  }
  const sort = typeof req.query.sort === "string" ? req.query.sort : "year";
  const order = typeof req.query.order === "string" ? req.query.order : "desc";
  const sortColumns = { year: '"year"', title: "title", updatedAt: '"updatedAt"' };
  if (!sortColumns[sort] || !["asc", "desc"].includes(order)) {
    return res.status(400).json({ message: "Invalid sort order" });
  }

  try {
    const filters = `
      WHERE ($1::text IS NULL OR strpos(lower(title), lower($1)) > 0 OR strpos(lower("searchText"), lower($1)) > 0)
        AND ($2::text IS NULL OR category = $2)
        AND ($3::text IS NULL OR strpos(lower(concat_ws(' ', college, affiliation)), lower($3)) > 0)
        AND ($4::text IS NULL OR strpos(lower(concat_ws(' ', department, affiliation)), lower($4)) > 0)
        AND ($5::integer IS NULL OR year = $5)
    `;
    const values = [search.value, category.value, college.value, department.value, year];
    const [itemsResult, countResult] = await Promise.all([
      pool.query(
        `${publicResearchCte}
         SELECT id, title, category, "researchArea", college, department, affiliation, journal, authors, keywords, year, source
         FROM public_research
         ${filters}
         ORDER BY ${sortColumns[sort]} ${order.toUpperCase()} NULLS LAST, title ASC
         LIMIT $6 OFFSET $7`,
        [...values, limit, (page - 1) * limit]
      ),
      pool.query(`${publicResearchCte} SELECT count(*)::int AS total FROM public_research ${filters}`, values)
    ]);
    const total = countResult.rows[0].total;
    res.json({
      items: itemsResult.rows,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      categories: publicCategories
    });
  } catch (error) { next(error); }
});

router.post("/recommendations", [
  body("researchInterest").isString().trim().isLength({ min: 2, max: 500 }),
  body("keywords").isString().trim().isLength({ min: 1, max: 500 }),
  body("communityProblem").isString().trim().isLength({ min: 3, max: 1000 }),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ message: "Research interest, keywords, and community problem are required", errors: errors.array() });
    next();
  }
], async (req, res, next) => {
  const tokens = recommendationTokens([req.body.researchInterest, req.body.keywords, req.body.communityProblem]);
  if (!tokens.length) return res.status(400).json({ message: "Include at least one specific research term" });

  try {
    const tokenFilter = tokens.map((_, index) => {
      const parameter = `$${index + 1}`;
      return `strpos(lower(concat_ws(' ', title, "researchArea", college, department, affiliation, journal, authors::text, keywords::text, "searchText")), lower(${parameter})) > 0`;
    }).join(" OR ");
    const matchingRecords = await pool.query(
      `${publicResearchCte}
       SELECT id, title, category, "researchArea", college, department, affiliation, journal, authors, keywords, year, source, "searchText"
       FROM public_research
       WHERE ${tokenFilter}
       ORDER BY "updatedAt" DESC NULLS LAST, title ASC
       LIMIT $${tokens.length + 1}`,
      [...tokens, 50]
    );
    const relatedResearch = matchingRecords.rows.map((record) => {
      const content = searchableValues(record);
      const matchedTerms = tokens.filter((token) => content.includes(token));
      return {
        id: record.id,
        title: record.title,
        category: record.category,
        researchArea: record.researchArea,
        college: record.college,
        department: record.department,
        affiliation: record.affiliation,
        journal: record.journal,
        authors: record.authors,
        year: record.year,
        source: record.source,
        matchedTerms,
        reason: matchedTerms.length
          ? `This record matches your input on ${matchedTerms.join(", ")}.`
          : "This record's indexed description matches your research input."
      };
    }).sort((left, right) => right.matchedTerms.length - left.matchedTerms.length || right.year - left.year);

    const areaPatterns = tokens.map((token) => `%${token}%`);
    const areas = await db.select({ name: researchAreas.name }).from(researchAreas)
      .where(and(eq(researchAreas.active, true), or(...areaPatterns.map((pattern) => ilike(researchAreas.name, pattern)))))
      .orderBy(asc(researchAreas.name)).limit(12);

    const supervisorFilters = tokens.map((token) => {
      const pattern = `%${token}%`;
      return or(
        ilike(researchers.specialization, pattern),
        ilike(researchers.department, pattern),
        ilike(researchers.college, pattern),
        sql`${researchers.researchInterests}::text ILIKE ${pattern}`
      );
    });
    const supervisorRows = await db.select({
      name: users.name,
      specialization: researchers.specialization,
      department: researchers.department,
      userDepartment: users.department,
      college: researchers.college,
      researchInterests: researchers.researchInterests
    }).from(researchers).innerJoin(users, eq(researchers.user, users.id))
      .where(and(eq(users.isActive, true), or(...supervisorFilters)))
      .orderBy(asc(users.name)).limit(100);
    const supervisors = supervisorRows.map((supervisor) => {
      const profileText = searchableValues(supervisor);
      const matchedTerms = tokens.filter((token) => profileText.includes(token));
      return {
        name: supervisor.name,
        specialization: supervisor.specialization,
        department: supervisor.department || supervisor.userDepartment,
        college: supervisor.college,
        source: "MAU-RIMS researcher profile",
        matchedTerms,
        reason: `Research profile matches your input on ${matchedTerms.join(", ")}.`
      };
    }).sort((left, right) => right.matchedTerms.length - left.matchedTerms.length || left.name.localeCompare(right.name)).slice(0, 12);

    res.json({
      engine: "MAU-RIMS database matching",
      notice: "Recommendations use existing MAU-RIMS records and researcher profiles; no external AI service is configured.",
      contactNote: "Researcher email addresses are not published because profiles do not include a public-contact preference.",
      relatedResearch,
      thematicAreas: areas.map((area) => ({ ...area, source: "Active MAU-RIMS thematic area" })),
      supervisors
    });
  } catch (error) { next(error); }
});

router.get("/summary", async (_req, res, next) => {
  try {
    const now = new Date();
    const [
      [researcherCount], [projectCount], [proposalCount], [publicationCount],
      areas, featuredResearchers, featuredProjects, latestPublications, featuredAnnouncements
    ] = await Promise.all([
      db.select({ count: count() }).from(researchers),
      db.select({ count: count() }).from(projects).where(or(eq(projects.status, "active"), eq(projects.status, "completed"))),
      db.select({ count: count() }).from(proposals),
      db.select({ count: count() }).from(publications),
      db.select({ id: researchAreas.id, name: researchAreas.name, active: researchAreas.active }).from(researchAreas)
        .where(eq(researchAreas.active, true)).orderBy(asc(researchAreas.name)).limit(6),
      db.select({
        id: researchers.id, employeeId: researchers.employeeId, profilePhotoUrl: researchers.profilePhotoUrl,
        department: researchers.department, academicRank: researchers.academicRank, specialization: researchers.specialization,
        researchInterests: researchers.researchInterests, biography: researchers.biography,
        userName: users.name, userDepartment: users.department, role: users.role
      }).from(researchers).innerJoin(users, eq(researchers.user, users.id))
        .where(eq(users.isActive, true)).orderBy(desc(researchers.createdAt)).limit(4),
      db.select({
        id: projects.id, title: projects.title, description: projects.description, status: projects.status,
        progress: projects.progress, principalInvestigatorName: users.name
      }).from(projects).leftJoin(users, eq(projects.principalInvestigator, users.id))
        .where(or(eq(projects.status, "active"), eq(projects.status, "completed"))).orderBy(desc(projects.updatedAt)).limit(3),
      db.select({
        id: publications.id, title: publications.title, authors: publications.authors, journal: publications.journal,
        year: publications.year, doi: publications.doi, type: publications.type
      }).from(publications).orderBy(desc(publications.year), desc(publications.createdAt)).limit(4),
      db.select({
        id: announcements.id, title: announcements.title, body: announcements.body, publishedAt: announcements.publishedAt
      }).from(announcements).where(and(
        eq(announcements.status, "published"),
        lte(announcements.publishedAt, now),
        or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now))
      )).orderBy(desc(announcements.publishedAt)).limit(3)
    ]);

    res.json({
      totals: {
        researchers: Number(researcherCount.count),
        projects: Number(projectCount.count),
        proposals: Number(proposalCount.count),
        publications: Number(publicationCount.count)
      },
      researchAreas: areas.map(({ id, ...area }) => ({ _id: id, ...area })),
      featuredResearchers: featuredResearchers.map((profile) => ({
        _id: profile.id,
        employeeId: profile.employeeId,
        profilePhotoUrl: profile.profilePhotoUrl,
        department: profile.department,
        academicRank: profile.academicRank,
        specialization: profile.specialization,
        researchInterests: profile.researchInterests,
        biography: profile.biography,
        user: { name: profile.userName, department: profile.userDepartment, role: profile.role }
      })),
      featuredProjects: featuredProjects.map((project) => ({
        _id: project.id, title: project.title, description: project.description,
        status: project.status, progress: project.progress,
        principalInvestigator: project.principalInvestigatorName ? { name: project.principalInvestigatorName } : null
      })),
      latestPublications: latestPublications.map(({ id, ...publication }) => ({ _id: id, ...publication })),
      announcements: featuredAnnouncements.map(({ id, ...announcement }) => ({ _id: id, ...announcement }))
    });
  } catch (error) { next(error); }
});

export default router;
