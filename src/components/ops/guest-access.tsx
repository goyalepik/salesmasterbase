import { guestCodeAction } from "@/app/actions/guest";
import { ActionForm, SubmitButton } from "@/components/ops/action-form";

/** Settings → Guest code: for someone outside the team. */
export function GuestAccess({ code, ready }: { code: string | null; ready: boolean }) {
  return (
    <section className="mt-8" id="guest">
      <h2 className="text-[16px] font-semibold text-ink">Guest code</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">
        For someone outside the team. They see every card on the home page, but can open only <strong className="text-ink">Sales Map</strong> and <strong className="text-ink">Intelligent Sales Monitoring</strong> (it shows margins and EBITDA). Everything else says Ask BG.
      </p>
      {!ready ? <p className="mt-3 text-[13px] text-muted">The guest code works on the live site, once DASHBOARD_ACCESS_CODE is set.</p> : (
        <div className="panel-strong mt-3 flex flex-wrap items-center gap-3 px-3 py-3">
          {code ? <code className="select-all text-[18px] font-semibold tracking-wider text-ink">{code}</code> : <span className="text-[13px] text-muted">No guest code yet. Nobody can sign in as a guest.</span>}
          <ActionForm action={guestCodeAction}><input type="hidden" name="change" value="new" /><SubmitButton tone={code ? "quiet" : "primary"}>{code ? "Replace code" : "Make a guest code"}</SubmitButton></ActionForm>
          {code ? <ActionForm action={guestCodeAction}><input type="hidden" name="change" value="off" /><SubmitButton tone="quiet">Turn off</SubmitButton></ActionForm> : null}
          {code ? <p className="w-full text-[12px] text-faint">Replacing it or turning it off signs out everyone who used it.</p> : null}
        </div>
      )}
    </section>
  );
}
