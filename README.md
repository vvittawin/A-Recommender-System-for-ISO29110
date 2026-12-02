# Recommender Framework for ISO/IEC 29110 QA Compliance

Research prototype of an ontology-based recommender system for quality assurance under ISO/IEC 29110
(Basic Profile, Project Management and Software Implementation processes). It was built for the
DE Project II research "A Recommender System Framework for ISO/IEC 29110 QA Compliance".

The prototype has two functions:

1. **Knowledge search** - the user selects search parameters (role, activity, process, base practice,
   process outcome, work product, work product state and topic phrases). The backend selects the SPARQL
   query templates that accept the selected parameters, keeps the most specific ones and returns their
   results together.
2. **Assessment results and recommendations** - for one project: the project profile, the assessment
   coverage, process / base practice / work product scores in two modes, the characteristics rated
   Not achieved or Partially achieved, and for each work product with a gap the recommended tasks (with
   their roles), base practices and process outcomes.

Recommendations are **not computed by the application**. They are the facts `recommendTask`,
`recommendBasePractice` and `recommendOutcome` that the Pellet reasoner infers from the SWRL rules of the
ontology. The backend only reads them.

> The four case-scenario companies S1-S4 in the ontology are **mock data** and are labelled as such on the page.

## Architecture

```
 Reasoning layer (offline)
   ontology (OWL + 12 SWRL rules) --> data check --> Pellet reasoner --> inferred facts (kb/inferred.nt)
                    |                                                           |
                    v                                                           v
 Knowledge layer    Apache Jena Fuseki: default graph = ontology, named graph = inferred facts
                                              |
 Application layer                  Spring Boot REST API (SPARQL query templates, Apache Jena ARQ)
                                              |
 Presentation layer                 React page (Vite): knowledge search | assessment results
```

## Technology

| Part | Software |
|---|---|
| Ontology editing | Protégé 5.6.7 |
| Reasoner | Pellet 2.3.1 with OWL API 3.4.3 (`reasoner/`) |
| SPARQL server | Apache Jena Fuseki 6.2.0 |
| Backend | Spring Boot 4.1.1, Apache Jena ARQ 6.2.0, Java 17 |
| Frontend | React 19.2, Vite 8.2, Vitest 5.0 |
| Data check and tests | Python 3 |

## Repository layout

| Path | Content |
|---|---|
| `ontology/ISO29110V2_rev20.ttl` | The ontology: ISO/IEC 29110 knowledge, Pre-Assessment structure, mock case scenarios and the 12 SWRL rules |
| `reasoner/` | `SwrlReasoningRunner` (Pellet + OWL API) and its libraries |
| `kb/` | Output of the last reasoner run: `inferred.nt`, `reasoning-report.json` |
| `backend/` | Spring Boot API. SPARQL queries in `src/main/resources/sparql/`, knowledge search templates in `QueryTemplates.java` |
| `frontend/` | React single-page application |
| `scripts/` | `run-prototype.cmd` (start everything), `reason.cmd`, `load-fuseki.cmd`, `run-all-tests.cmd` (`.sh` versions for Linux/macOS where available) |
| `tests/` | `validate_data.py` (data check), `run_checks.py` + `expected.json` (system checks), `cq_parameters.json` (the 34 query questions as parameter searches), `run_all.py` (all tests) |
| `CHANGELOG.md` | History of the changes |

## Requirements

- Java 17 or later (backend). The reasoner needs Java 11 or later.
- Node.js 20 or later
- Python 3
- Apache Jena Fuseki 6.2.0, by default in `C:\apache-jena-fuseki-6.2.0` (set `FUSEKI_HOME` for another folder)

## Quick start (Windows)

```
scripts\run-prototype.cmd            :: reasoner only if kb\inferred.nt is missing
scripts\run-prototype.cmd --reason   :: run the reasoner again first, e.g. after an ontology change
```

The script runs the reasoner when needed, starts Fuseki and creates the dataset, loads the data, starts the
backend and the frontend, and opens http://localhost:5173. Services that are already running are reused.
Each service runs in its own window. Close the window (or press Ctrl+C) to stop it.

## Manual start

1. **Fuseki**: start `fuseki-server.bat` in the Fuseki folder and create the dataset
   `ISO29110_RecommenderSystems` (in memory or TDB2, *union default graph* off).
2. **Load the data**: `scripts\load-fuseki.cmd` loads the ontology into the default graph and `kb/inferred.nt`
   into the named graph `urn:iso29110:graph:inferred`.
3. **Backend**: `cd backend` then `.\mvnw.cmd spring-boot:run` (API at http://localhost:8080/api).
4. **Frontend**: `cd frontend`, `npm install`, `npm run dev`, then open http://localhost:5173.

### After a change to the ontology

Run `scripts\reason.cmd`, then `scripts\load-fuseki.cmd` again.

`reason.cmd` first runs the data check (`tests/validate_data.py`). It stops with a message that names the entry
at fault when it finds a percentage on a work product that the project excludes, a percentage outside 0-100,
or more than one percentage for one result. Without this check Pellet would only report that the whole
ontology is inconsistent. The reasoner writes nothing when the ontology is inconsistent.

## Tests

Run all tests in one go from the repository root:

```
scripts\run-all-tests.cmd                     :: add --restart-backend after a change to the Java code
```

`tests/run_all.py` runs these steps in order and writes one summary to `tests/results/run_all_latest.log`:

| Step | What it checks | Last result |
|---|---|---|
| `validate` | data check of the ontology, and that the planted error in the conflict test data is found | pass |
| `reason` | consistency of the ontology and the reasoner output | consistent |
| `reasoning-tc` | reasoning test cases of the SWRL rules (positive, negative and boundary cases) | 30 / 30 |
| `fuseki`, `load` | Fuseki dataset and data load | 16,362 asserted / 1,542 inferred triples |
| `backend` | starts the backend if it is not running | - |
| `run-checks` | system checks through the API: inferred-fact counts, scores of S1-S4 in both modes, recommendations, the 34 query questions | 129 / 129 |
| `api-tc` | knowledge search test cases, including all 255 parameter combinations | 16 / 16 |
| `npm-test` | frontend unit tests (Vitest, the API is answered from `src/__tests__/fixtures.json`) | 11 / 11 |

Skip a step with `--skip <step>`. Keep the backend running after the tests with `--keep-backend`.

The steps `validate` (conflict test data), `reasoning-tc` and `api-tc` read their test data and expected values
from the research folder `../08_Revisions`. They are skipped when that folder is not present.

Single steps, with Fuseki and the backend running:

```
python tests\run_checks.py
cd frontend && npm test
```

## API

| Method | Path | Returns |
|---|---|---|
| GET | `/api/search/options` | values of the drop-down lists, read from the ontology |
| POST | `/api/search` | knowledge search. Body: any of `role`, `activity`, `process`, `basePractice`, `outcome`, `workProduct`, `state`, `topic`, `kwAll`, `kwAny`. Returns the selected queries and their results |
| GET | `/api/projects` | projects with assessment data |
| GET | `/api/projects/{id}/assessment` | profile, coverage, scores in two modes, characteristics not achieved and recommendations |
| GET | `/api/status` | number of triples in the default graph and in the inferred graph |
| GET | `/api/reasoning-report` | `kb/reasoning-report.json` |

Scores: `score` counts every item, and an item without a percentage counts as 0. `scoreAssessed` counts only the
items that have a percentage. Results rated Not applicable are left out of both.
