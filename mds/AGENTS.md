# SS Associate | Instructions for repository agents

## First run

Read README.md, progress.md, Memory.md and Rules.md. Inspect the actual tree, package manifests, git status and any nearer instructions before editing. This pack can be used in an empty repo or added to an existing implementation. Preserve existing changes. A checked box without matching code and tests is a discrepancy to report.

If told “start” or “next”, implement the earliest unblocked ticket in Phases.md. Start with S01 in a new repo. If given a specific milestone, work through its tickets in dependency order. A request for implementation requires working code, migrations where necessary and executed tests. Avoid stopping after a plan or generating every module as empty folders.

## Operating boundaries

- Local synthetic work may proceed during field discovery. Never assume office access. Keep Tally transport disabled by default. Do not issue real vouchers, send invitations, contact dealers, send messages or change live books during development.
- For pilot routes treat contracts/pilot.openapi.json as the wire format. Resolve conflicts with older conceptual paths in Architecture.md by using the contract. See Database.md for storage, TestPlan.md for expected behavior and Tally.md for integration boundaries.
- Use strict JavaScript, explicit runtime validation and named domain services. Keep business decisions out of controllers, UI components and background queue payloads. One transaction per business command. Return exact decimal strings to clients.
- Test data access on a real isolated PostgreSQL instance before claiming concurrency or isolation guarantees. SQLite or mocks alone cannot demonstrate those guarantees. If dependencies are unavailable, run independent checks and mark the remaining checks blocked.
- Use local toolchain versions that work together, record them and commit lockfiles. Reuse the current package manager if a project already exists. Do not silently change production dependencies or overwrite existing migration history.
- For a missing commercial rule, finish independent paths. Keep the disputed action behind an explicit disabled flag with a visible reason. Never invent a credit threshold, tax rule, valuation policy or Tally field mapping.

## Definition of done

For each ticket, verify the stated acceptance cases, including an unauthorized or invalid path. Update progress.md with files, commands, outcomes and remaining risks. Update Memory.md only for durable decisions. Keep API changes, generated types, tests and documentation together. Do not label mock data as synchronized. Report what changed, how to run it and the next incomplete ticket. No deployment, push or destructive database reset is implicit.
