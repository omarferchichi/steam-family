import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Flag, X } from 'lucide-react';

interface ReportModalProps {
  dropTitle: string;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

const QUICK_REASONS = [
  'Password not working',
  'Account locked or Steam Guard issue',
  'Game missing from library',
  'Wrong instructions',
];

export function ReportModal({ dropTitle, onClose, onSubmit }: ReportModalProps) {
  const [reason, setReason] = useState(QUICK_REASONS[0]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[22px] border border-red-500/30 bg-[#1E293B] p-4 text-slate-100 shadow-2xl sm:p-6"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-red-400">
            <Flag className="h-4 w-4 shrink-0" />
            <h3 className="font-display text-lg font-bold">Report Drop</h3>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-4 text-xs text-slate-400">
          Flagging <strong className="text-slate-200">{dropTitle}</strong>. In production, drops auto-disable after the owner&apos;s configured report threshold.
        </p>

        <div className="space-y-2">
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`w-full rounded-xl border px-3 py-2 text-start text-xs font-semibold ${
                reason === r
                  ? 'border-red-500/60 bg-red-500/15 text-red-300'
                  : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onSubmit(reason);
            onClose();
          }}
          className="sd-press mt-5 w-full rounded-xl bg-red-500 py-2.5 text-sm font-bold text-white hover:bg-red-600"
        >
          Submit Report
        </button>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
