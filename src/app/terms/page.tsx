import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — agint-app",
  description:
    "Terms of Service for agint-app, a web dashboard for managing and publishing original 3D explainer videos via official APIs.",
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-10 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to agint-app</span>
          </Link>
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Privacy Policy</span>
          </Link>
        </div>

        <article className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 sm:p-10">
          <div className="mb-6 flex items-center gap-3 border-b border-zinc-200 pb-6 dark:border-zinc-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-2xl">
                Terms of Service
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                agint-app · Last updated: December 22, 2026
              </p>
            </div>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                1. Overview of Service
              </h2>
              <p>
                <strong>agint-app</strong> is a private web-based media management dashboard built to
                organize, preview, and publish original 3D engineering and educational explainer
                videos to authorized creator accounts on TikTok (and other supported platforms) using
                official platform APIs.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                2. Authorized Use &amp; TikTok API Compliance
              </h2>
              <p>
                By connecting a TikTok account to agint-app via official TikTok OAuth, you represent
                that you own or have explicit authorization to manage that TikTok account. Every
                upload or draft submission to TikTok is triggered manually by an authenticated user
                and is subject to TikTok&apos;s Terms of Service, Community Guidelines, and Developer
                Terms.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                3. Content Ownership &amp; Responsibility
              </h2>
              <p>
                You retain 100% ownership and responsibility for all original 3D explainer videos,
                titles, descriptions, and media files managed through agint-app. You agree not to
                use agint-app to upload unlawful, infringing, deceptive, spam, or policy-violating
                content.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                4. Revoking Access &amp; Account Disconnection
              </h2>
              <p>
                You may disconnect your TikTok account at any time from the TikTok section inside
                agint-app or directly from your TikTok account security settings. Disconnecting
                revokes our stored access credentials and stops any future publishing actions.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                5. Service Availability &amp; Disclaimer
              </h2>
              <p>
                agint-app is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
                Platform publishing availability depends on third-party APIs (including TikTok&apos;s
                Content Posting API). We are not liable for third-party API downtime, rate limits, or
                moderation decisions made by external platforms.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                6. Changes to These Terms
              </h2>
              <p>
                We may update these Terms of Service periodically to reflect API or product updates.
                Continued use of agint-app after updates constitutes acceptance of the revised terms.
              </p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
}
