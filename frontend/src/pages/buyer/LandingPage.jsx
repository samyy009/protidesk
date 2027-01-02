import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  MapPin,
  Repeat,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import SupportContact from '../../components/SupportContact';
import { getItemImage, HERO_IMAGE } from '../../data/foodCatalog';
import { isProductionBuild, isSupabaseConfigured } from '../../services/supabaseClient';

const FALLBACK_PICKS = [
  {
    key: 'fb-1',
    id: 'stall-1',
    name: 'Protein Sprout Salad Tray',
    vendor: 'Raju Protein & Sprout Cart',
    price: 50,
    tag: '22g Protein',
    image: '/images/sprouts_chaat.jpg',
  },
  {
    key: 'fb-2',
    id: 'stall-2',
    name: 'Overnight Oats & Chia Fruit Bowl',
    vendor: 'FreshBowl Morning Pop-Up',
    price: 120,
    tag: '16g Protein',
    image: '/images/oats_smoothie.jpg',
  },
  {
    key: 'fb-3',
    id: 'stall-1',
    name: 'Boiled Eggs & Black Chana Box',
    vendor: 'Raju Protein & Sprout Cart',
    price: 60,
    tag: '24g Protein',
    image: '/images/food_egg_wrap.jpg',
  },
  {
    key: 'fb-4',
    id: 'stall-2',
    name: 'Banana & Honey Rice Cakes (2 pcs)',
    vendor: 'FreshBowl Morning Pop-Up',
    price: 80,
    tag: 'Fresh Bowl',
    image: '/images/fruit_bowl.jpg',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: MapPin,
    tone: 'fresh',
    title: 'Pick your neighbourhood',
    desc: 'Set your area, office gate, or gym spot to discover trusted local carts within walking distance.',
  },
  {
    step: '02',
    icon: BadgeCheck,
    tone: 'warm',
    title: 'Choose fresh, verified meals',
    desc: 'Browse hygiene-checked sprouts, paneer bowls, fruit cups, and breakfast with live stock counts.',
  },
  {
    step: '03',
    icon: Repeat,
    tone: 'fresh',
    title: 'Build your daily routine',
    desc: 'Save your usual order, reserve 15-min pickup slots, and pay directly via vendor UPI with ₹0 fee.',
  },
];

export default function LandingPage({ stalls = [], stallsLoading = false }) {
  const liveOnly = isSupabaseConfigured || isProductionBuild;
  const livePicks = stalls
    .filter((s) => s.approvalStatus !== 'SUSPENDED')
    .flatMap((stall) =>
      (stall.items || []).map((item) => ({
        key: `${stall.id}-${item.id}`,
        id: stall.id,
        name: item.name,
        vendor: stall.name,
        price: stall.clearOutActive ? Math.round(item.price * 0.75) : item.price,
        tag: item.proteinGrams ? `${item.proteinGrams}g Protein` : item.tag || 'Fresh Pick',
        image: getItemImage(item),
      }))
    );

  const popularPicks = liveOnly
    ? livePicks.slice(0, 4)
    : livePicks.length >= 4
    ? livePicks.slice(0, 4)
    : [...livePicks, ...FALLBACK_PICKS.slice(livePicks.length, 4)];
  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      {/* Sticky Landing Header */}
      <header className="sticky top-0 z-30 border-b border-light-outline-variant/60 bg-light-surface-container-lowest/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-page-margin py-gutter-md md:px-gutter-lg">
          <StitchBrandMark to="/" subtitle="Fresh local street food" />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <Link
              to="/login"
              className="btn-stitch-tertiary whitespace-nowrap px-3 py-1.5 text-label-sm sm:px-gutter-md sm:py-2 sm:text-label-lg"
            >
              Log In
            </Link>
            <Link
              to="/register"
              className="btn-stitch-primary whitespace-nowrap px-3.5 py-1.5 text-label-sm sm:px-gutter-lg sm:py-2.5 sm:text-label-lg"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-gutter-xl px-page-margin py-gutter-lg md:px-gutter-lg md:py-section lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <span className="badge-stitch-success">
              <BadgeCheck className="h-4 w-4" />
              Hyperlocal &amp; Hygiene-Checked Vendors
            </span>

            <h1 className="font-headline text-display-lg-mobile text-light-on-surface md:text-display-lg">
              Healthy food, just around your corner.
            </h1>

            <p className="max-w-xl font-body text-body-lg text-light-on-surface-variant">
              Discover fresh sprouts, grilled paneer bowls, seasonal fruit cups,
              and wholesome breakfast from trusted neighbourhood vendors —
              starting at ₹45.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/marketplace" className="btn-stitch-primary py-3.5">
                <span>Explore Nearby Food</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/register" className="btn-stitch-tertiary py-3">
                Create Free Account
              </Link>
            </div>

            {/* 3-Stat Strip */}
            <div className="grid grid-cols-3 gap-2 border-t border-light-outline-variant/60 pt-5 sm:gap-4">
              <div>
                <p className="font-headline text-title-md text-light-on-surface tabular-nums sm:text-title-lg md:text-headline-md">
                  ₹45–₹140
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Everyday pricing
                </p>
              </div>
              <div>
                <p className="font-headline text-title-md text-light-on-surface tabular-nums sm:text-title-lg md:text-headline-md">
                  8–12 mins
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Fresh prep time
                </p>
              </div>
              <div>
                <p className="font-headline text-title-md text-light-on-surface tabular-nums sm:text-title-lg md:text-headline-md">
                  350 m+
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Walkable stalls
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-64 overflow-hidden rounded-xl border border-light-outline-variant/60 bg-fresh-tint shadow-sm sm:h-80 lg:h-[420px]">
              <img
                src={HERO_IMAGE}
                alt="Fresh Indian sprouts chaat, grilled paneer bowl, seasonal fruit cup, and green smoothie"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Popular Picks Section */}
        <section
          id="popular-picks"
          className="mx-auto max-w-7xl space-y-gutter-lg px-page-margin py-gutter-xl md:px-gutter-lg"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
                Real food, made fresh nearby
              </h2>
              <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
                Pocket-friendly daily favourites prepared by local vendors.
              </p>
            </div>
            <Link
              to="/marketplace"
              className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline"
            >
              <span>View all stalls</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {stallsLoading && popularPicks.length === 0 ? (
            <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-72 animate-pulse rounded-lg border border-light-outline-variant/60 bg-light-surface-container-low"
                />
              ))}
            </div>
          ) : popularPicks.length === 0 ? (
            <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center">
              <p className="font-headline text-title-lg text-light-on-surface">
                No active stalls published yet
              </p>
              <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
                Real approved vendor menus will appear here automatically once live.
              </p>
              <Link to="/register" className="btn-stitch-tertiary mt-4">
                Apply as a Food Partner
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
              {popularPicks.map((pick) => (
                <Link
                  key={pick.key || pick.name}
                  to={`/stall/${pick.id}`}
                  className="group flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm transition-shadow duration-state-change hover:shadow-md"
                >
                  <div className="h-44 w-full overflow-hidden bg-light-surface-container-low">
                    <img
                      src={pick.image}
                      alt={pick.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-4 xl:p-gutter-md">
                    <span className="font-label text-label-sm text-light-primary">
                      {pick.tag}
                    </span>
                    <h3 className="font-headline text-title-lg text-light-on-surface">
                      {pick.name}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {pick.vendor}
                    </p>
                    <div className="mt-auto flex items-center justify-between border-t border-light-surface-container pt-3">
                      <span className="font-headline text-title-lg text-light-on-surface tabular-nums">
                        ₹{pick.price}
                      </span>
                      <span className="font-label text-label-md text-light-primary group-hover:underline">
                        Order →
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* How It Works Section */}
        <section
          id="how-it-works"
          className="border-y border-light-outline-variant/50 bg-fresh-tint/35"
        >
          <div className="mx-auto max-w-7xl space-y-gutter-xl px-page-margin py-section md:px-gutter-lg">
            <div className="text-center">
              <h2 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
                How ProtiDesk works
              </h2>
              <p className="mx-auto mt-1.5 max-w-xl font-body text-body-md text-light-on-surface-variant">
                Zero delivery delays and zero platform markups — just fresh local
                food ready on your walk.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-3">
              {HOW_IT_WORKS.map((item) => {
                const Icon = item.icon;
                return (
                  <article
                    key={item.step}
                    className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex h-12 w-12 items-center justify-center rounded-full ${
                          item.tone === 'fresh'
                            ? 'bg-fresh-tint text-light-primary'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="mt-4 font-headline text-title-lg text-light-on-surface">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 font-body text-body-md text-light-on-surface-variant">
                      {item.desc}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Multi-Column Landing Footer */}
      <footer className="bg-light-surface-container-lowest">
        <div className="mx-auto max-w-7xl px-page-margin py-gutter-xl md:px-gutter-lg">
          <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <StitchBrandMark to="/" subtitle="Fresh local street food" />
              <p className="max-w-xs font-body text-body-sm text-light-on-surface-variant">
                Connecting commuters and gym-goers with trusted, hygiene-checked
                neighbourhood street-food vendors.
              </p>
              <div>
                <SupportContact compact subject="ProtiDesk Support" />
              </div>
            </div>

            <div>
              <h3 className="font-label text-label-md uppercase tracking-wide text-light-on-surface">
                Explore
              </h3>
              <ul className="mt-3 space-y-2 font-body text-body-sm text-light-on-surface-variant">
                <li>
                  <Link to="/marketplace" className="hover:text-light-primary">
                    Nearby Stalls
                  </Link>
                </li>
                <li>
                  <a href="#popular-picks" className="hover:text-light-primary">
                    Popular Picks
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-light-primary">
                    How It Works
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-label text-label-md uppercase tracking-wide text-light-on-surface">
                Account
              </h3>
              <ul className="mt-3 space-y-2 font-body text-body-sm text-light-on-surface-variant">
                <li>
                  <Link to="/register" className="hover:text-light-primary">
                    Register as Buyer
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-light-primary">
                    Log In
                  </Link>
                </li>
                <li>
                  <Link to="/partner" className="hover:text-light-primary">
                    Food Partner Hub
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-label text-label-md uppercase tracking-wide text-light-on-surface">
                Trust &amp; Legal
              </h3>
              <ul className="mt-3 space-y-2 font-body text-body-sm text-light-on-surface-variant">
                <li>
                  <Link to="/terms" className="hover:text-light-primary">
                    Terms &amp; Refund Rules (Draft)
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-light-primary">
                    Privacy Policy (Draft)
                  </Link>
                </li>
                <li>
                  <Link to="/terms#refunds" className="hover:text-light-primary">
                    Direct UPI &amp; Cancellations
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-gutter-xl flex flex-wrap items-center justify-between gap-3 border-t border-light-surface-container pt-gutter-md font-body text-body-sm text-light-on-surface-variant">
            <p>
              © {new Date().getFullYear()} ProtiDesk. Fresh, affordable street food around your corner.
            </p>
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-primary">
              <BadgeCheck className="h-4 w-4" />
              Verified Local Vendors
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
