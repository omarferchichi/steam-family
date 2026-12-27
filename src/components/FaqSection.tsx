import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { Lang } from '../types/steamdrop';

interface FaqItem {
  qAr: string;
  aAr: string;
  qEn: string;
  aEn: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    qAr: 'وش هو Steam Family؟',
    aAr: 'منصة لمحبي الألعاب، فيها حسابات ستيم مجانيه ، وعجلة حظ يومية، ومسابقات، ومتجر جوائز.',
    qEn: 'What is Steam Family?',
    aEn: 'A platform for gamers featuring free Steam accounts, a daily Lucky Wheel, giveaways, and a rewards store.',
  },
  {
    qAr: 'كيف أنضم؟',
    aAr: 'سجّل حساب جديد في الموقع، ثم ادخل وابدأ حصول حسابات ستيم مجانيه .',
    qEn: 'How do I join?',
    aEn: 'Register a new account on the site, sign in, and start getting free Steam accounts.',
  },
  {
    qAr: 'كيف أجمع النقاط؟',
    aAr: 'لف عجلة الحظ كل يوم واكسب نقاط.',
    qEn: 'How do I earn points?',
    aEn: 'Spin the Lucky Wheel every day and earn points.',
  },
  {
    qAr: 'وين أستخدم نقاطي؟',
    aAr: 'استبدلها بمكافآت حسابات مجانيه steam family .',
    qEn: 'Where do I use my points?',
    aEn: 'Redeem them for free Steam Family account rewards.',
  },
  {
    qAr: 'كيف أشارك في المسابقات؟',
    aAr: 'افتح قسم المسابقات، اختر المسابقة، واضغط مشاركة. تأكد من شروطها وموعد انتهائها.',
    qEn: 'How do I enter giveaways?',
    aEn: 'Open the Giveaways section, choose a giveaway, and tap Enter. Make sure to check its requirements and end date.',
  },
  {
    qAr: 'هل الموقع يشتغل على الجوال؟',
    aAr: 'إيه، يشتغل على الجوال والكمبيوتر.',
    qEn: 'Does the site work on mobile?',
    aEn: 'Yes, it works on both mobile and PC.',
  },
  {
    qAr: 'هل أعطيكم كلمة سر حسابي في ستيم؟',
    aAr: 'نعم.. لكن لا تقدر تغيرها.',
    qEn: 'Do you provide the Steam account password?',
    aEn: 'Yes.. however, you cannot change it.',
  },
  {
    qAr: 'هل الموقع تابع لستيم؟',
    aAr: 'لا، Steam Family موقع مستقل وغير تابع لشركة Valve أو Steam.',
    qEn: 'Is this site affiliated with Steam?',
    aEn: 'No, Steam Family is an independent platform and is not affiliated with Valve or Steam.',
  },
];

export function FaqSection({
  lang,
  onDarkBg = false,
}: {
  lang: Lang;
  onDarkBg?: boolean;
}) {
  const ar = lang === 'ar';
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggleItem = (idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section
      id="faq"
      dir={ar ? 'rtl' : 'ltr'}
      aria-labelledby="sd-faq-heading"
      className="mx-auto w-full max-w-4xl scroll-mt-20 px-3 pt-8 pb-2 sm:px-6 sm:pt-10"
    >
      <div className="mb-5 flex flex-col items-center text-center sm:mb-6">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border border-[#14C8A5]/35 bg-[#14C8A5]/15 px-3 py-1 text-[11px] font-bold tracking-wide ${
            onDarkBg ? 'text-[#5EEAD4]' : 'text-[#0D9488] dark:text-[#45E6C6]'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" strokeWidth={2} />
          <span>{ar ? 'مساعدة وإجابات سريعة' : 'Quick Answers'}</span>
        </span>
        <h2
          id="sd-faq-heading"
          className={`mt-2.5 font-display text-xl font-extrabold tracking-tight sm:text-2xl ${
            onDarkBg
              ? 'text-white [text-shadow:0_2px_8px_rgba(0,0,0,0.65)]'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          {ar ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}
        </h2>
        <p
          className={`mt-1 max-w-lg text-xs sm:text-sm ${
            onDarkBg
              ? 'text-slate-200 [text-shadow:0_1px_4px_rgba(0,0,0,0.65)]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {ar
            ? 'كل ما تحتاج معرفته حول Steam Family والنقاط والمسابقات.'
            : 'Everything you need to know about Steam Family, points, and giveaways.'}
        </p>
      </div>

      <div className="space-y-2.5">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndex === idx;
          const question = ar ? item.qAr : item.qEn;
          const answer = ar ? item.aAr : item.aEn;
          const panelId = `sd-faq-panel-${idx}`;
          const btnId = `sd-faq-btn-${idx}`;

          return (
            <div
              key={idx}
              className={`overflow-hidden rounded-2xl border transition-colors duration-200 ${
                onDarkBg
                  ? isOpen
                    ? 'border-[#14C8A5]/45 bg-[#0E1726]/90 shadow-[0_8px_24px_-14px_rgba(20,200,165,0.38)] backdrop-blur-md'
                    : 'border-white/10 bg-[#0B1220]/85 backdrop-blur-md hover:border-[#14C8A5]/30'
                  : isOpen
                  ? 'border-[#14C8A5]/40 bg-white shadow-[0_8px_24px_-14px_rgba(20,200,165,0.35)] dark:border-[#14C8A5]/35 dark:bg-[#0E1726]'
                  : 'border-slate-200/90 bg-white/90 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0B1220]/90 dark:hover:border-[#A78BFA]/25'
              }`}
            >
              <button
                id={btnId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleItem(idx)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors sm:px-5 sm:py-4"
              >
                <span
                  className={`font-display text-[14px] font-bold leading-snug sm:text-[15px] ${
                    onDarkBg ? 'text-slate-100' : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {question}
                </span>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-all duration-300 ${
                    isOpen
                      ? onDarkBg
                        ? 'rotate-180 bg-[#14C8A5]/20 text-[#5EEAD4]'
                        : 'rotate-180 bg-[#14C8A5]/15 text-[#0D9488] dark:text-[#45E6C6]'
                      : onDarkBg
                      ? 'bg-white/[0.07] text-slate-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-white/[0.05] dark:text-slate-400'
                  }`}
                >
                  <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
                </span>
              </button>

              <div
                id={panelId}
                role="region"
                aria-labelledby={btnId}
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p
                    className={`border-t px-4 pt-3 pb-4 text-[13px] leading-relaxed sm:px-5 sm:text-sm ${
                      onDarkBg
                        ? 'border-white/[0.08] text-slate-300'
                        : 'border-slate-100 text-slate-600 dark:border-white/[0.06] dark:text-slate-300'
                    }`}
                  >
                    {answer}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
