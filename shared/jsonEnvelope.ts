/** Accept only a single whole JSON block. Never extract content from surrounding prose. */
export function jsonEnvelope(s:string):string {
  return /^\s*```json[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(s)?.[1]??s;
}

