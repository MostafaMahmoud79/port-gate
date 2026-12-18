// What a person reads when a call fails: the app's own Arabic for the reason,
// never the server's raw sentence.
import { ApiError } from './api';

type T = (k: string, v?: Record<string, string | number>) => string;

const KNOWN = [
  'invalid_credentials', 'forbidden', 'unauthenticated', 'rate_limited',
  'not_found', 'warehouse_full', 'item_not_found', 'container_gone', 'already_out',
  'staff_required', 'released_to_required', 'condition_required', 'damage_note_required',
  'vessel_required', 'nothing_to_import', 'invalid_move', 'invalid_tariff',
  'invalid_person', 'invalid_warehouse', 'invalid_status', 'invalid_kind', 'invalid_price',
  'missing_fields', 'invalid_eta', 'upload_failed', 'no_files', 'too_many_files',
  'unsupported_content', 'payload_too_large', 'invalid_profile', 'invalid_password',
  'wrong_password', 'no_headers', 'unknown_endpoint', 'server_error', 'invalid_json',
  'overpay', 'currency', 'bad_staff', 'no_store', 'nothing_due', 'shift_open', 'shift_closed', 'repair_state', 'repair_over_cost', 'no_invoice'
];

export function errorText(t: T, err: unknown): string {
  const code = err instanceof ApiError ? err.code : '';
  if (code && KNOWN.includes(code)) {
    const key = 'err.' + code;
    const text = t(key);
    if (text !== key) return text;
  }
  return t('err.generic');
}
