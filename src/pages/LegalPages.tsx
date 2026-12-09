import { ArrowLeft } from 'lucide-react';

interface LegalPageProps {
  mode: 'privacy' | 'terms';
  onNavigateHome: () => void;
}

export function LegalPage({ mode, onNavigateHome }: LegalPageProps) {
  const isPrivacy = mode === 'privacy';

  return (
    <main className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto space-y-8">
      <button
        type="button"
        onClick={onNavigateHome}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#244B38] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to ByteBowl Home</span>
      </button>

      <article className="rounded-3xl bg-[#FFFFFF] border border-[#343A34]/10 p-8 sm:p-12 space-y-6">
        <div className="space-y-2 border-b border-[#343A34]/10 pb-6">
          <p className="text-xs font-semibold tracking-wide text-[#244B38]">
            BYTEBOWL · NEXORA LABS
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34]">
            {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
          </h1>
          <p className="text-xs text-[#343A34]/65">Effective Date: December 2026</p>
        </div>

        {isPrivacy ? (
          <div className="space-y-5 text-sm sm:text-base text-[#343A34]/85 leading-relaxed">
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                1. Information We Collect
              </h2>
              <p>
                ByteBowl collects only the information required to run recipe discovery, pantry
                management, community sharing, and Android release delivery. On this public
                website, we do not run invasive advertising trackers.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                2. Subscriptions &amp; Payments
              </h2>
              <p>
                BB Plus memberships (₦3,000/month) are processed externally through Paystack.
                ByteBowl does not directly store raw debit/credit card numbers on this website.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                3. Contact Us
              </h2>
              <p>
                For privacy inquiries or data requests, contact Nexora Labs at{' '}
                <a href="mailto:nexoralabs111@gmail.com" className="text-[#244B38] underline">
                  nexoralabs111@gmail.com
                </a>
                .
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-5 text-sm sm:text-base text-[#343A34]/85 leading-relaxed">
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                1. Acceptance of Terms
              </h2>
              <p>
                By accessing the ByteBowl website or downloading the official ByteBowl Android APK,
                you agree to these Terms of Service provided by Nexora Labs.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                2. APK Distribution &amp; Official Releases
              </h2>
              <p>
                Official ByteBowl Android builds are distributed exclusively after the scheduled
                launch window via authorized signed downloads. Do not redistribute modified APK
                packages.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-[#343A34]">
                3. BB Plus &amp; Kitchen Guidance
              </h2>
              <p>
                Nutritional estimates and AI Kitchen Assistant guidance provided within ByteBowl are
                for informational culinary purposes. Always exercise standard food-safety and
                allergen precautions when preparing meals.
              </p>
            </section>
          </div>
        )}
      </article>
    </main>
  );
}
