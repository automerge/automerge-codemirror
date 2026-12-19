import * as A from "@automerge/automerge"

/**
 * The subset of an `automerge-repo` `DocHandle` that this plugin uses.
 *
 * This is satisfied by `DocHandle` from both `automerge-repo` 2.x and 3.x:
 *
 * - In 3.x `doc()` is typed as possibly `undefined` (because sub-handles can
 *   point at a path which doesn't exist) and `change()` returns a promise
 *   which resolves once the change is stored. The plugin applies changes
 *   synchronously and does not wait for that promise.
 * - The plugin needs a handle to the root of the document, not a sub-handle
 *   from `handle.sub(...)`, use the `path` option to point at the text field.
 */
export interface DocHandle<T> {
  isReady: () => boolean
  doc(): A.Doc<T> | undefined
  change(callback: (doc: A.Doc<T>) => void): void | Promise<void>
  on(event: "change", callback: () => void): void
  off(event: "change", callback: () => void): void
}

/**
 * Get the root Automerge document from a handle, throwing if the handle does
 * not point to one (e.g. a sub-handle from `handle.sub(...)`).
 */
export function docOf<T>(handle: DocHandle<T>): A.Doc<T> {
  const doc = handle.doc()
  if (doc === undefined || !A.isAutomerge(doc)) {
    throw new Error(
      "the handle passed to automergeSyncPlugin does not point to the root of an Automerge document; pass a root handle and use the path option",
    )
  }
  return doc
}
