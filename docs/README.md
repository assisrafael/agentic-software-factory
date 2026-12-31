# Factory docs

Reflection documents about the software factory. They describe what the factory is, as found in `packages/sf/README.md`, `packages/sf/config.example.yml` and the engine in `packages/sf/src/`, and where it is still loose. The README remains the source of truth for behavior; these documents name things, relate them and list gaps.

| Document | Question it answers |
|---|---|
| [TAXONOMY.md](TAXONOMY.md) | What is the controlled vocabulary? |
| [FIELDS.md](FIELDS.md) | Every frontmatter field and event type (generated) |
| [ONTOLOGY.md](ONTOLOGY.md) | What is the semantic model: entities, relations, rules? |
| [KNOWLEDGE-GRAPH.md](KNOWLEDGE-GRAPH.md) | What linked data does the factory hold, where, and how could it be queried? |
| [IDEAS.md](IDEAS.md) | What are ideas, how do I use them, and what does the factory do with them? |
| [AUDITOR.md](AUDITOR.md) | How do audit tasks, lenses, findings and auditor settings fit together? |
| [GARDENER.md](GARDENER.md) | How does the gardener find, fix and propose small clean-ups, and how do I set it up and review it? |
| [GUARDRAILS.md](GUARDRAILS.md) | What governance and compliance controls exist, and what is missing? |
| [FACTORY-CONTROL-API.md](FACTORY-CONTROL-API.md) | How do I run the control server, and what do its routes, streams and errors look like? |
| [TRACKERS.md](TRACKERS.md) | How does a tracker adapter plug in, and how would Jira map (design only)? |

Status of each gap list: written 2026-12-02, a starting point, not decisions. A gap becomes real work as a task in the control repository's factory.
