/** Deletes the stored files of removed business posts (migration 410). Called by the scheduled rescan route. */
export interface PostPurgePort {
  listPostPurges(limit: number): Promise<string[]>;
  completePostPurge(path: string): Promise<void>;
  deleteFromBucket(bucket: 'post-media', path: string): Promise<boolean>;
}

export async function purgePostFiles(port: PostPurgePort): Promise<void> {
  for (const path of await port.listPostPurges(20)) {
    if (await port.deleteFromBucket('post-media', path)) await port.completePostPurge(path);
  }
}
