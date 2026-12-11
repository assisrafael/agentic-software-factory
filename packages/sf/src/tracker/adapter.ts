// The adapter shape for external task trackers. Signatures use neutral terms only (item, ref, status, priority),
// so one more tracker means one more implementation and no change to the store or the sync. No network use here.

export type TrackerStatus = 'todo' | 'doing' | 'review' | 'done' | 'blocked';
export type TrackerPriority = 'low' | 'medium' | 'high' | 'critical';

export const TRACKER_STATUSES: readonly TrackerStatus[] = ['todo', 'doing', 'review', 'done', 'blocked'];
export const TRACKER_PRIORITIES: readonly TrackerPriority[] = ['low', 'medium', 'high', 'critical'];

/** An item as the tracker holds it, before any mapping. */
export interface TrackerItem {
  /** The tracker's own number or key for the item (for example `12` or `PROJ-12`). */
  key: string;
  title: string;
  /** Free text the item's author wrote; may end with a fenced factory block. */
  body: string;
  /** Names of the labels (or tags) on the item. */
  labels: string[];
  /** Whether the tracker considers the item open. */
  open: boolean;
  /** Link to the item for people. */
  url: string;
  /** Login or name of whoever opened the item. */
  author: string;
}

/** The fields of a task read from one item. */
export interface MappedTask {
  /** Stable task id, from the tracker prefix and the key, never from the title. */
  id: string;
  title: string;
  priority: TrackerPriority | null;
  status: TrackerStatus | null;
  /** Project named in the item's factory block, if any. */
  project: string | null;
  depends_on: string[];
  touches: string[];
  /** Notes about things that were ignored or malformed; the caller logs them. */
  notes: string[];
}

/** A link between a task and a place outside the factory (a pull request, a branch). */
export interface TrackerLink {
  url: string;
  label: string;
}

/** What a tracker implementation must offer. Every method may use the network; the mapping itself is pure. */
export interface TrackerAdapter {
  /** Short name of the tracker, also the prefix of its ids (for example `GH`). */
  readonly name: string;
  /** Items that are candidates for import, as the tracker returns them. */
  listItems(): Promise<TrackerItem[]>;
  /** The stable task id for an item key. */
  idFor(key: string): string;
  /** Map an item to task fields. */
  toTask(item: TrackerItem): MappedTask;
  /** Show the task's status on the item. */
  postStatus(key: string, status: TrackerStatus): Promise<void>;
  /** Add a comment to the item. */
  postComment(key: string, text: string): Promise<void>;
  /** Attach a link to the item. */
  postLink(key: string, link: TrackerLink): Promise<void>;
}
