import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, Check, Copy, Linkedin, Mail, MessageCircle } from 'lucide-react';
import { RevealBlock } from './MotionPrimitives';

export function SupportSection() {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('nexoralabs111@gmail.com');
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      window.location.href = 'mailto:nexoralabs111@gmail.com';
    }
  };

  return (
    <section
      id="support"
      aria-labelledby="support-heading"
      className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8"
    >
      <div className="max-w-7xl mx-auto space-y-10">
        <RevealBlock className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#244B38]">
            SUPPORT &amp; DIRECT CONTACT
          </p>
          <h2
            id="support-heading"
            className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34] tracking-tight headline-balance"
          >
            Direct support from the team behind ByteBowl.
          </h2>
          <p className="text-base text-[#343A34]/80 leading-relaxed">
            Contact ByteBowl and Nexora Labs for technical assistance, account-related questions,
            BB Plus subscription enquiries, Android installation help, and general product feedback.
          </p>
        </RevealBlock>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 sm:p-7 flex flex-col justify-between gap-6 shadow-xs"
          >
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#DCE8DC] text-[#244B38] flex items-center justify-center mb-3">
                <Mail className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-[#343A34]/65">
                EMAIL SUPPORT
              </p>
              <p className="text-base font-semibold text-[#343A34] break-all">
                nexoralabs111@gmail.com
              </p>
              <p className="text-xs text-[#343A34]/70 leading-relaxed">
                Best for account enquiries, BB Plus billing checks, and detailed technical help.
              </p>
            </div>
            <div className="flex items-center gap-3 pt-3 border-t border-[#343A34]/10">
              <a
                href="mailto:nexoralabs111@gmail.com?subject=ByteBowl%20Support%20Request"
                className="text-sm font-semibold text-[#244B38] hover:underline"
              >
                Send email
              </a>
              <span className="text-[#343A34]/30" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#343A34]/75 hover:text-[#244B38] cursor-pointer"
              >
                {copiedEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#244B38]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy address</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 sm:p-7 flex flex-col justify-between gap-6 shadow-xs"
          >
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#DCE8DC] text-[#244B38] flex items-center justify-center mb-3">
                <MessageCircle className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-[#343A34]/65">
                WHATSAPP SUPPORT
              </p>
              <p className="text-base font-semibold text-[#343A34] tabular-nums">
                +234 913 907 2056
              </p>
              <p className="text-xs text-[#343A34]/70 leading-relaxed">
                Fast direct messaging for Android APK installation assistance and general questions.
              </p>
            </div>
            <div className="pt-3 border-t border-[#343A34]/10">
              <a
                href="https://wa.me/2349139072056"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#244B38] hover:underline"
              >
                <span>Message on WhatsApp</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 sm:p-7 flex flex-col justify-between gap-6 shadow-xs"
          >
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#DCE8DC] text-[#244B38] flex items-center justify-center mb-3">
                <Linkedin className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-[#343A34]/65">
                LINKEDIN CONTACT
              </p>
              <p className="text-base font-semibold text-[#343A34]">Benson</p>
              <p className="text-xs text-[#343A34]/70 leading-relaxed">
                Product lead for ByteBowl at Nexora Labs. Reach out via email or WhatsApp for direct
                product and feedback enquiries.
              </p>
            </div>
            <div className="pt-3 border-t border-[#343A34]/10">
              <a
                href="mailto:nexoralabs111@gmail.com?subject=Inquiry%20for%20Benson%20%E2%80%94%20ByteBowl"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#244B38] hover:underline"
              >
                <span>Email Benson via Nexora Labs</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
