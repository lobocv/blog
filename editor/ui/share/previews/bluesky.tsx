// Bluesky's phone feed in its light theme: the avatar beside the text, links shown the way the app
// shortens them, and a link card with the image, title, summary and domain.
import { shownUrl } from '../../../domain/social/networks/bluesky/index.ts';
import type { PreviewProps } from '../preview-props.ts';
import './bluesky.css';

function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+)/u).map((part, i) =>
        i % 2 ? (
          <span class="bp-link" key={i}>
            {part.startsWith('#') ? part : shownUrl(part)}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function BlueskyPreview({ network, text, media, image, post }: PreviewProps) {
  return (
    <div class="phone-shell">
      <div class="feed feed-bsky" aria-label={`${network.label} preview`}>
        <article class="bp">
          <span class="av">CL</span>
          <div class="bp-main">
            <div class="bp-who">
              <b>Calvin Lobo</b>
              <span>· now</span>
            </div>
            <div class="bp-text">
              <Rich text={text} />
            </div>
            {media === 'image' &&
              (image ? (
                <img class="bp-media" src={image.src} alt={image.alt} style={{ aspectRatio: `${image.width} / ${image.height}` }} />
              ) : (
                <div class="bp-media bp-media-empty">No image yet</div>
              ))}
            {media === 'link-card' && (
              <div class="bp-card">
                <img src={post.image} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                <div>
                  <b>{post.title}</b>
                  <span class="bp-summary">{post.summary}</span>
                  <span class="bp-domain">{new URL(post.postUrl).hostname.replace(/^www\./, '')}</span>
                </div>
              </div>
            )}
            <div class="bp-bar">
              <span>Reply</span>
              <span>Repost</span>
              <span>Like</span>
              <span>···</span>
            </div>
          </div>
        </article>
        <div class="bp-ghost">
          <i style="width:40%" />
          <i />
          <i style="width:75%" />
        </div>
      </div>
    </div>
  );
}
