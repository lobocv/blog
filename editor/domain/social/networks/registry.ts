// The enabled networks, in tab order. The only file that imports network modules.
import type { Network } from '../network.ts';
import { bluesky } from './bluesky/index.ts';
import { linkedin } from './linkedin/index.ts';
import { x } from './x/index.ts';

export const networks: readonly Network[] = [linkedin, x, bluesky];

export const networkById = (id: string): Network | undefined => networks.find((n) => n.id === id);
