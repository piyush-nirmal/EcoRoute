import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CaretDown, List, Truck, X } from '@phosphor-icons/react';
import { apiRequest } from '../lib/api';

interface PublicSummary {
  verifiedBusinesses: number;
  sampleOrders: number;
  completedSharedRoutes: number;
  actualImpact: {
    distance_saved_km: number;
    fuel_saved_litres: number;
    co2_avoided_kg: number;
  };
}

const FAQS = [
  {
    q: 'How does EcoRoute keep each shop’s customer list private?',
    a: 'Shop owners only see customer names, phone numbers, and order prices for their own shop. Partner shops sharing a trip only see neighbourhood names, package weights, and delivery times.',
  },
  {
    q: 'How is the delivery bill split fairly between shops?',
    a: 'Each shop pays a ₹45 base fee plus a fair share of the extra distance added by its stops. Every shop always pays less than sending a vehicle alone.',
  },
  {
    q: 'Does EcoRoute need paid map or route tools?',
    a: 'No. Maps use free OpenStreetMap data, and the route planner runs directly inside the app.',
  },
  {
    q: 'Can a shop say no before a shared trip starts?',
    a: 'Yes. Every shop sees its discounted shared price next to its normal solo price and must click Approve before a driver is sent.',
  },
];

export function LandingPage() {
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  useEffect(() => {
    apiRequest<PublicSummary>('/api/public/summary')
      .then(setSummary)
      .catch(() => setSummary(null));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#14532D] focus:text-white focus:rounded-lg"
      >
        Skip to content
      </a>

      {/* Clean Three-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-8">
          <Link to="/" className="title-3 font-semibold text-slate-900 whitespace-nowrap shrink-0">
            EcoRoute Mumbai
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            <a href="#workflow" className="body-5 text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#impact" className="body-5 text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Savings & green impact
            </a>
            <a href="#faq" className="body-5 text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm transition-colors"
            >
              Open Demo
            </Link>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center h-9 w-9 rounded-lg border border-slate-200 text-slate-800 bg-white"
            >
              {mobileMenuOpen ? <X size={18} /> : <List size={18} />}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-30 md:hidden bg-white pt-20 px-6 pb-8 flex flex-col justify-between">
          <nav className="space-y-4">
            <a href="#workflow" onClick={() => setMobileMenuOpen(false)} className="block heading-5 text-slate-900 py-2">
              How it works
            </a>
            <a href="#impact" onClick={() => setMobileMenuOpen(false)} className="block heading-5 text-slate-900 py-2">
              Savings & green impact
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="block heading-5 text-slate-900 py-2">
              FAQ
            </a>
          </nav>
          <Link
            to="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="w-full text-center px-4 py-3 rounded-xl bg-[#14532D] text-white button-md"
          >
            Open Demo
          </Link>
        </div>
      )}

      <main id="main-content">
        {/* Hero Section */}
        <section className="pt-12 pb-14 sm:pt-16 sm:pb-18 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto">
            <p className="caption-1 text-[#0D9488] mb-3">Thane West shared delivery demo</p>
            <h1 className="heading-1 hero-heading-gradient max-w-[680px]">
              Shared neighbourhood delivery for local shops
            </h1>
            <p className="body-3 text-slate-600 max-w-[620px] mt-4">
              Combine nearby deliveries from local bakeries, grocery stores, and pharmacies onto one electric vehicle—cutting delivery costs and pollution while keeping customer lists private.
            </p>

            <div className="mt-7 flex items-center gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-md transition-colors"
              >
                <span>Open live demo</span>
                <ArrowRight size={17} />
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-6 border-t border-slate-200 pt-6">
              <div>
                <p className="caption-4 text-slate-500">Local shops</p>
                <p className="heading-5 text-slate-900 tabular-nums mt-1">
                  {summary ? summary.verifiedBusinesses : '3'}
                </p>
              </div>
              <div>
                <p className="caption-4 text-slate-500">Sample orders</p>
                <p className="heading-5 text-slate-900 tabular-nums mt-1">
                  {summary ? summary.sampleOrders : '12'}
                </p>
              </div>
              <div>
                <p className="caption-4 text-slate-500">Distance saved</p>
                <p className="heading-5 text-[#14532D] tabular-nums mt-1">
                  {summary ? `${summary.actualImpact.distance_saved_km.toFixed(2)} km` : '2.49 km'}
                </p>
              </div>
              <div>
                <p className="caption-4 text-slate-500">CO2 saved</p>
                <p className="heading-5 text-[#0D9488] tabular-nums mt-1">
                  {summary ? `${summary.actualImpact.co2_avoided_kg.toFixed(3)} kg` : '0.242 kg'}
                </p>
              </div>
            </div>

            <div className="mt-8 rounded-2xl overflow-hidden border border-slate-200 bg-white">
              {!imgError ? (
                <img
                  src="/src/assets/images/hero_ecoroute_thane_1796657707925.jpg"
                  alt="Electric cargo three wheeler outside neighbourhood shops in Thane West"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full aspect-video object-cover"
                />
              ) : (
                <div className="w-full aspect-video bg-slate-100 flex flex-col items-center justify-center p-8 text-center">
                  <Truck size={36} className="text-[#14532D] mb-2" />
                  <p className="title-2 text-slate-900">Thane West Shared Delivery Demo</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="py-14 px-4 sm:px-6 lg:px-8 bg-white border-y border-slate-200">
          <div className="max-w-5xl mx-auto">
            <h2 className="heading-3 text-slate-900">How shared delivery works</h2>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div>
                <p className="caption-3 text-[#14532D]">01. Add orders</p>
                <h3 className="title-2 text-slate-900 mt-1.5">Shops enter deliveries</h3>
                <p className="body-6 text-slate-600 mt-2">
                  Each shop adds drop areas, weights, and delivery times. Customer names and phone numbers stay hidden from other shops.
                </p>
              </div>
              <div>
                <p className="caption-3 text-[#14532D]">02. Group & approve</p>
                <h3 className="title-2 text-slate-900 mt-1.5">Combine nearby drops</h3>
                <p className="body-6 text-slate-600 mt-2">
                  Nearby orders are matched onto one route, stops are sorted in order, and each shop approves its lower shared fee.
                </p>
              </div>
              <div>
                <p className="caption-3 text-[#14532D]">03. Deliver & track</p>
                <h3 className="title-2 text-slate-900 mt-1.5">See live map & savings</h3>
                <p className="body-6 text-slate-600 mt-2">
                  Drivers follow the route checklist, live GPS & battery show up on the map, and real fuel & CO2 savings are logged.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Transparent Impact */}
        <section id="impact" className="py-14 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div>
              <p className="caption-1 text-[#0D9488] mb-2">Honest numbers</p>
              <h2 className="heading-3 text-slate-900">
                Clear bill splits and real carbon savings
              </h2>
              <p className="body-6 text-slate-600 mt-3">
                EcoRoute compares separate petrol scooter trips against one shared electric or CNG trip using standard Indian emission numbers, keeping real finished trips separate from estimates.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
              <div className="p-5 flex items-center justify-between gap-4">
                <span className="body-5 text-slate-700">Normal solo trip cost</span>
                <span className="font-mono body-4 text-slate-900 tabular-nums">₹88 to ₹105 / shop</span>
              </div>
              <div className="p-5 flex items-center justify-between gap-4">
                <span className="body-5 text-slate-700">Shared trip cost per shop</span>
                <span className="font-mono body-4 text-[#14532D] tabular-nums">₹62 to ₹72 / shop</span>
              </div>
              <div className="p-5 flex items-center justify-between gap-4">
                <span className="body-5 text-slate-700">Local street turn allowance</span>
                <span className="font-mono body-4 text-slate-900 tabular-nums">1.28x Thane West</span>
              </div>
            </div>
          </div>
        </section>

        {/* Collapsible FAQ */}
        <section id="faq" className="py-14 px-4 sm:px-6 lg:px-8 bg-white border-t border-slate-200">
          <div className="max-w-3xl mx-auto">
            <h2 className="heading-4 text-slate-900 mb-6">Common questions</h2>
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-200">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="body-4 text-slate-900">{item.q}</span>
                      <CaretDown
                        size={16}
                        className={`text-slate-500 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {isOpen && (
                      <p className="px-5 pb-4 body-6 text-slate-600">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-50 border-t border-slate-200 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="caption-2 text-slate-600">
            EcoRoute Mumbai · Thane West shared logistics prototype
          </p>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setLegalModal('privacy')} className="caption-2 text-slate-600 hover:text-slate-900 cursor-pointer">
              Privacy
            </button>
            <button type="button" onClick={() => setLegalModal('terms')} className="caption-2 text-slate-600 hover:text-slate-900 cursor-pointer">
              Terms
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="title-1 text-slate-900">
                {legalModal === 'privacy' ? 'Privacy policy' : 'Terms of pilot use'}
              </h3>
              <button type="button" onClick={() => setLegalModal(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600">
                <X size={18} />
              </button>
            </div>
            <p className="body-6 text-slate-600">
              {legalModal === 'privacy'
                ? 'EcoRoute Mumbai isolates customer names, phone numbers, and order values per participating business. Only locality zones, package weights, and delivery time windows are shared with pooled partners for route coordination.'
                : 'This application is an MCA prototype configured with fictional demonstration businesses and sample orders in Thane West.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
