import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Layers,
  ListChecks,
  Utensils,
} from 'lucide-react';
import { AppMockupShowcase } from './AppMockupShowcase';
import { RevealBlock } from './MotionPrimitives';

interface WorkflowStep {
  id: string;
  stepNumber: string;
  title: string;
  summary: string;
  detail: string;
  previewTitle: string;
  previewPoints: string[];
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'step-1',
    stepNumber: 'STEP 1',
    title: 'Select your ingredients',
    summary: 'Tap what is already in your kitchen and maintain your pantry.',
    detail:
      'Open ByteBowl and select Nigerian market staples and everyday ingredients you already own—tomatoes, scotch bonnet, egusi, palm oil, yam, plantain, crayfish, grains, or herbs.',
    previewTitle: 'Pantry Selection',
    previewPoints: [
      'Recognizes Nigerian kitchen staples and international essentials',
      'Saves pantry state across cooking sessions',
      'Not a grocery cart or food delivery storefront',
    ],
  },
  {
    id: 'step-2',
    stepNumber: 'STEP 2',
    title: 'Discover matching recipes',
    summary: 'ByteBowl checks your pantry against its curated recipe catalogue.',
    detail:
      'Instead of guessing dinner or scrolling endless social feeds, ByteBowl matches your real kitchen inventory against verified Nigerian and global dishes.',
    previewTitle: 'Curated Catalogue Match',
    previewPoints: [
      'Nigerian-first database maintained for ingredient accuracy',
      'Includes traditional regional soups, stews, grills, and rice dishes',
      'Ranks matches automatically by ingredient coverage',
    ],
  },
  {
    id: 'step-3',
    stepNumber: 'STEP 3',
    title: 'Sort by real readiness',
    summary: 'See Ready to Cook, Possible with Substitutions, and Almost There.',
    detail:
      'ByteBowl tells you immediately whether you can start cooking right away, swap a single staple using what you have, or note just one missing item.',
    previewTitle: 'Clear Three-Tier Sorting',
    previewPoints: [
      'Ready to Cook — 100% of required ingredients are in your pantry',
      'Possible with Substitutions — cook today using practical local swaps',
      'Almost There — just one or two missing staples away',
    ],
  },
  {
    id: 'step-4',
    stepNumber: 'STEP 4',
    title: 'Follow practical instructions',
    summary: 'Cook confidently with step-by-step preparation and swap notes.',
    detail:
      'Follow clear prep steps, practical Nigerian kitchen measurements, built-in substitution guidance, and community cook-along notes from start to finish.',
    previewTitle: 'Guided Cooking Steps',
    previewPoints: [
      'Structured cooking sequence with zero fluff',
      'Substitution tips right beside the ingredients list',
      'Share finished plates with the ByteBowl community',
    ],
  },
];

export function WorkflowSection() {
  const [activeId, setActiveId] = useState<string>('step-1');
  const activeStep = WORKFLOW_STEPS.find((s) => s.id === activeId) ?? WORKFLOW_STEPS[0];

  return (
    <section
      id="how-it-works"
      aria-labelledby="workflow-heading"
      className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-[#EFE9DA]/65"
    >
      <div className="max-w-7xl mx-auto space-y-12">
        <RevealBlock className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#244B38]">
            HOW BYTEBOWL WORKS
          </p>
          <h2
            id="workflow-heading"
            className="font-editorial text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-[#343A34] tracking-tight headline-balance"
          >
            Built to answer one question: “What can I cook with the ingredients I already have?”
          </h2>
          <p className="text-base text-[#343A34]/80 leading-relaxed">
            ByteBowl is an ingredient-to-recipe discovery and pantry application—not a grocery
            delivery app or restaurant ordering marketplace.
          </p>
        </RevealBlock>

        {/* Interactive 4-Step Flow + Active Stage Detail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {WORKFLOW_STEPS.map((step, index) => {
              const isActive = step.id === activeId;
              return (
                <motion.button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveId(step.id)}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  aria-pressed={isActive}
                  className={`text-left rounded-2xl p-5 sm:p-6 border transition-colors flex flex-col justify-between gap-4 cursor-pointer ${
                    isActive
                      ? 'bg-[#244B38] text-[#F7F3E9] border-[#244B38] shadow-sm'
                      : 'bg-[#FFFFFF] text-[#343A34] border-[#343A34]/12 hover:border-[#244B38]/40'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-mono font-semibold tracking-wide ${
                          isActive ? 'text-[#E99A45]' : 'text-[#244B38]'
                        }`}
                      >
                        {step.stepNumber}
                      </span>
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          isActive ? 'text-[#DCE8DC]/80' : 'text-[#343A34]/45'
                        }`}
                      >
                        0{index + 1}/04
                      </span>
                    </div>
                    <h3 className="font-editorial text-xl font-bold">{step.title}</h3>
                    <p
                      className={`text-sm leading-relaxed ${
                        isActive ? 'text-[#DCE8DC]' : 'text-[#343A34]/75'
                      }`}
                    >
                      {step.summary}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      isActive ? 'text-[#F7F3E9]' : 'text-[#244B38]'
                    }`}
                  >
                    <span>{isActive ? 'Viewing stage' : 'View stage'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </motion.button>
              );
            })}

            {/* Active stage narrative summary beneath tiles */}
            <div className="sm:col-span-2 rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStep.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-[#343A34]/10 pb-3">
                    <div>
                      <p className="text-xs font-mono font-semibold text-[#E99A45]">
                        {activeStep.stepNumber}
                      </p>
                      <h3 className="font-editorial text-xl font-bold text-[#244B38]">
                        {activeStep.previewTitle}
                      </h3>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-[#DCE8DC] text-[#244B38] flex items-center justify-center shrink-0">
                      {activeStep.id === 'step-1' ? (
                        <ListChecks className="w-4 h-4" aria-hidden="true" />
                      ) : activeStep.id === 'step-2' ? (
                        <BookOpenCheck className="w-4 h-4" aria-hidden="true" />
                      ) : activeStep.id === 'step-3' ? (
                        <Layers className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Utensils className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-[#343A34]/85 leading-relaxed">{activeStep.detail}</p>
                  <ul className="grid grid-cols-1 gap-2">
                    {activeStep.previewPoints.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-xs sm:text-sm text-[#343A34]">
                        <CheckCircle2
                          className="w-4 h-4 text-[#244B38] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Right: Live Interactive Pantry Matcher */}
          <div className="lg:col-span-6">
            <AppMockupShowcase />
          </div>
        </div>
      </div>
    </section>
  );
}
