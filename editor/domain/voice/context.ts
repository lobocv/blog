// The voice part of a prompt for Claude when it writes or edits public text: what Calvin has said
// about his voice, how its recent proposals turned out, and what he actually posted.
import { networkById } from '../social/networks/registry.ts';
import type { Feedback, Proposal, Remark } from './feedback.ts';

/** How many remarks and settled proposals a prompt carries, and how many posted examples per network. */
export const LIMITS = { remarks: 20, proposals: 12, examples: 3 };

/** A post Calvin made on a network, as it went out. */
export type Example = { network: string; text: string; at: string };

const block = (text: string) => `"""\n${text.trim()}\n"""`;
const label = (id: string) => networkById(id)?.label ?? id;

function describeRemark(r: Remark): string {
  return `- "${r.quote}" (${r.about})`;
}

function describeProposal(p: Proposal): string {
  const asked = `Calvin asked: "${p.asked.trim()}".`;
  if (p.link.surface === 'share') {
    const yours = `- ${asked} Your ${label(p.network ?? '')} post for ${p.link.post}:\n${block(p.proposed)}`;
    return p.outcome === 'edited' ? `${yours}\nHe changed it to:\n${block(p.final ?? '')}` : `${yours}\nHe took it as you wrote it.`;
  }
  const yours = `- On ${p.link.post}, ${asked} You suggested changing "${p.before ?? ''}" to "${p.proposed}"`;
  if (p.outcome === 'edited') return `${yours}; he changed your edit to "${p.final}".`;
  return `${yours}; he ${p.outcome === 'rejected' ? 'rejected' : 'accepted'} it.`;
}

const settled = (p: Proposal) => p.outcome === 'accepted' || p.outcome === 'edited' || p.outcome === 'rejected';

/**
 * The voice section of a prompt. `feedback` and `examples` are newest first; only `LIMITS` of them
 * are used. `since` says the feedback is new since Claude's last turn. Empty when there's nothing to say.
 */
export function voiceSection(v: { feedback: Feedback[]; examples?: Example[]; since?: boolean }): string {
  const remarks = v.feedback.filter((f): f is Remark => f.type === 'remark').slice(0, LIMITS.remarks);
  const proposals = v.feedback.filter((f): f is Proposal => f.type === 'proposal' && settled(f)).slice(0, LIMITS.proposals);
  const examples = v.examples ?? [];
  const parts: string[] = [];
  if (remarks.length) {
    const intro = v.since ? 'What Calvin has said about his voice since your last turn:' : 'What Calvin has said about his voice, newest first. Follow it like docs/voice.md:';
    parts.push(`${intro}\n\n${remarks.map(describeRemark).join('\n')}`);
  }
  if (proposals.length) {
    const intro = v.since
      ? 'How your proposals turned out since your last turn:'
      : 'How your recent proposals turned out, newest first. Learn from his changes as patterns, not one-off fixes:';
    parts.push(`${intro}\n\n${proposals.map(describeProposal).join('\n\n')}`);
  }
  for (const network of new Set(examples.map((e) => e.network))) {
    const list = examples.filter((e) => e.network === network).slice(0, LIMITS.examples);
    parts.push(`What Calvin posted on ${label(network)}, newest first, as it went out (the editor adds the link and hashtags). This is his voice there:\n\n${list.map((e) => block(e.text)).join('\n\n')}`);
  }
  return parts.join('\n\n');
}
