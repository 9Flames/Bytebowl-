import { useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Check,
  Globe,
  Mail,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import { ImageWithFallback } from './ImageWithFallback';
import { EASE_OUT_EXPO, ParallaxFoodPhoto, RevealBlock } from './MotionPrimitives';
import { ByteBowlLogoMark } from './Navbar';
import { SupportSection } from './SupportSection';

interface HomeSectionsProps {
  onNavigate: (path: string, hash?: string) => void;
}

const FEATURED_DISHES = [
  {
    title: 'Smoky Party Jollof & Dodo',
    category: 'Nigerian Classics',
    meta: 'Classic Nigerian Kitchen · 45 min',
    description:
      'Built around plum tomatoes, tatashe, scotch bonnet, long-grain rice, and sweet fried plantain.',
    image: '/src/assets/images/dish_jollof_plantain_1796746235658.jpg',
    alt: 'Nigerian Jollof rice plated with golden fried sweet plantains and roasted chicken',
  },
  {
    title: 'Egusi Soup & Pounded Yam',
    category: 'Regional Soups',
    meta: 'Traditional Regional Dishes · 40 min',
    description:
      'Ground melon seeds gently toasted in palm oil with fresh ugu greens, crayfish, and rich stock.',
    image: '/src/assets/images/dish_egusi_pounded_yam_1796746237089.jpg',
    alt: 'Nigerian Egusi melon seed soup with leafy greens beside smooth pounded yam',
  },
  {
    title: 'Catfish Pepper Soup & Suya',
    category: 'Riverine & Grills',
    meta: 'Riverine & Grill Heritage · 30 min',
    description:
      'Fragrant calabash nutmeg, uda, and scent leaf broth paired with yaji-spiced grilled beef.',
    image: '/src/assets/images/dish_pepper_soup_suya_1796746236938.jpg',
    alt: 'Steaming Nigerian catfish pepper soup with suya skewers and fresh lime wedges',
  },
];

const FREE_CORE_ITEMS = [
  'Ingredient-to-recipe pantry matching',
  'Ready to Cook, Possible with Substitutions & Almost There sorting',
  'Core Nigerian & regional dish catalogue',
  'Practical step-by-step cooking instructions',
  'Community cooking logs and saved collections',
];

const BB_PLUS_BENEFITS = [
  {
    title: 'AI Kitchen Assistant',
    detail:
      'Contextual cooking help, real-time ingredient substitutions, and meal suggestions for eligible BB Plus subscribers.',
  },
  {
    title: 'Advanced Nutrition Estimates',
    detail:
      'Per-serving macro and calorie breakdowns adapted for Nigerian dishes and local portion styles.',
  },
  {
    title: 'Rare & Regional Nigerian Recipes',
    detail:
      'Expanded culinary archives across northern, eastern, western, and riverine kitchens.',
  },
  {
    title: 'International Recipe Collections',
    detail:
      'Curated global dishes designed around ingredients you can source locally.',
  },
  {
    title: 'Advanced Pantry Features',
    detail:
      'Deeper pantry organization, multi-ingredient filter controls, and kitchen restock tools.',
  },
];

export function HomeSections({ onNavigate }: HomeSectionsProps) {
  const [activeCollection, setActiveCollection] = useState<'All' | 'Nigerian Classics' | 'Regional Soups' | 'Riverine & Grills'>('All');

  const filteredDishes =
    activeCollection === 'All'
      ? FEATURED_DISHES
      : FEATURED_DISHES.filter((d) => d.category === activeCollection);

  return (
    <>
      {/* DISCOVER SECTION */}
      <section
        id="discover"
        className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 border-t border-[#343A34]/10"
      >
        <div className="max-w-7xl mx-auto space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <RevealBlock className="lg:col-span-6 space-y-4">
              <p className="text-xs font-semibold tracking-wide text-[#244B38]">
                CULINARY DISCOVERY &amp; PANTRY COVERAGE
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34] tracking-tight headline-balance">
                Nigerian-first recipes, regional depth, and global variety.
              </h2>
              <p className="text-base text-[#343A34]/80 leading-relaxed">
                From everyday Jollof and Egusi to traditional regional soups, street-style grills,
                and curated international collections, ByteBowl organizes recipes around real home
                pantries rather than grocery storefronts.
              </p>

              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 p-4 space-y-1">
                  <p className="text-sm font-semibold text-[#244B38]">
                    Traditional &amp; Regional Nigerian Dishes
                  </p>
                  <p className="text-xs text-[#343A34]/75 leading-relaxed">
                    Understands local staples—palm oil, iru, crayfish, garri, ogbono, and scent leaf.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 p-4 space-y-1">
                  <p className="text-sm font-semibold text-[#244B38] flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-[#E99A45]" aria-hidden="true" />
                    <span>International Collections</span>
                  </p>
                  <p className="text-xs text-[#343A34]/75 leading-relaxed">
                    Explore curated dishes from beyond Nigeria matched to the same kitchen pantry.
                  </p>
                </div>
              </div>
            </RevealBlock>

            <div className="lg:col-span-6">
              <ParallaxFoodPhoto
                src="/src/assets/images/pantry_fresh_ingredients_1796746235850.jpg"
                alt="Fresh Nigerian kitchen ingredients including tomatoes, scotch bonnet peppers, crayfish, egusi seeds, and leafy greens"
                fallbackTitle="Fresh Nigerian Kitchen Pantry"
                aspectClass="aspect-[16/9]"
              />
            </div>
          </div>

          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-2xl font-bold text-[#343A34]">
                Featured Catalogue Highlights
              </h3>
              <div className="flex flex-wrap gap-2">
                {(['All', 'Nigerian Classics', 'Regional Soups', 'Riverine & Grills'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCollection(cat)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        activeCollection === cat
                          ? 'bg-[#244B38] text-[#F7F3E9]'
                          : 'bg-[#FFFFFF] text-[#343A34] border border-[#343A34]/12 hover:bg-[#EFE9DA]'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {filteredDishes.map((dish, idx) => (
                <motion.article
                  key={dish.title}
                  layout
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.45, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                  whileHover={{ y: -4 }}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 overflow-hidden flex flex-col shadow-xs transition-shadow hover:shadow-md"
                >
                  <div className="aspect-[4/3] overflow-hidden">
                    <ImageWithFallback
                      src={dish.image}
                      alt={dish.alt}
                      fallbackTitle={dish.title}
                      className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-medium text-[#343A34]/60">{dish.meta}</p>
                      <h4 className="font-editorial text-xl font-bold text-[#343A34] mt-1">
                        {dish.title}
                      </h4>
                      <p className="text-sm text-[#343A34]/80 mt-2 leading-relaxed">
                        {dish.description}
                      </p>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FREE APP VS OPTIONAL BB PLUS SECTION */}
      <section
        id="bb-plus"
        className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-[#DCE8DC]/55 border-y border-[#343A34]/10"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <RevealBlock className="lg:col-span-5 space-y-5">
            <p className="text-xs font-semibold tracking-wide text-[#244B38]">
              FREE ANDROID APP &amp; OPTIONAL BB PLUS
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34] tracking-tight headline-balance">
              Free to download. Optional BB Plus inside the app.
            </h2>
            <p className="text-base text-[#343A34]/80 leading-relaxed">
              You never need to pay or enter card details before downloading ByteBowl. Core
              ingredient matching, pantry tracking, and Nigerian recipe discovery are free on Android.
            </p>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 space-y-4">
              <div className="flex items-baseline justify-between border-b border-[#343A34]/10 pb-3">
                <div>
                  <p className="text-sm font-bold text-[#244B38]">ByteBowl for Android</p>
                  <p className="text-xs text-[#343A34]/65">Core discovery &amp; pantry app</p>
                </div>
                <span className="font-editorial text-2xl font-bold text-[#244B38]">Free</span>
              </div>

              <ul className="space-y-2 text-xs sm:text-sm text-[#343A34]/85">
                {FREE_CORE_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#244B38] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-2 border-t border-[#343A34]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-[#343A34]/70">
                  Optional BB Plus upgrade inside app:{' '}
                  <strong className="text-[#343A34]">₦3,000 / month</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/download')}
                  className="text-xs font-semibold text-[#244B38] hover:underline text-left sm:text-right cursor-pointer whitespace-nowrap"
                >
                  View APK release details
                </button>
              </div>
            </div>
          </RevealBlock>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {BB_PLUS_BENEFITS.map((item, idx) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.4, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
                className={`rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 p-6 space-y-2 ${
                  idx === 0 ? 'sm:col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#244B38]">
                    <Sparkles className="w-4 h-4 text-[#E99A45] shrink-0" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-[#343A34]">{item.title}</h3>
                  </div>
                  <span className="text-xs font-medium text-[#343A34]/55">BB Plus</span>
                </div>
                <p className="text-sm text-[#343A34]/80 leading-relaxed">{item.detail}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* COMMUNITY SECTION */}
      <section id="community" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <RevealBlock className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold tracking-wide text-[#244B38]">
              COMMUNITY COOKING
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34] tracking-tight headline-balance">
              Share what comes out of your kitchen.
            </h2>
            <p className="text-base text-[#343A34]/80 leading-relaxed">
              Cooking in Nigeria has always been communal. ByteBowl gives home cooks a dedicated
              space to share finished plates, swap family twists on regional classics, and learn
              from people cooking with the same ingredients.
            </p>
          </RevealBlock>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                icon: Share2,
                title: 'Kitchen Logs',
                body: 'Post photos of meals you cooked, note spice adjustments, and document kitchen wins.',
              },
              {
                icon: Users,
                title: 'Cook-Along Notes',
                body: 'Discuss regional variations, ingredient alternatives, and prep tips directly on recipes.',
              },
              {
                icon: BookOpen,
                title: 'Saved Collections',
                body: 'Organize weekend family dishes, quick weekday meals, and personal kitchen favorites.',
              },
            ].map((card, idx) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.title}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                  whileHover={{ y: -3 }}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 p-6 space-y-3"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#EFE9DA] text-[#244B38] flex items-center justify-center">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-[#343A34]">{card.title}</h3>
                  <p className="text-sm text-[#343A34]/75 leading-relaxed">{card.body}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* PARTNERSHIPS SECTION */}
      <section
        id="partnerships"
        className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-[#EFE9DA] border-y border-[#343A34]/10"
      >
        <RevealBlock className="max-w-7xl mx-auto rounded-3xl bg-[#FFFFFF] border border-[#343A34]/10 p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold tracking-wide text-[#244B38]">
              BRAND PARTNERSHIPS
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#343A34] tracking-tight headline-balance">
              Partner Kitchen Picks for food and pantry brands.
            </h2>
            <p className="text-base text-[#343A34]/80 leading-relaxed">
              ByteBowl offers transparent, culinary-first collaborations through{' '}
              <strong className="font-semibold text-[#343A34]">Partner Kitchen Picks</strong>—curated,
              clearly labeled sponsored recipes built around real cooking utility rather than
              intrusive banner ads.
            </p>
            <p className="text-sm text-[#343A34]/70 leading-relaxed">
              Interested food producers, spice brands, cookware makers, and culinary creators can
              reach the Nexora Labs partnerships desk directly.
            </p>
          </div>

          <div className="lg:col-span-5 flex flex-col sm:items-end justify-center gap-3">
            <a
              href="mailto:nexoralabs111@gmail.com?subject=ByteBowl%20Partner%20Kitchen%20Picks%20Inquiry"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#244B38] hover:bg-[#193628] text-[#F7F3E9] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Contact Partnerships Team</span>
            </a>
            <p className="text-xs text-[#343A34]/65 sm:text-right">
              Direct desk: nexoralabs111@gmail.com
            </p>
          </div>
        </RevealBlock>
      </section>

      {/* SUPPORT SECTION */}
      <SupportSection />

      {/* EDITORIAL FOOTER */}
      <footer className="bg-[#193628] text-[#F7F3E9] py-14 px-4 sm:px-6 lg:px-8 border-t border-[#DCE8DC]/15">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[#F7F3E9]/15">
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <ByteBowlLogoMark className="w-8 h-8" />
              <span className="font-editorial text-2xl font-bold">ByteBowl</span>
            </div>
            <p className="text-sm text-[#DCE8DC]/85 max-w-sm leading-relaxed">
              Good food starts with what you have. Nigerian-first recipe discovery, pantry
              matching, and community cooking experiences.
            </p>
            <p className="text-xs text-[#DCE8DC]/75 font-medium">
              Developed by Nexora Labs
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#E99A45]">NAVIGATION</p>
            <ul className="space-y-2 text-sm text-[#F7F3E9]/85">
              {[
                { label: 'Home', path: '/', hash: '#top' },
                { label: 'How It Works', path: '/', hash: '#how-it-works' },
                { label: 'Discover', path: '/', hash: '#discover' },
                { label: 'BB Plus', path: '/', hash: '#bb-plus' },
                { label: 'Community', path: '/', hash: '#community' },
                { label: 'Partnerships', path: '/', hash: '#partnerships' },
                { label: 'Download APK', path: '/download' },
              ].map((link) => (
                <li key={link.label}>
                  <a
                    href={link.hash ? `/${link.hash}` : link.path}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(link.path, link.hash);
                    }}
                    className="hover:text-[#E99A45] transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#E99A45]">SUPPORT &amp; LEGAL</p>
            <ul className="space-y-2 text-sm text-[#F7F3E9]/85">
              <li>
                <a href="mailto:nexoralabs111@gmail.com" className="hover:text-[#E99A45]">
                  nexoralabs111@gmail.com
                </a>
              </li>
              <li>
                <a
                  href="https://wa.me/2349139072056"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#E99A45]"
                >
                  WhatsApp: +234 913 907 2056
                </a>
              </li>
              <li>LinkedIn: Benson</li>
              <li className="pt-2 flex items-center gap-4 text-xs">
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/privacy');
                  }}
                  className="underline hover:text-[#E99A45]"
                >
                  Privacy Policy
                </a>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/terms');
                  }}
                  className="underline hover:text-[#E99A45]"
                >
                  Terms of Service
                </a>
                <a
                  href="/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/admin');
                  }}
                  className="underline hover:text-[#E99A45]"
                >
                  Admin
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#DCE8DC]/75">
          <p>© {new Date().getFullYear()} ByteBowl. All rights reserved.</p>
          <p>Official product of Nexora Labs</p>
        </div>
      </footer>
    </>
  );
}
