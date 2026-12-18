import { useState } from 'react';
import { Field } from './bits';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export type PaymentBody = {
  amount: number;
  currency: 'USD' | 'EGP';
  method: 'cash' | 'bank' | 'cheque';
  receivedBy: string;
  reference?: string;
  note?: string;
};

/** Taking money against an invoice: how much, by which route, and who took it.
 *  The amount starts at what is left, because that is the usual collection. */
export function PaymentForm({ t, staffOptions, currency, balance, busy, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  currency: 'USD' | 'EGP';
  balance: number;
  busy: boolean;
  onSubmit: (body: PaymentBody) => void;
}) {
  const [amount, setAmount] = useState(balance > 0 ? String(balance) : '');
  const [method, setMethod] = useState<'cash' | 'bank' | 'cheque'>('cash');
  const [receivedBy, setReceivedBy] = useState(staffOptions[0]?.id ?? '');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');

  const value = Number(amount);
  const over = Number.isFinite(value) && value > balance + 0.005;
  const short = !Number.isFinite(value) || value <= 0;

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (over || short) return;
        onSubmit({
          amount: Math.round(value * 100) / 100,
          currency,
          method,
          receivedBy,
          reference: method !== 'cash' && reference ? reference : undefined,
          note: note || undefined
        });
      }}
    >
      <dl className="pg-facts">
        <div className="pg-fact">
          <dt className="pg-fact-label">{t('money.payBalance')}</dt>
          <dd className="pg-fact-value pg-num pg-strong">{fmtMoney(balance, currency)}</dd>
        </div>
      </dl>
      <Field label={t('money.amount')} hint={over ? t('money.overBalance', { n: fmtMoney(balance, currency) }) : undefined}>
        <input
          className="pg-input pg-input-num"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </Field>
      <Field label={t('money.method')}>
        <select className="pg-input" value={method} onChange={(e) => setMethod(e.target.value === 'bank' ? 'bank' : e.target.value === 'cheque' ? 'cheque' : 'cash')}>
          <option value="cash">{t('money.method.cash')}</option>
          <option value="bank">{t('money.method.bank')}</option>
          <option value="cheque">{t('money.method.cheque')}</option>
        </select>
      </Field>
      {method !== 'cash' && (
        <Field label={t('money.reference')} hint={t('common.optional')}>
          <input className="pg-input pg-mono" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      )}
      <Field label={t('money.receivedBy')}>
        <select className="pg-input" value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <Field label={t('box.note')} hint={t('common.optional')}>
        <input className="pg-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy || over || short || !receivedBy}>
        {busy ? t('common.saving') : t('money.paySubmit')}
      </button>
    </form>
  );
}
