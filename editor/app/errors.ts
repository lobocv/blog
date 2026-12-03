/** No post with that slug (or the slug isn't valid). */
export class NotFound extends Error {}

/** The action would change something it mustn't (eg deleting a published post). */
export class Refused extends Error {}

/** The post's file no longer holds the text a save was based on (eg Zed changed it). `text` is what it holds now. */
export class PostChanged extends Refused {
  readonly text: string;

  constructor(text: string) {
    super('The post changed outside the editor since it was last saved.');
    this.text = text;
  }
}
