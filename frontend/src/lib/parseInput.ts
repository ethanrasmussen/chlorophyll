export interface ParsedInput {
  cleanContent: string       // message content with directives stripped
  researchMode: boolean
  deckMode: boolean
  deckTopic: string
  designMode: boolean
  designDescription: string
  editDesignMode: boolean
  editDesignDescription: string
  multiBranch: { preamble: string; branches: string[]; suffix: string } | null
}

/**
 * Parse all special directives from raw input text.
 *
 * Supported directives:
 *   /research          — enables deep research mode (can appear anywhere)
 *   /deck [topic]      — generates a PowerPoint slide deck
 *   /branch <text>     — starts a new branch (text after /branch is branch-specific content)
 *   /endbranch <text>  — appended to every branch message (max one, must follow /branch)
 *
 * Combined message for each branch:
 *   [preamble] [branch_content] [suffix]  (space-joined, parts trimmed)
 */
export function parseInput(raw: string): ParsedInput {
  // 1. Strip /research
  const researchMode = /\/research\b/i.test(raw)
  let working = raw.replace(/\/research\b/gi, '').trim()

  // 2. Extract /deck [topic] — captures rest of the line as the topic
  const deckLineMatch = working.match(/\/deck(?:\s+([^\n]*))?/i)
  const deckMode = !!deckLineMatch
  const deckTopic = deckLineMatch ? (deckLineMatch[1] ?? '').trim() : ''
  working = working.replace(/\/deck(?:\s+[^\n]*)?/gi, '').trim()

  // 2b. Extract /editdesign [changes] — must come BEFORE /design to avoid /design matching within /editdesign
  const editDesignLineMatch = working.match(/\/editdesign(?:\s+([^\n]*))?/i)
  const editDesignMode = !!editDesignLineMatch
  const editDesignDescription = editDesignLineMatch ? (editDesignLineMatch[1] ?? '').trim() : ''
  working = working.replace(/\/editdesign(?:\s+[^\n]*)?/gi, '').trim()

  // 2c. Extract /design [description] — captures rest of the line as the description
  const designLineMatch = working.match(/\/design(?:\s+([^\n]*))?/i)
  const designMode = !!designLineMatch
  const designDescription = designLineMatch ? (designLineMatch[1] ?? '').trim() : ''
  working = working.replace(/\/design(?:\s+[^\n]*)?/gi, '').trim()

  // 3. Parse /branch + /endbranch
  const lines = working.split('\n')
  const preambleLines: string[] = []
  const branchChunks: string[][] = []
  let suffixLines: string[] | null = null
  let endbranchFound = false

  for (const line of lines) {
    const branchMatch = line.match(/^\/branch\s*(.*)$/)
    const endbranchMatch = line.match(/^\/endbranch\s*(.*)$/)

    if (endbranchMatch && !endbranchFound && branchChunks.length > 0) {
      endbranchFound = true
      suffixLines = [endbranchMatch[1]]
    } else if (endbranchFound) {
      suffixLines!.push(line)
    } else if (branchMatch) {
      branchChunks.push([branchMatch[1]])
    } else if (branchChunks.length > 0) {
      branchChunks[branchChunks.length - 1].push(line)
    } else {
      preambleLines.push(line)
    }
  }

  const branches = branchChunks.map(ls => ls.join('\n').trim()).filter(Boolean)
  const preamble = preambleLines.join('\n').trim()
  const suffix = suffixLines ? suffixLines.join('\n').trim() : ''

  const multiBranch = branches.length >= 2 ? { preamble, branches, suffix } : null

  // cleanContent: working text after stripping all directives
  // For deck/design mode with no remaining text, use the topic/description as the message
  const cleanContent = working || deckTopic || editDesignDescription || designDescription

  return { cleanContent, researchMode, deckMode, deckTopic, designMode, designDescription, editDesignMode, editDesignDescription, multiBranch }
}

/** Returns true if the raw input contains any /branch or /endbranch directive. */
export function hasBranchDirective(raw: string): boolean {
  return /\/branch\b|\/endbranch\b/i.test(raw)
}
