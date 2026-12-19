import React from "react"
import { Editor } from "./Editor.js"
import { automergeSyncPlugin } from "../src/index.js"
import * as automerge from "@automerge/automerge"
import { DocHandle, Repo } from "@automerge/automerge-repo"
import { mount } from "cypress/react"

type TextDoc = { text: string }

type TestHandles = { handle: DocHandle<TextDoc>; repo: Repo }

const createHandle = async (text: string): Promise<TestHandles> => {
  const repo = new Repo()
  const handle = await repo.create<TextDoc>({ text })
  return { handle, repo }
}

// `repo.create` is asynchronous, so wrap it so that the test body runs in
// the Cypress command queue once the handle is ready
const makeHandle = (text: string) =>
  cy.wrap<Promise<TestHandles>, TestHandles>(createHandle(text), {
    log: false,
  })

const IS_MAC_OS = Cypress.platform === "darwin"

const WITH_COMMAND_KEY_PRESSED = IS_MAC_OS
  ? { cmdKey: true }
  : { ctrlKey: true }

describe("<Editor />", () => {
  it("renders", () => {
    makeHandle("Hello World").then(({ handle }) => {
      mount(<Editor handle={handle} />)
      cy.get("div.cm-content").should(
        "have.html",
        expectedHtml(["Hello World"]),
      )
    })
  })

  it("renders multiple lines", () => {
    makeHandle("Hello World\nGoodbye World").then(({ handle }) => {
      mount(<Editor handle={handle} />)
      cy.get("div.cm-content").should(
        "have.html",
        expectedHtml(["Hello World", "Goodbye World"]),
      )
    })
  })

  describe("local edits", () => {
    it("handles local inserts", () => {
      makeHandle("Hello World").then(({ handle }) => {
        mount(<Editor handle={handle} />)
        cy.get("div.cm-content").should(
          "have.html",
          expectedHtml(["Hello World"]),
        )

        cy.get("div.cm-content").type("!")
        cy.get("div.cm-content").should(
          "have.html",
          expectedHtml(["Hello World!"]),
        )
        cy.wait(0).then(() => {
          const doc = handle.doc()
          assert.equal(doc?.text, "Hello World!")
        })
      })
    })

    it("allows inserting multiple blank lines", () => {
      makeHandle("Hello World!").then(({ handle }) => {
        mount(<Editor handle={handle} />)

        cy.wait(0).then(() => {
          cy.get("div.cm-content").type("{enter}{enter}{backspace}{enter}.")

          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World!\n\n.")
            cy.get("div.cm-content").should(
              "have.html",
              expectedHtml(["Hello World!", "", "."], 2),
            )
          })
        })
      })
    })

    it("handles inserting when the initial document is blank", () => {
      makeHandle("").then(({ handle }) => {
        mount(<Editor handle={handle} />)
        cy.get("div.cm-content").type("{backspace}Hello")
        cy.get("div.cm-content").should("have.html", expectedHtml(["Hello"]))
        cy.wait(0).then(() => {
          const doc = handle.doc()
          assert.equal(doc?.text, "Hello")
        })
      })
    })

    it("handles moving lines", () => {
      makeHandle("Hello\nWorld").then(({ handle }) => {
        mount(<Editor handle={handle} />)
        cy.get("div.cm-content").focus().type("{alt+downArrow}")
        cy.get("div.cm-content").should(
          "have.html",
          expectedHtml(["World", "Hello"], 1),
        )
        cy.wait(0).then(() => {
          const doc = handle.doc()
          assert.equal(doc?.text, "World\nHello")
        })
      })
    })

    it("handles multiple cursors", () => {
      makeHandle("Hello\nWorld\nThere!").then(({ handle }) => {
        mount(<Editor handle={handle} />)
        cy.get("div.cm-content>.cm-line").eq(0).click()
        cy.get("div.cm-content>.cm-line").eq(1).click(WITH_COMMAND_KEY_PRESSED)
        cy.get("div.cm-content>.cm-line").eq(2).click(WITH_COMMAND_KEY_PRESSED)
        cy.get("div.cm-content").type(" Lines{home}{shift+rightArrow}{del}")
        cy.get("div.cm-content>.cm-line").eq(0).click()
        cy.get("div.cm-content").should(
          "have.html",
          expectedHtml(["ello Lines", "orld Lines", "here! Lines"], 0),
        )
        cy.wait(0).then(() => {
          const doc = handle.doc()
          assert.equal(doc?.text, "ello Lines\norld Lines\nhere! Lines")
        })
      })
    })
  })

  describe("remote changes", () => {
    it("should incorporate inserts from remotes", () => {
      makeHandle("Hello World!").then(({ handle }) => {
        mount(<Editor handle={handle} />)
        cy.wait(0)
          .then(() => {
            handle.change(d => {
              automerge.splice(d, ["text"], 5, 0, " Happy")
            })
          })
          .then(async () => {
            cy.get("div.cm-content").should(
              "have.html",
              expectedHtml(["Hello Happy World!"]),
            )
          })
      })
    })

    it("handles simultaneous remote and local changes", () => {
      makeHandle("Hello World!").then(({ handle, repo }) => {
        mount(<Editor handle={handle} />)

        // Create a local change
        cy.get("div.cm-content")
          .type("!")
          .then(() => {
            cy.get("div.cm-content").should(
              "have.html",
              expectedHtml(["Hello World!!"]),
            )
          })

        let branch: DocHandle<TextDoc>
        // create a remote change then merge it in
        cy.wait(0)
          .then(async () => {
            branch = await repo.clone(handle)
            await branch.change(d => {
              automerge.splice(d, ["text"], 5, 0, " Happy")
            })
            await handle.merge(branch)
          })
          .wait(0)
          .then(() => {
            cy.get("div.cm-content").should(
              "have.html",
              expectedHtml(["Hello Happy World!!"]),
            )
          })

        // Now create another remote change and receive that
        cy.wait(0)
          .then(async () => {
            await branch.change(d => {
              automerge.splice(d, ["text"], 5, 0, " hello")
            })
            await handle.merge(branch)
          })
          .then(() => {
            cy.get("div.cm-content").should(
              "have.html",
              expectedHtml(["Hello hello Happy World!!"]),
            )
          })
      })
    })
  })

  describe("history", () => {
    it("should undo changes made through the editor", () => {
      makeHandle("Hello World!").then(({ handle }) => {
        mount(<Editor handle={handle} />)

        cy.wait(0).then(() => {
          cy.get("div.cm-content").click()
          cy.get("div.cm-content").type(" You there?")

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World! You there?"]),
          )

          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World! You there?")
          })

          triggerUndo()
          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World!"]),
          )

          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World!")
          })
        })
      })
    })

    it("should undo changes made through automerge", () => {
      makeHandle("Hello World!").then(({ handle }) => {
        mount(<Editor handle={handle} />)

        cy.get("div.cm-content").should(
          "have.html",
          expectedHtml(["Hello World!"]),
        )

        cy.wait(0).then(() => {
          handle.change(d => {
            automerge.splice(d, ["text"], 5, 0, " Happy")
          })

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello Happy World!"]),
          )

          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello Happy World!")
          })

          triggerUndo()
          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World!"]),
          )

          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World!")
          })
        })
      })
    })

    it("should redo undone changes", () => {
      makeHandle("Hello World!").then(({ handle }) => {
        mount(<Editor handle={handle} />)

        cy.wait(0).then(() => {
          cy.get("div.cm-content").click()
          cy.get("div.cm-content").type(" You there?")

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World! You there?"]),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World! You there?")
          })

          triggerUndo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World!"]),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World!")
          })

          triggerRedo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["Hello World! You there?"]),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "Hello World! You there?")
          })
        })
      })
    })

    it("should redo/undo multiple changes", () => {
      makeHandle("").then(({ handle }) => {
        mount(<Editor handle={handle} />)

        cy.wait(0).then(() => {
          cy.get("div.cm-content").click()
          cy.get("div.cm-content").type(
            "You there?\nIn the mirror\nlooking back",
          )

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?", "In the mirror", "looking back"], 2),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?\nIn the mirror\nlooking back")
          })

          triggerUndo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?", "In the mirror"], 1),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?\nIn the mirror")
          })

          triggerUndo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?"]),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?")
          })

          triggerUndo()

          cy.get("div.cm-content").should("have.html", expectedHtml([""]))
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "")
          })

          triggerRedo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?"]),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?")
          })

          triggerRedo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?", "In the mirror"], 1),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?\nIn the mirror")
          })

          cy.get("div.cm-content").type("!")

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?!", "In the mirror"], 0),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?!\nIn the mirror")
          })

          triggerRedo()

          cy.get("div.cm-content").should(
            "have.html",
            expectedHtml(["You there?!", "In the mirror"], 0),
          )
          cy.wait(0).then(() => {
            const doc = handle.doc()
            assert.equal(doc?.text, "You there?!\nIn the mirror")
          })
        })
      })
    })
  })

  describe("handle validation", () => {
    it("throws when passed a sub-handle pointing at an existing path", () => {
      makeHandle("Hello World").then(({ handle }) => {
        const sub = handle.sub("text")
        assertThrows(
          () => automergeSyncPlugin({ handle: sub, path: [] }),
          "root of an Automerge document",
        )
      })
    })

    it("throws when passed a sub-handle pointing at a missing path", () => {
      makeHandle("Hello World").then(({ handle }) => {
        const sub = handle.sub("missing" as keyof TextDoc)
        assertThrows(
          () => automergeSyncPlugin({ handle: sub, path: ["text"] }),
          "root of an Automerge document",
        )
      })
    })
  })
})

function assertThrows(fn: () => void, expectedMessage: string) {
  let thrown: unknown
  try {
    fn()
  } catch (err) {
    thrown = err
  }
  assert.isDefined(thrown, "expected function to throw")
  assert.include(
    thrown instanceof Error ? thrown.message : String(thrown),
    expectedMessage,
  )
}

function expectedHtml(lines: string[], activeIndex = 0): string {
  return lines
    .map((line, index) => {
      const active = index === activeIndex ? " cm-activeLine" : ""
      let lineHtml = line
      if (lineHtml === "") {
        lineHtml = "<br>"
      }
      return `<div class="cm-line${active}">${lineHtml}</div>`
    })
    .join("")
}

// We are using buttons to trigger undo and redo instead of keyboard shortcuts
// because the undo/redo keyboard shortcuts have inconsistent behaviour across platforms

function triggerUndo() {
  cy.get("button#undo").click()
}

function triggerRedo() {
  cy.get("button#redo").click()
}
