import { Link } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
      <p className="caption-3 text-[#0D9488]">404</p>
      <h1 className="heading-3 text-slate-900 mt-2">Page not found</h1>
      <p className="body-6 text-slate-600 max-w-md mt-2">
        The requested EcoRoute view does not exist or has moved. Return to the main dashboard or landing page.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-100 button-sm"
        >
          <ArrowLeft size={16} />
          <span>Home</span>
        </Link>
        <Link
          to="/dashboard"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm"
        >
          Open dashboard
        </Link>
      </div>
    </div>
  );
}
