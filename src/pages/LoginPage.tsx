import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShieldCheck, Storefront, Truck, UserGear } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/ecoroute';

const DEMO_ROLES: Array<{
  role: UserRole;
  email: string;
  title: string;
  persona: string;
  summary: string;
  targetPath: string;
  icon: typeof Storefront;
}> = [
  {
    role: 'delivery_manager',
    email: 'manager@demo.ecoroute.in',
    title: 'Trip Manager',
    persona: 'Siddharth Nair',
    summary: 'Combine orders across shops, find the best route, watch live GPS, and assign drivers.',
    targetPath: '/dashboard',
    icon: UserGear,
  },
  {
    role: 'business_owner',
    email: 'greenbasket@demo.ecoroute.in',
    title: 'Shop Owner (Green Basket)',
    persona: 'Ananya Deshmukh · Naupada',
    summary: 'Add shop orders, approve shared trips, and see how much money your shop saved.',
    targetPath: '/dashboard',
    icon: Storefront,
  },
  {
    role: 'business_owner',
    email: 'dailyneeds@demo.ecoroute.in',
    title: 'Shop Owner (DailyNeeds)',
    persona: 'Meera Sawant · Teen Hath Naka',
    summary: 'Review waiting approval for POOL-THN-101 and compare shared vs alone delivery price.',
    targetPath: '/approvals',
    icon: Storefront,
  },
  {
    role: 'delivery_rider',
    email: 'rohan.rider@demo.ecoroute.in',
    title: 'Driver',
    persona: 'Rohan Kulkarni',
    summary: 'Check your stop list, mark parcels picked up, and mark deliveries done.',
    targetPath: '/riders',
    icon: Truck,
  },
  {
    role: 'admin',
    email: 'admin@demo.ecoroute.in',
    title: 'Admin',
    persona: 'Arjun Deshpande',
    summary: 'Approve local shops and drivers, manage logins, and check activity history.',
    targetPath: '/admin',
    icon: ShieldCheck,
  },
];

export function LoginPage() {
  const { switchDemoRole } = useAuth();
  const navigate = useNavigate();
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLaunch = async (role: UserRole, email: string, targetPath: string) => {
    setError(null);
    setLoadingEmail(email);
    try {
      await switchDemoRole(role, email);
      navigate(targetPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch demo role.');
    } finally {
      setLoadingEmail(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full mx-auto">
        <div className="mb-6">
          <Link to="/" className="inline-flex items-center gap-2 body-5 text-slate-600 hover:text-slate-900">
            <ArrowLeft size={16} />
            <span>Back to EcoRoute Mumbai</span>
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <p className="caption-1 text-[#0D9488]">Live presentation demo</p>
          <h1 className="heading-4 text-slate-900 mt-1">Choose who you want to view as</h1>
          <p className="body-6 text-slate-600 mt-1">
            No password needed. Click any role below to open the app right away.
          </p>

          {error && (
            <div role="alert" className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 body-6 text-red-700">
              {error}
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {DEMO_ROLES.map((item) => {
              const Icon = item.icon;
              const isBusy = loadingEmail === item.email;
              return (
                <button
                  key={item.email}
                  type="button"
                  disabled={Boolean(loadingEmail)}
                  onClick={() => handleLaunch(item.role, item.email, item.targetPath)}
                  className="text-left p-5 rounded-2xl border border-slate-200 hover:border-[#14532D] hover:bg-slate-50 transition-colors cursor-pointer flex flex-col justify-between gap-4 disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-[#14532D]">
                        <Icon size={18} weight="bold" />
                      </span>
                      <ArrowRight size={16} className="text-slate-400" />
                    </div>
                    <h2 className="title-2 text-slate-900 mt-3">{item.title}</h2>
                    <p className="caption-3 text-[#0D9488] mt-0.5">{item.persona}</p>
                    <p className="body-6 text-slate-600 mt-2">{item.summary}</p>
                  </div>
                  <span className="caption-4 text-[#14532D]">
                    {isBusy ? 'Opening workspace...' : 'Enter as this role'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
