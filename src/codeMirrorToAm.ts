import * as A from "@automerge/automerge"
import { Text, Transaction } from "@codemirror/state"
import { isReconcileTx } from "./plugin.js"
import { type DocHandle, docOf } from "./DocHandle.js"

export const applyCmTransactionsToAmHandle = (
  handle: DocHandle<unknown>,
  path: A.Prop[],
  transactions: Transaction[],
): A.Heads | undefined => {
  const transactionsWithChanges = transactions.filter(
    tr => !isReconcileTx(tr) && !tr.changes.empty,
  )

  if (transactionsWithChanges.length === 0) {
    return
  }

  // In automerge-repo 3.x `change` returns a promise which resolves once the
  // change is stored. The change itself (and the "change" event) happens
  // synchronously, which is all we need here, so we don't wait for it.
  // Attach a rejection handler so a persistence failure doesn't produce an
  // unhandled promise rejection on every subsequent keystroke.
  const result = handle.change((doc: A.Doc<unknown>) => {
    transactionsWithChanges.forEach(tr => {
      tr.changes.iterChanges(
        (
          fromA: number,
          toA: number,
          fromB: number,
          _toB: number,
          inserted: Text,
        ) => {
          // We are cloning the path as `am.splice` calls `.unshift` on it, modifying it in place,
          // causing the path to be broken on subsequent changes
          A.splice(doc, path.slice(), fromB, toA - fromA, inserted.toString())
        },
      )
    })
  })
  if (result && typeof result.catch === "function") {
    result.catch(err => {
      console.error("automerge-codemirror: handle.change failed", err)
    })
  }

  return A.getHeads(docOf(handle))
}
