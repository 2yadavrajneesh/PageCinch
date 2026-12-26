import { useMemo, useState } from "react";

/** Hands the file to the phone's share sheet (WhatsApp, email and so on), where the browser can. */
export function Share({ blob, name }: { blob: Blob; name: string }) {
  const [failed, setFailed] = useState(false);
  const file = useMemo(() => new File([blob], name, { type: "application/pdf" }), [blob, name]);
  if (typeof navigator === "undefined" || !navigator.canShare?.({ files: [file] })) return null;

  return (
    <>
      <button className="btn" onClick={() => {
        setFailed(false);
        // Closing the share sheet is not a failure.
        navigator.share({ files: [file] }).catch((e: Error) => setFailed(e.name !== "AbortError"));
      }}>Share</button>
      {failed && <p className="note bad">The browser could not share this file. Download it and share it from there.</p>}
    </>
  );
}
