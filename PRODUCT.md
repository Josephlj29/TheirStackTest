# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React (requested by the user). Delegated details: Vite + TypeScript, no UI kit; a Vite dev-server proxy forwards `/api/*` to `https://api.theirstack.com` and injects the API key from `.env` (`THEIRSTACK_API_KEY`), so keys held by the server never reach the browser; keys a tester enters in Configuración stay in that tester's browser and only go to the local server (header `x-integra-clave`), never to the database, history or exports. Temporary location: the user's Desktop; it will be moved later.

## Users

Internal BSG Institute team doing labour-market research: they want to know which roles, technologies, seniorities, salaries and locations companies are hiring for, to inform program and course design. Spanish-speaking (UI copy in Spanish).

## Product Purpose

A local explorer for the TheirStack API. Users compose a search from predefined filter combos (no need to memorise API parameter names), run it, and inspect the result two ways: the raw JSON exactly as the API returned it, and a classified, readable detail view per job or company. Success: someone who has never read the TheirStack docs can answer "who is hiring X in country Y and what do they ask for" in a minute.

## Positioning

Not a generic API client (Postman) and not TheirStack's own app: it speaks the team's research questions through curated presets, and it always shows the exact request body and raw response so findings can be reproduced and later integrated into Integra.

## Operating Context

- Two search modes: job postings (`POST /v1/jobs/search`) and companies (`POST /v1/companies/search`).
- Credit balance: `GET /v1/billing/credit-balance`.
- Catalog lookups available for future autocomplete: `/v0/catalog/keywords`, `/v0/catalog/industries`, `/v0/catalog/locations`.
- Jobs search requires at least one of: `posted_at_max_age_days`, `posted_at_gte`, `posted_at_lte`, `job_id_or`, `company_domain_or`, `company_linkedin_url_or`, `company_name_or`, `company_name_case_insensitive_or`, `company_name_partial_match_or`.

## Capabilities and Constraints

- Each job returned consumes 1 API credit; companies search also consumes credits. Free tier rate limits: 4/s, 10/min, 50/h, 400/day. The UI must make cost visible before running (result limit) and default to small limits.
- `include_total_results` slows responses; offer it as an explicit option.
- Preview mode (`blur_company_data: true`) is documented by TheirStack as returning blurred company data without consuming credits; not present in the OpenAPI schema, so treat as best-effort.
- Search results, profiles, batch results, and history stay in tab memory and disappear on reload or close. Configuración supports explicit JSON export and import without enabling persistence. Only preferences and optionally remembered provider keys persist in the browser. There is no database or server storage.
- Undecided: integration into Integra V5/V7.

## Evidence on Hand

- Official OpenAPI spec: `https://api.theirstack.com/openapi.json` (source of every filter name and enum).
- No real API responses captured yet; demo data, if shown, must be labelled as sample data.

## Brand Commitments

- Name: **Integra · Scraping Test**. It is a submodule of Integra, BSG Institute's internal system, and the interface says so (rail brand block: "Scraping Test" with "Submódulo de Integra · BSG Institute" beneath it).
- Identity is text only. No logo was provided, so none is drawn or invented; the favicon is the existing abstract bar mark.
- The data comes from TheirStack, never from direct scraping of job sites; the methodological note in the work area states this and the first-seen-source caveat of platform filters.

## Product Principles

1. Research questions first, API parameters second: presets speak the team's language, the request body shows the API's.
2. Never hide the raw truth: the exact request and raw JSON are always one click away.
3. Credits are money: cost and limits are visible before every run.
4. Reproducible findings: any result can be traced back to its request.
