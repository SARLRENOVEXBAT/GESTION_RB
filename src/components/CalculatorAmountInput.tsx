import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Delete, X } from 'lucide-react';
import { formatNumberWithThousands } from '../constants/categories';
import { SCHEMA_LIMITS } from '../types/finance';

type Op = '+' | '-' | '*' | '/';

interface Token {
  kind: 'num' | 'op' | 'lparen' | 'rparen';
  num?: number;
  isPercent?: boolean;
  op?: Op;
}

function tokenizeExpression(raw: string): Token[] | null {
  const s = raw
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');

  if (!s) return [];

  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) {
        if (s[i] === '.') dotCount += 1;
        if (dotCount > 1) return null;
        numStr += s[i];
        i += 1;
      }
      if (numStr === '.') return null;
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      let isPercent = false;
      if (i < s.length && s[i] === '%') {
        isPercent = true;
        i += 1;
      }
      tokens.push({ kind: 'num', num: parsed, isPercent });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ kind: 'op', op: ch });
      i += 1;
      continue;
    }

    return null;
  }

  return tokens;
}

/**
 * Évalue de façon sécurisée une formule arithmétique (+, -, ×, ÷, %, parenthèses)
 * sans eval() ni Function().
 */
export function evaluateCalculatorExpression(raw: string): number | null {
  const trimmed = raw
    .trim()
    .replace(/[+\-*/×÷−]+$/, ''); // tolère un opérateur final pendant la saisie en direct

  if (!trimmed) return null;

  const tokens = tokenizeExpression(trimmed);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  function peek(): Token | undefined {
    return tokens![pos];
  }

  function consume(): Token | undefined {
    const t = tokens![pos];
    pos += 1;
    return t;
  }

  function parseExpression(): number | null {
    const first = parseTerm();
    if (first === null) return null;
    let left: number = first;

    while (peek()?.kind === 'op' && (peek()?.op === '+' || peek()?.op === '-')) {
      const op = consume()!.op!;
      const nextTok = peek();

      // Gestion calculatrice classique : A + B% => A + (A * B / 100)
      if (
        nextTok?.kind === 'num' &&
        nextTok.isPercent &&
        (tokens![pos + 1]?.kind !== 'op' ||
          (tokens![pos + 1]?.op !== '*' && tokens![pos + 1]?.op !== '/'))
      ) {
        consume();
        const delta: number = (left * (nextTok.num ?? 0)) / 100;
        left = op === '+' ? left + delta : left - delta;
        continue;
      }

      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }

    return left;
  }

  function parseTerm(): number | null {
    const first = parseFactor();
    if (first === null) return null;
    let left: number = first;

    while (peek()?.kind === 'op' && (peek()?.op === '*' || peek()?.op === '/')) {
      const op = consume()!.op!;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '*') {
        left = left * right;
      } else {
        if (right === 0) return null;
        left = left / right;
      }
    }

    return left;
  }

  function parseFactor(): number | null {
    const tok = peek();
    if (!tok) return null;

    if (tok.kind === 'op' && (tok.op === '+' || tok.op === '-')) {
      consume();
      const val = parseFactor();
      if (val === null) return null;
      return tok.op === '-' ? -val : val;
    }

    if (tok.kind === 'lparen') {
      consume();
      const val = parseExpression();
      if (val === null) return null;
      if (peek()?.kind === 'rparen') consume();
      return val;
    }

    if (tok.kind === 'num') {
      consume();
      const base = tok.num ?? 0;
      return tok.isPercent ? base / 100 : base;
    }

    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }

  return Math.round(result * 100) / 100;
}

function formatDisplayNumber(val: number): string {
  return formatNumberWithThousands(val, {
    minDecimals: Math.abs(val) % 1 === 0 ? 0 : 2,
    maxDecimals: 2,
  });
}

function formatExpressionDisplay(expr: string): string {
  const withGroupedNumbers = expr.replace(/\d+(?:\.\d*)?/g, (token) => {
    const [intPart, decPart] = token.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
    return decPart !== undefined ? `${grouped},${decPart}` : grouped;
  });

  return withGroupedNumbers
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/(?<=[\d%)])-/g, ' − ');
}

interface CalculatorAmountInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  suffix?: string;
  allowNegative?: boolean;
  maxValue?: number;
  inputClassName?: string;
  autoOpen?: boolean;
}

export function CalculatorAmountInput({
  id,
  label = 'Montant',
  value,
  onChange,
  placeholder = '0,00',
  suffix,
  allowNegative = false,
  maxValue = SCHEMA_LIMITS.maxAmount,
  inputClassName = '',
  autoOpen = false,
}: CalculatorAmountInputProps) {
  const [open, setOpen] = useState(autoOpen);
  const [expr, setExpr] = useState(value);
  const [calcError, setCalcError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setExpr(value);
      setCalcError(null);
    }
  }, [value, open]);

  const liveResult = useMemo(() => evaluateCalculatorExpression(expr), [expr]);

  const hasOperator = useMemo(
    () => /[+\-*/%]/.test(expr.replace(/^-/, '')),
    [expr]
  );

  const openKeypad = () => {
    setExpr(value === '0' ? '' : value);
    setCalcError(null);
    setOpen(true);
  };

  const appendDigit = useCallback((digit: string) => {
    setCalcError(null);
    setExpr((prev) => {
      if (prev.length >= 40) return prev;
      if (prev === '0' && digit !== '.') return digit === '00' ? '0' : digit;
      if (prev.endsWith('%')) return `${prev}*${digit}`;
      return prev + digit;
    });
  }, []);

  const appendDecimal = useCallback(() => {
    setCalcError(null);
    setExpr((prev) => {
      if (prev.length >= 40) return prev;
      // Vérifie le dernier segment numérique
      const lastSegment = prev.split(/[+\-*/]/).pop() ?? '';
      if (lastSegment.includes('.') || lastSegment.includes('%')) return prev;
      if (lastSegment === '' || prev.endsWith('(')) return `${prev}0.`;
      return `${prev}.`;
    });
  }, []);

  const appendOperator = useCallback(
    (op: Op) => {
      setCalcError(null);
      setExpr((prev) => {
        if (prev.length >= 40) return prev;
        if (!prev) {
          return op === '-' && allowNegative ? '-' : '';
        }
        if (prev === '-') return prev;
        if (/[+\-*/]$/.test(prev)) {
          return prev.slice(0, -1) + op;
        }
        return prev + op;
      });
    },
    [allowNegative]
  );

  const appendPercent = useCallback(() => {
    setCalcError(null);
    setExpr((prev) => {
      if (!prev || /[+\-*/.%]$/.test(prev)) return prev;
      return `${prev}%`;
    });
  }, []);

  const toggleSign = useCallback(() => {
    setCalcError(null);
    setExpr((prev) => {
      if (!prev) return '-';
      if (prev.startsWith('-')) return prev.slice(1);
      return `-${prev}`;
    });
  }, []);

  const handleBackspace = useCallback(() => {
    setCalcError(null);
    setExpr((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setCalcError(null);
    setExpr('');
  }, []);

  const handleEvaluateInPlace = useCallback(() => {
    if (!expr.trim()) return;
    const res = evaluateCalculatorExpression(expr);
    if (res === null) {
      setCalcError('Formule invalide ou division par zéro');
      return;
    }
    const clamped = Math.min(Math.max(res, allowNegative ? -maxValue : 0), maxValue);
    setCalcError(null);
    setExpr(String(clamped));
  }, [expr, allowNegative, maxValue]);

  const handleConfirm = useCallback(() => {
    if (!expr.trim()) {
      onChange('');
      setOpen(false);
      return;
    }
    const res = evaluateCalculatorExpression(expr);
    if (res === null) {
      setCalcError('Formule invalide ou division par zéro');
      return;
    }
    if (!allowNegative && res < 0) {
      setCalcError('Le montant ne peut pas être négatif');
      return;
    }
    const clamped = Math.min(Math.max(res, allowNegative ? -maxValue : 0), maxValue);
    onChange(String(clamped));
    setOpen(false);
  }, [expr, allowNegative, maxValue, onChange]);

  // Support clavier physique lorsque la calculatrice est ouverte
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        appendDecimal();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        appendOperator(e.key as Op);
      } else if (e.key === '%') {
        e.preventDefault();
        appendPercent();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        handleClear();
      } else if (e.key === '=') {
        e.preventDefault();
        handleEvaluateInPlace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleConfirm();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    appendDigit,
    appendDecimal,
    appendOperator,
    appendPercent,
    handleBackspace,
    handleClear,
    handleEvaluateInPlace,
    handleConfirm,
  ]);

  const parsedCurrent = value ? Number(value.replace(',', '.')) : NaN;
  const formattedTriggerValue = Number.isFinite(parsedCurrent)
    ? formatDisplayNumber(parsedCurrent)
    : '';

  return (
    <>
      <button
        id={id}
        type="button"
        onClick={openKeypad}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 text-left rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 hover:border-brand-400 dark:hover:border-gold-500 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-colors cursor-pointer ${inputClassName}`}
      >
        <span className="truncate tabular-nums flex-1">
          {formattedTriggerValue ? (
            <>
              {formattedTriggerValue}
              {suffix ? (
                <span className="ml-1.5 text-sm font-semibold opacity-70">{suffix}</span>
              ) : null}
            </>
          ) : (
            <span className="opacity-45">{placeholder}</span>
          )}
        </span>
        <span
          className="shrink-0 w-9 h-9 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-brand-600 dark:text-gold-400 flex items-center justify-center"
          aria-hidden="true"
        >
          <Calculator size={17} />
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Calculatrice — ${label}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full sm:max-w-sm bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator size={16} className="text-brand-600 dark:text-gold-400" />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer la calculatrice"
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Display Screen */}
            <div className="px-5 py-4 bg-[#F4F6FA] dark:bg-[#091322] border-b border-slate-200/70 dark:border-slate-800 text-right space-y-1">
              <div className="min-h-[24px] text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums overflow-x-auto no-scrollbar whitespace-nowrap">
                {expr ? formatExpressionDisplay(expr) : 'Saisissez un montant ou une formule'}
              </div>
              <div className="min-h-[40px] flex items-baseline justify-end gap-1.5">
                {hasOperator && liveResult !== null && (
                  <span className="text-lg font-semibold text-gold-600 dark:text-gold-400">
                    =
                  </span>
                )}
                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                  {liveResult !== null ? formatDisplayNumber(liveResult) : expr ? '…' : '0'}
                </span>
                {suffix && (
                  <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                    {suffix}
                  </span>
                )}
              </div>
              {calcError && (
                <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                  {calcError}
                </p>
              )}
            </div>

            {/* 4x5 Calculator Keypad */}
            <div className="p-3.5 space-y-2.5">
              <div className="grid grid-cols-4 gap-2">
                {/* Row 1 */}
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-[52px] rounded-2xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 text-base font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  C
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Effacer"
                  className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
                >
                  <Delete size={19} />
                </button>
                <button
                  type="button"
                  onClick={appendPercent}
                  className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-base font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => appendOperator('/')}
                  className="min-h-[52px] rounded-2xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 text-brand-700 dark:text-gold-300 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  ÷
                </button>

                {/* Row 2 */}
                {['7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xl font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => appendOperator('*')}
                  className="min-h-[52px] rounded-2xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 text-brand-700 dark:text-gold-300 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  ×
                </button>

                {/* Row 3 */}
                {['4', '5', '6'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xl font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => appendOperator('-')}
                  className="min-h-[52px] rounded-2xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 text-brand-700 dark:text-gold-300 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  −
                </button>

                {/* Row 4 */}
                {['1', '2', '3'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xl font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => appendOperator('+')}
                  className="min-h-[52px] rounded-2xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 text-brand-700 dark:text-gold-300 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  +
                </button>

                {/* Row 5 */}
                {allowNegative ? (
                  <button
                    type="button"
                    onClick={toggleSign}
                    className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-lg font-bold transition-colors active:scale-95 cursor-pointer"
                  >
                    ±
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => appendDigit('00')}
                    className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-lg font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer"
                  >
                    00
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => appendDigit('0')}
                  className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xl font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={appendDecimal}
                  className="min-h-[52px] rounded-2xl bg-[#F4F6FA] hover:bg-slate-200/80 dark:bg-[#091322] dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  ,
                </button>
                <button
                  type="button"
                  onClick={handleEvaluateInPlace}
                  className="min-h-[52px] rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xl font-bold transition-colors active:scale-95 cursor-pointer"
                >
                  =
                </button>
              </div>

              {/* Confirm Button */}
              <button
                type="button"
                onClick={handleConfirm}
                className="w-full min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Check size={18} />
                <span>
                  Valider
                  {liveResult !== null ? ` (${formatDisplayNumber(liveResult)})` : ''}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
