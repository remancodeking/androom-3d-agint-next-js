import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — agint-app",
  description:
    "Privacy Policy for agint-app explaining TikTok OAuth permissions, minimal data usage, and zero data sharing.",
};

export default function PrivacyPage() {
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
            href="/terms"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Terms of Service</span>
          </Link>
        </div>

        <article className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 sm:p-10">
          <div className="mb-6 flex items-center gap-3 border-b border-zinc-200 pb-6 dark:border-zinc-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-2xl">
                Privacy Policy
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                agint-app · Last updated: December 22, 2026
              </p>
            </div>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                1. Information We Access
              </h2>
              <p>
                When you choose to connect your TikTok account to <strong>agint-app</strong> through
                official TikTok OAuth, we request only the minimum permissions required for the
                dashboard to operate:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">
                    user.info.basic
                  </code>{" "}
                  — Basic account identity (Open ID, display name, handle, and avatar URL) solely to
                  display which TikTok creator account is connected inside your dashboard.
                </li>
                <li>
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">
                    video.upload
                  </code>{" "}
                  and/or{" "}
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">
                    video.publish
                  </code>{" "}
                  — Used strictly to send your original 3D explainer videos to your TikTok inbox
                  drafts or creator feed when you manually click upload or publish.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                2. How We Use Your Data
              </h2>
              <p>
                Connected TikTok profile details and OAuth tokens are used exclusively to display
                your linked account status and execute video upload actions that you explicitly
                initiate inside agint-app. We never post or modify content automatically without your
                manual action.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                3. No Selling or Third-Party Sharing
              </h2>
              <p>
                We do <strong>not</strong> sell, rent, trade, or share your TikTok account data,
                OAuth tokens, or video metadata with any third parties, advertisers, or data brokers.
                Data is only transmitted directly to official TikTok API endpoints as needed to
                complete your requested authentication or video uploads.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                4. Data Security &amp; Retention
              </h2>
              <p>
                OAuth access and refresh tokens are encrypted at rest in our private database and
                transmitted strictly over HTTPS. We retain your connected account record only while
                your account remains linked to agint-app.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                5. Deleting &amp; Revoking Your Data
              </h2>
              <p>
                You can disconnect your TikTok account at any time inside agint-app&apos;s TikTok
                dashboard, which immediately removes stored OAuth tokens from our database. You may
                also revoke agint-app&apos;s access at any time in your TikTok account settings.
              </p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
}
