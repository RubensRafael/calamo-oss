import Link from "next/link";
import { SUPPORT_EMAIL } from "@calamo/shared";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Policies — Calamo",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex h-14 items-center border-b border-border px-6 lg:px-10">
        <Link
          href="/"
          className="text-sm font-semibold tracking-tight text-foreground"
        >
          Calamo
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14 lg:px-10">
        <h1 className="mb-10 text-2xl font-semibold">Terms &amp; Policies</h1>

        <section className="mb-10">
          <h2 className="mb-3 text-base font-semibold">About Calamo</h2>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            Calamo is a no-code backend builder. It lets developers and teams
            define database objects, compose automated actions, and expose them
            as REST API endpoints or MCP tools — without writing server code.
            Calamo is provided as a software-as-a-service subscription.
          </p>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 text-base font-semibold">Terms of Use</h2>
          <ul className="space-y-2 text-[14px] leading-relaxed text-muted-foreground">
            <li>
              You must be at least 18 years old and agree to these terms to use
              Calamo.
            </li>
            <li>
              You are responsible for all data you store and all API endpoints
              you expose through the platform.
            </li>
            <li>
              You may not use Calamo for unlawful purposes or in violation of
              applicable regulations.
            </li>
            <li>
              We reserve the right to suspend accounts that breach these terms.
            </li>
          </ul>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 text-base font-semibold">
            Refund &amp; Dispute Policy
          </h2>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            Subscription payments are non-refundable except in cases of billing
            errors on our part. If you believe you were charged incorrectly,
            contact us at{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              {SUPPORT_EMAIL}
            </a>{" "}
            within 14 days of the charge and we will review your case and issue
            a refund if applicable.
          </p>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 text-base font-semibold">Cancellation Policy</h2>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            You may cancel your subscription at any time from your billing
            settings. Upon cancellation, your access continues until the end of
            the current billing period. No further charges are made after
            cancellation.
          </p>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 text-base font-semibold">
            Contact &amp; Support
          </h2>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            For questions about your account, billing, or these policies, reach
            us at{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>
      </main>

      <footer className="border-t border-border px-6 py-5 lg:px-10">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <span className="text-[12px] text-muted-foreground">
            &copy; 2026 Calamo &mdash; Rubens Rafael
          </span>
          <Link
            href="/"
            className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
          >
            Back to home
          </Link>
        </div>
      </footer>
    </div>
  );
}
