// The storage interface (PRD 2.4). Core holds only this; the adapters (S3, fake) live in the
// API. Plain args in, plain data out: the adapter signs the URL and knows the bucket.
export interface StorageAdapter {
  /** A short-lived URL the browser PUTs the file to. The content type is signed into it. */
  signUpload(input: { key: string; contentType: string }): Promise<{ uploadUrl: string }>;
  /** The stored object's size and content type, or null when no object exists at the key. */
  head(key: string): Promise<{ size: number; contentType: string | null } | null>;
  /** Deletes the object; deleting a missing key is not an error. */
  remove(key: string): Promise<void>;
  /** The public read URL of a key (no query). */
  publicUrl(key: string): string;
}
