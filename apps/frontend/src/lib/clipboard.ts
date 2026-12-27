/** Copies a text that is not there yet. Call it in the click: Safari refuses to copy after a wait. */
export async function copyWhenReady(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem === "undefined") {
    await navigator.clipboard.writeText(await text);
    return;
  }
  const blob = text.then((ready) => new Blob([ready], { type: "text/plain" }));
  // The browser can refuse before the text fails, and then nobody waits for it.
  blob.catch(() => {});
  await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
}
