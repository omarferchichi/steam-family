import { ArrowUpRight } from 'lucide-react';
import { AppPage } from '../types/steamdrop';
import { TELEGRAM_URL, TELEGRAM_HANDLE } from '../lib/api';

export function Footer({ onNavigate }: { onNavigate: (page: AppPage) => void }) {
  return (
    <footer className="mt-6 border-t border-slate-200 bg-white pb-[calc(76px+env(safe-area-inset-bottom))] dark:border-[#A78BFA]/[0.12] dark:bg-[#060A11] lg:mt-8 lg:pb-0">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4 md:gap-8">
          <div className="col-span-2 space-y-2.5 md:col-span-1">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt="Steam Family"
                className="h-7 w-7 rounded-lg bg-black object-cover ring-1 ring-[#14C8A5]/40"
              />
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Steam{' '}
                <span className="bg-gradient-to-r from-[#14C8A5] to-[#A78BFA] bg-clip-text text-transparent">
                  Family
                </span>
              </span>
            </div>
            <p className="max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Verified gaming accounts, daily rewards, and community giveaways for PC and mobile.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-200">Platform</p>
            <div className="flex flex-col items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="transition-colors hover:text-[#14C8A5]"
              >
                Explore Accounts
              </button>
              <button
                type="button"
                onClick={() => onNavigate('submit')}
                className="transition-colors hover:text-[#14C8A5]"
              >
                Submit Account
              </button>
              <button
                type="button"
                onClick={() => onNavigate('store')}
                className="transition-colors hover:text-[#14C8A5]"
              >
                Digital Store
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-200">Community</p>
            <div className="flex flex-col items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onNavigate('wheel')}
                className="transition-colors hover:text-[#A78BFA]"
              >
                Lucky Wheel
              </button>
              <button
                type="button"
                onClick={() => onNavigate('giveaways')}
                className="transition-colors hover:text-[#A78BFA]"
              >
                Giveaways
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="transition-colors hover:text-[#A78BFA]"
              >
                Leaderboard
              </button>
              <button
                type="button"
                onClick={() => onNavigate('invite')}
                className="transition-colors hover:text-[#F5B731]"
              >
                Invite &amp; Earn ($5)
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-200">Support</p>
            <div className="flex flex-col items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onNavigate('premium')}
                className="transition-colors hover:text-[#F5B731]"
              >
                VIP &amp; Pro Plans
              </button>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('faq');
                  if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    onNavigate('home');
                    window.setTimeout(() => {
                      document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 160);
                  }
                }}
                className="transition-colors hover:text-[#14C8A5]"
              >
                FAQ
              </button>
              <a
                href={TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 transition-colors hover:text-[#14C8A5]"
              >
                <span>Telegram {TELEGRAM_HANDLE}</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-white/[0.07]">
          <span>Steam Family · steamfamily.store</span>
          <span>Official support via {TELEGRAM_HANDLE}</span>
        </div>
      </div>
    </footer>
  );
}
