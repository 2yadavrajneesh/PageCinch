/** Says what went wrong in everyday words, and what to do about it. */
export function explain({ memory, detail }: { memory: boolean; detail: string }) {
  if (memory) return "Your device ran out of memory. Close other tabs and apps, then try again, or use a computer.";
  if (/did not load|fetch|network|import|wasm/i.test(detail))
    return "The compression engine could not be loaded. Check your connection, then try again.";
  return "This PDF could not be read. It may be damaged or incomplete. Try downloading or saving it again.";
}
