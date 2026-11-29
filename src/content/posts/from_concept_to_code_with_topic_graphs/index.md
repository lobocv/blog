---
title: "From Concept to Code with Topic Graphs"
draft: true
date: 2026-11-27
---

### Why the graph alone wasn't enough

<!-- graph + MCP tools, but agents still reread the same files every task; explanations written for you to understand the codebase, then agents read them too; only worth it if they stay current -->

### What the graph is made of

<!-- topic, resource, anchor (pointer, no copied content, many-to-many); one parent (part-of) vs refs with a context; root = no parent = a product domain; every file has one owning topic. Figure: topic, anchors, resources, root -->

### Deciding what counts as a topic

<!-- things a developer would search for, not directories, packages or types; two-signal bar (shared model, several consumers, lifecycle boundary...); when to split, merge or rename; labels use the agreed vocabulary -->

### From a root topic to an explanation

<!-- root -> part-of descendants -> anchors -> files to read; one explanation per root, each section lists its code + the commit it was checked against; agents read the explanation first, code only for detail -->

### Knowing when an explanation is out of date

<!-- git diff from each section's revision, intersected with its code list; overview covers anchored files no section lists; stale = "may be wrong", not "is wrong" -->

### Keeping the graph and explanations current

<!-- merge curation: changed files -> topics -> affected roots + matching sections -> rewrite or verify; breadth curation every N merges: regrouping, ungrouped topics, splits and merges; breadth reads the stale list -->
