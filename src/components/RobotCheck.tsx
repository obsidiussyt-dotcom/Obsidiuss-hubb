import React, { useState, useCallback } from 'react';
import { Check, RotateCcw, ShieldCheck } from 'lucide-react';

interface RobotCheckProps {
  verified: boolean;
  onVerifiedChange: (verified: boolean) => void;
  highlighted?: boolean;
}

function generateChallenge(): { a: number; b: number; answer: number } {
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 8) + 1;
  return { a, b, answer: a + b };
}

export const RobotCheck: React.FC<RobotCheckProps> = ({
  verified,
  onVerifiedChange,
  highlighted = false,
}) => {
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challenge, setChallenge] = useState(() => generateChallenge());
  const [inputValue, setInputValue] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);

  const resetChallenge = useCallback(() => {
    setChallenge(generateChallenge());
    setInputValue('');
    setError(null);
    onVerifiedChange(false);
  }, [onVerifiedChange]);

  const handleToggle = () => {
    if (verified) {
      resetChallenge();
      setChallengeOpen(false);
      return;
    }
    setError(null);
    setChallengeOpen(true);
  };

  const handleVerifyAnswer = () => {
    if (honeypot.trim().length > 0) {
      setError('Verification failed.');
      onVerifiedChange(false);
      return;
    }
    const parsed = Number.parseInt(inputValue.trim(), 10);
    if (Number.isNaN(parsed) || parsed !== challenge.answer) {
      setError('Incorrect answer. Try again.');
      setChallenge(generateChallenge());
      setInputValue('');
      onVerifiedChange(false);
      return;
    }
    setError(null);
    setChallengeOpen(false);
    onVerifiedChange(true);
  };

  return (
    <div
      className={`rounded-md border p-3 transition-colors ${
        verified
          ? 'bg-blue-50/60 border-blue-300'
          : highlighted
          ? 'bg-rose-50/40 border-rose-400'
          : 'bg-slate-50 border-slate-200'
      }`}
    >
      {/* Hidden anti-bot honeypot field */}
      <input
        type="text"
        name="company_website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => {
          setHoneypot(e.target.value);
          if (e.target.value) onVerifiedChange(false);
        }}
        className="sr-only"
      />

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleToggle}
          className="flex items-center gap-3 text-left focus:outline-none group"
          aria-pressed={verified}
        >
          <span
            className={`w-5 h-5 rounded border flex items-center justify-center transition-colors shrink-0 ${
              verified
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-white border-slate-300 group-hover:border-blue-700'
            }`}
          >
            {verified && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
          </span>
          <span className="text-xs font-semibold text-zinc-950 select-none">
            I am not a robot
          </span>
        </button>

        <div className="flex items-center gap-1.5 text-slate-500 shrink-0">
          <ShieldCheck
            className={`w-4 h-4 ${verified ? 'text-blue-700' : 'text-slate-400'}`}
          />
          <span className="text-xs font-medium text-slate-500">
            {verified ? 'Verified' : 'Security'}
          </span>
        </div>
      </div>

      {challengeOpen && !verified && (
        <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1.5 rounded bg-white border border-slate-200 font-mono text-xs font-bold text-zinc-950 tabular-nums shrink-0">
              {challenge.a} + {challenge.b} =
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleVerifyAnswer();
                }
              }}
              placeholder="Answer"
              aria-label="Security math answer"
              className="w-20 min-h-[34px] px-2.5 py-1 rounded bg-white border border-slate-300 text-xs font-mono text-zinc-950 focus:outline-none focus:border-blue-700"
            />
            <button
              type="button"
              onClick={handleVerifyAnswer}
              className="min-h-[34px] px-3 py-1 rounded bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Verify
            </button>
            <button
              type="button"
              onClick={resetChallenge}
              className="min-h-[34px] p-1.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-zinc-950 transition-colors"
              title="New challenge"
              aria-label="New challenge"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
        </div>
      )}
    </div>
  );
};
