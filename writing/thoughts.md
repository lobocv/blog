# Thoughts

Thoughts to turn into social posts, one line each, newest first. Add them on the
editor's thoughts page (T from the posts page) or edit this file directly. A thought
that grows past a social post moves to `writing/ideas.md` (M or To ideas on the thoughts page).

## Thoughts

- 2026-12-01: testing in conjunction (unit, e2e, integration) to achieve high coverage. Unit test for branching logic, integration for dependency contracts and e2e for high value happy paths and key failure modes
- 2026-11-29: it's a common pitfall that just because you have the right components and code structure in place that you have protected yourself from coupling across your stack. The biggest danger lies in not defining your domain entities in such a way that they are not influenced by the technology decisions you make in other layers of your codebase. Using table schemas for business entities is one of the most crippling things you can do to a codebase.
- 2026-11-29: The concept of "extension axis", which are areas that you expect your codebase to expand with more functionality but fit a common usecase or pattern (eg new social networks for Hootsuite, new integration partners for Infisical)  and how they should be put behind an interface an abstracted so that they only exhibit the behaviour needed by the application. Switch statements and branching logic is a code smell that will slow development
