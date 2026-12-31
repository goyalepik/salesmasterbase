"use client";

import { Upload } from "lucide-react";
import { useState, useTransition } from "react";
import { saveMonthsAction } from "@/app/actions/months";

/** Founders and admins: adds or replaces a month on Sales Monitoring and the Sales Map from its files. */
export function AddMonth() {
  const [note, setNote] = useState(""), [busy, start] = useTransition();
  const send = (files: FileList | null) => {
    if (!files?.length) return;
    const form = new FormData();
    for (const f of files) form.append("file", f);
    start(async () => { try { setNote((await saveMonthsAction(form)).message); } catch { setNote("Couldn't send the files. Try again in a minute."); } });
  };
  return (
    <div className="fixed bottom-4 right-4 z-40 flex max-w-[min(380px,calc(100vw-32px))] flex-col items-end gap-2">
      {note ? <p role="status" className="rounded-lg border border-black/10 bg-white px-3 py-2 text-[13px] text-black shadow-md">{note}</p> : null}
      <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-black/15 bg-white px-3 py-2 text-[13px] font-medium text-black shadow-md focus-within:outline-2 focus-within:outline-blue-600 hover:bg-neutral-50">
        <Upload size={14} />{busy ? "Saving…" : "Add month"}
        <input type="file" accept=".json" multiple disabled={busy} className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
      </label>
    </div>
  );
}
