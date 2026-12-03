// Buffer's GraphQL API is kept at this boundary; the share use cases depend only on the Scheduler port.
import { Refused } from '../../app/errors.ts';
import type { Outgoing, QueueStatus, Scheduler } from '../../app/ports.ts';

const DEFAULT_ENDPOINT = 'https://api.buffer.com';
const ORGANIZATIONS = `query Organizations { account { organizations { id name } } }`;
const CHANNELS = `query Channels($input: ChannelsInput!) { channels(input: $input) { id name service } }`;
const CREATE_POST = `mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }`;
const DELETE_POST = `mutation DeletePost($input: DeletePostInput!) { deletePost(input: $input) { ... on DeletePostSuccess { id } ... on MutationError { message } } }`;
const POST = `query Post($input: PostInput!) { post(input: $input) { id status sentAt externalLink error { message } } }`;

/** Configuration owned by the Buffer connection. */
export type BufferConfig = {
  /** Personal Buffer API key read from Infisical by main.ts. */
  apiKey: string;
  /** GraphQL endpoint, defaulting to Buffer's public API; tests can point it at a local server. */
  endpoint?: string;
};

type BufferPost = { status: string; sentAt?: string | null; externalLink?: string | null; error?: { message: string } | null };
type ApiError = { message: string; extensions?: { code?: string } };
type ApiResult<T> = { data?: T | null; errors?: ApiError[] };

/** Sends scheduled posts to Buffer, which holds them until their chosen time. */
export class BufferScheduler implements Scheduler {
  #apiKey: string;
  #endpoint: string;

  constructor(config: BufferConfig) {
    this.#apiKey = config.apiKey;
    this.#endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  }

  async #request<T>(query: string, variables: Record<string, unknown>, action: string, missingIsSuccess = false): Promise<T> {
    let response: Response;
    try {
      response = await fetch(this.#endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.#apiKey}` },
        body: JSON.stringify({ query, variables }),
      });
    } catch (cause) {
      throw new Error(`Couldn't ${action}: ${(cause as Error).message}`, { cause });
    }
    if (response.status === 401 || response.status === 403) {
      throw new Refused("Buffer didn't accept the API key in BUFFER_API_KEY. Check it in your Infisical project.");
    }
    if (!response.ok) throw new Error(`Couldn't ${action}: Buffer answered ${response.status}.`);

    const result = await response.json() as ApiResult<T>;
    const error = result.errors?.[0];
    if (error) {
      if (missingIsSuccess && (error.extensions?.code === 'NOT_FOUND' || /not found/i.test(error.message))) return undefined as T;
      throw new Error(`Couldn't ${action}: ${error.message}`);
    }
    if (result.data == null) throw new Error(`Couldn't ${action}: Buffer returned no data.`);
    return result.data;
  }

  async #channel(service: string, label: string): Promise<string> {
    const { account } = await this.#request<{ account: { organizations: { id: string; name: string }[] } }>(ORGANIZATIONS, {}, 'read Buffer organizations');
    const organization = account.organizations[0];
    if (!organization) throw new Refused(`Connect your ${label} account in Buffer first.`);
    const { channels } = await this.#request<{ channels: { id: string; name: string; service: string }[] }>(
      CHANNELS, { input: { organizationId: organization.id } }, `read Buffer channels for ${label}`,
    );
    const channel = channels.find((candidate) => candidate.service === service);
    if (!channel) throw new Refused(`Connect your ${label} account in Buffer first.`);
    return channel.id;
  }

  async schedule(post: Outgoing): Promise<string> {
    const channelId = await this.#channel(post.service, post.label);
    const input = {
      channelId,
      text: post.text,
      schedulingType: 'automatic',
      mode: 'customScheduled',
      dueAt: post.at.toISOString(),
      ...(post.imageUrl && { assets: [{ image: { url: post.imageUrl } }] }),
    };
    const { createPost } = await this.#request<{ createPost: { post?: { id: string } | null; message?: string } }>(
      CREATE_POST, { input }, `schedule the ${post.label} post`,
    );
    if (!createPost.post?.id) throw new Refused(`Buffer turned down the ${post.label} post: ${createPost.message ?? 'unknown error'}`);
    return createPost.post.id;
  }

  async cancel(id: string): Promise<void> {
    const result = await this.#request<{ deletePost: { id?: string; message?: string } } | undefined>(
      DELETE_POST, { input: { id } }, 'remove the scheduled post from Buffer', true,
    );
    if (!result) return;
    const { deletePost } = result;
    if (deletePost && !deletePost.id) throw new Refused(`Buffer couldn't remove the scheduled post: ${deletePost.message ?? 'unknown error'}`);
  }

  /** One request per post: a subject has at most three. A post Buffer doesn't know is `gone`; any other failure rejects. */
  async status(ids: string[]): Promise<Record<string, QueueStatus>> {
    const found = await Promise.all(ids.map(async (id): Promise<[string, QueueStatus]> => {
      const result = await this.#request<{ post: BufferPost | null } | undefined>(POST, { input: { id } }, 'check the scheduled post in Buffer', true);
      const post = result?.post;
      if (!post) return [id, { kind: 'gone' }];
      if (post.status === 'sent') {
        if (!post.externalLink || !post.sentAt) throw new Error("Couldn't check the scheduled post in Buffer: it was sent but Buffer gave no link.");
        return [id, { kind: 'sent', url: post.externalLink, at: post.sentAt }];
      }
      if (post.status === 'error') return [id, { kind: 'failed', reason: post.error?.message ?? 'unknown error' }];
      return [id, { kind: 'waiting' }];
    }));
    return Object.fromEntries(found);
  }
}
