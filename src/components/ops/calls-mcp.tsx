import { callsMcpAction } from "@/app/actions/calls-mcp";
import { ActionForm, SubmitButton } from "@/components/ops/action-form";
import { CopyLink } from "@/components/ops/copy-link";

const Change = ({ to, label, first = false }: { to: string; label: string; first?: boolean }) => (
  <ActionForm action={callsMcpAction}><input type="hidden" name="change" value={to} /><SubmitButton tone={first ? "primary" : "quiet"}>{label}</SubmitButton></ActionForm>
);

/** Settings → Call rate in Claude: one link the team adds to Claude. */
export function CallsMcp({ path, phones, ready }: { path: string | null; phones: boolean; ready: boolean }) {
  return (
    <section className="mt-8" id="claude">
      <h2 className="text-[16px] font-semibold text-ink">Call rate in Claude</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">One link that lets Claude answer questions about the open call rate. It opens nothing else and can&rsquo;t change anything.</p>
      {!ready ? <p className="mt-3 text-[13px] text-muted">The link works on the live site, once DASHBOARD_ACCESS_CODE is set.</p> : (
        <div className="panel-strong mt-3 grid gap-3 px-3 py-3">
          <div className="flex flex-wrap items-center gap-3">
            {path ? <CopyLink path={path} label="Copy link for Claude" /> : <span className="text-[13px] text-muted">No link yet.</span>}
            <Change to="new" label={path ? "Replace link" : "Make the link"} first={!path} />
            {path ? <Change to="off" label="Turn off" /> : null}
            {path ? <Change to={phones ? "hide" : "show"} label={phones ? "Hide phone numbers" : "Show full phone numbers"} /> : null}
          </div>
          {path ? (
            <>
              <ol className="list-decimal pl-5 text-[13px] leading-6 text-muted">
                <li>In Claude, open Settings, then Connectors.</li>
                <li>Press Add custom connector. Name it EPIK Calls and paste the link. Leave the rest empty.</li>
                <li>Ask: &ldquo;What was our open call rate yesterday?&rdquo;</li>
              </ol>
              <p className="text-[12px] text-faint">{phones ? "Claude can see customers' full phone numbers." : "Claude sees only the last 4 digits of phone numbers."} Anyone with the link can use it, so share it only with the team. Replacing it stops the old one.</p>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
