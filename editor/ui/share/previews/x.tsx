// X's phone feed in its light theme: the avatar beside the text, links shown the way t.co shows
// them, and a link card that is only the image with the domain over it.
import type { PreviewProps } from '../preview-props.ts';
import './x.css';

/** A link as X shows it: no scheme, cut after about 25 characters (eg lobocv.com/posts/commun…). */
const shown = (link: string) => {
  const bare = link.replace(/^https?:\/\/(www\.)?/, '');
  return bare.length > 26 ? `${bare.slice(0, 25)}…` : bare;
};

function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+)/u).map((part, i) =>
        i % 2 ? (
          <span class="xp-link" key={i}>
            {part.startsWith('#') ? part : shown(part)}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function XPreview({ network, text, media, image, post }: PreviewProps) {
  const domain = new URL(post.postUrl).hostname.replace(/^www\./, '');
  return (
    <div class="phone-shell">
      <div class="feed feed-x" aria-label={`${network.label} preview`}>
        <article class="xp">
          <span class="av">CL</span>
          <div class="xp-main">
            <div class="xp-who">
              <b>Calvin Lobo</b>
              <span>· now</span>
            </div>
            <div class="xp-text">
              <Rich text={text} />
            </div>
            {media === 'image' &&
              (image ? (
                <img class="xp-media" src={image.src} alt={image.alt} style={{ aspectRatio: `${image.width} / ${image.height}` }} />
              ) : (
                <div class="xp-media xp-media-empty">No image yet</div>
              ))}
            {media === 'link-card' && (
              <>
                <div class="xp-card">
                  <img src={post.image} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  <span>{domain}</span>
                </div>
                <div class="xp-from">From {domain}</div>
              </>
            )}
            <div class="xp-bar">
              <span>Reply</span>
              <span>Repost</span>
              <span>Like</span>
              <span>Share</span>
            </div>
          </div>
        </article>
        <div class="xp-ghost">
          <i style="width:40%" />
          <i />
          <i style="width:75%" />
        </div>
      </div>
    </div>
  );
}
