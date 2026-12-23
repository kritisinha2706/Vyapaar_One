# SS Associate | Business management system

SS Associate distributes construction materials. The proposed system connects office staff, godowns and dealers while keeping posted accounts in TallyPrime. This archive contains planning documents. No application or live connector is included.

## Reading guide

| Document | Use it to answer |
|---|---|
| [Prd.md](Prd.md) | Who needs what, and how will we verify it? |
| [Architecture.md](Architecture.md) | Where does each record live and how does it travel? |
| [Design.md](Design.md) | What does each person see and do? |
| [Rules.md](Rules.md) | Which business and engineering constraints must hold? |
| [Memory.md](Memory.md) | Which decisions are open and why? |
| [Phases.md](Phases.md) | What should we build first? |
| [progress.md](progress.md) | What evidence do we have so far? |

## First working demonstration

Use a backup company. Import one godown, one TMT variant and one dealer ledger. Compare the stock and open bills with the accountant's reports at the same cutoff. Switch off the connector and show the timestamp of the last successful import. Reconnect and repeat the import. Totals must stay unchanged.

## Using these documents during development

Read Memory.md and progress.md before choosing an unfinished task. Confirm the relevant acceptance criteria in Prd.md. Record test evidence in progress.md and durable decisions in Memory.md. Keep all names and values in examples synthetic.

## Codex edition

Extract the contents directly into a working folder. In an existing repository merge documentation deliberately, especially any existing AGENTS.md. Open that folder in Codex and use the following first task.

> Read AGENTS.md and the linked project documents. Implement S01, S02 and S03 in order using the synthetic fixture. Run each ticket's checks, update progress.md and report exact local startup commands. Do not connect to live Tally. Leave external checks pending if the office environment is unavailable.

### Additional references

| File | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Execution rules and completion criteria |
| [Database.md](Database.md) | Tables, ownership, keys, indexes, migration sequence and constraints |
| [Api.md](Api.md) | Request semantics, errors and workflow commands |
| [contracts/pilot.openapi.json](contracts/pilot.openapi.json) | Machine-readable pilot read routes and fixture ingestion |
| [Tally.md](Tally.md) | Connector discovery, staging, recovery and cutover |
| [TestPlan.md](TestPlan.md) | Acceptance scenarios and failure injection |
| [fixtures/batch.json](fixtures/batch.json) | Synthetic two-item import |
| [verify.py](verify.py) | Offline check of examples, document links and contract references |

Run `python verify.py` with Python 3 from this directory. It verifies the planning package only. The product and its automated test suite are future implementation work.

### First useful demo

Use fixture mode with an owner session. Show the two stock positions, then open the ₹1,20,000 outstanding balance. Explain why ₹60,000 is overdue. Attempt a corrupted second batch. Reopen the dashboard and show that the first snapshot is still available. This demonstrates a useful failure path before the connector exists.
