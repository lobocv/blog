# From Concept to Code with Topic Graphs

Second post in the Trellis series. Follow-up to `communicating_effectively_with_agents`.

A direction, not a contract. `/rescope` updates it when the post changes shape.

- Story: Trellis started with the topic graph and MCP tools to query it, but agents still had to read all the files each time, which was inefficient. Calvin added explanations per root topic so he could understand the codebase himself, then realized agents could read them too and skip rebuilding that understanding every time. Curation could keep the explanations up to date along with the graph
- Thesis: Useful documentation on the system can be kept up to date by automation, and both humans and agents can rely on it
- Reader: engineers who use AI, and people interested in building agentic workflows and harnesses. The post is inspiration for improving their own AI workflows
- Takeaway: readers understand that system documentation can be kept current by automation and relied on by humans and agents, and can build the same in their own workflows
- Supporting points (the operation of the core graph):
  - How topics and relationships are defined: the skills that say what makes a topic, root topics as domains of the product
  - How the agent gets from a root to the files it reads to write an explanation (part-of descendants, anchors). Only as much graph navigation as that needs
  - How curation keeps the graph current: merge curation and breadth curation
  - How explanations stay current and become the context agents read instead of the topic graph directly: affected roots, the freshness check
- Out of scope:
  - How explanations are presented (reader UI, stage maps, diagrams). Parked in `writing/ideas.md` for the progressive disclosure post
  - Structured block formats (`trellis-flow`, `trellis-visual`)
  - Graph search and retrieval tools beyond what explanation authoring and affected roots need
  - Storage and concurrency details (YAML records, locks, atomic writes)
  - Proposals, the Inbox and codebase curation
  - Choosing a harness or model per job
  - Repeating the first post's basics (graph shape, the single curation loop). Go deeper instead
- Terminology: "topic graph", as in the first post
- Budget: 1,200 to 1,800 words

## Title

- Working title: From Concept to Code with Topic Graphs

## Changes

<!-- /rescope adds dated entries here: what changed and why -->
