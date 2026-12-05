import type { Metadata } from 'next';
import { SiteHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Terms & privacy (draft)' };

/**
 * Plain-language DRAFT summary. The binding Terms and Privacy Notice must be drafted and
 * reviewed by Nigerian counsel (NDPA 2023) before public launch — see docs/compliance.
 */
export default function LegalPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-4">
        <p className="rounded-xl border border-clay/40 bg-sand p-4 text-subheadline text-clay-deep">
          <strong>Draft for the closed pilot.</strong> This summary is pending review by Nigerian
          legal counsel and will be replaced by the full Terms and Privacy Notice before public
          launch.
        </p>
        <h1 className="mt-8 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Terms &amp; privacy, in plain language
        </h1>
        <div className="mt-6 space-y-6 leading-relaxed text-ink-soft">
          <section>
            <h2 className="text-lg font-semibold text-ink">What we collect at sign-in</h2>
            <p>
              Your mobile number, to verify it is yours and to sign you in. It is stored encrypted.
              We record that you confirmed you are 18 or older and the version of these terms you
              accepted.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-ink">What an account does not do</h2>
            <p>
              Creating an account does not make you visible to anyone and does not enrol you in
              matchmaking. Matchmaking participation, any optional details and what may be shared
              are each separate choices you make later — and can change or withdraw at any time.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-ink">Who can see your information</h2>
            <p>
              No public profiles exist. Friends who nominate or recommend you never see your private
              preferences or conversations. Staff access is limited by role and recorded in an audit
              log.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-ink">Your rights</h2>
            <p>
              Under the Nigeria Data Protection Act 2023 you may request access to, correction of,
              or deletion of your data, and withdraw consent. In-app controls for these requests are
              being built for the pilot.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-ink">Safety</h2>
            <p>
              Verification and recommendations add confidence but never guarantee anyone&apos;s
              character or intentions. Please meet in public and tell someone you trust.
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
