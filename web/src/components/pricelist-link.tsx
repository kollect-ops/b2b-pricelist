import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile } from "@/components/turnstile";

// Hidden "link" next to the logo (white on the white header) for Kollect sales staff. It asks for an
// email; the server emails a download link for the full price list PDF to staff addresses only
// (PRICELIST_EMAILS). Other addresses get nothing and Kollect is alerted. It shows the same answer for
// any address, so it reveals nothing to customers.
export function PriceListLink({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const close = () => { setOpen(false); setState("idle"); setError(null); setEmail(""); setToken(null); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (turnstileSiteKey && !token) { setError("Please complete the check first."); return; }
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/pricelist-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), turnstileToken: token ?? undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
      setState("sent");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-white bg-transparent text-xs cursor-default self-end focus:outline-none" tabIndex={-1} data-testid="link-pricelist-pdf">
        link
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={close}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="pricelist-link-title">
            <div className="flex items-start justify-between gap-4">
              <h2 id="pricelist-link-title" className="text-lg font-bold text-slate-900">Download the price list</h2>
              <button type="button" onClick={close} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            {state === "sent" ? (
              <>
                <p className="text-sm text-slate-600" data-testid="text-pricelist-link-sent">
                  If this address can get the price list, a download link is on its way to <strong>{email.trim()}</strong>. It works for 24 hours.
                </p>
                <Button className="w-full" onClick={close}>Done</Button>
              </>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <p className="text-sm text-slate-600">Enter your email and we will send you a link to the full price list (PDF).</p>
                <Input type="email" required autoFocus autoComplete="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" data-testid="input-pricelist-email" />
                {turnstileSiteKey && <Turnstile siteKey={turnstileSiteKey} onToken={setToken} />}
                {error && <p className="text-sm text-red-600">{error}</p>}
                <Button type="submit" className="w-full" disabled={state === "sending"} data-testid="button-pricelist-send">
                  {state === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Email me the link"}
                </Button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
