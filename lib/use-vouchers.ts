import { api } from './api';
import { useAuth } from './auth-context';
import { useAppEvent } from './events';
import { PERMISSION } from './permissions';
import { useQuery } from './use-query';

/**
 * Whether this device redeems vouchers: it may, and the restaurant has some.
 * The same rule as the menu of the web admin (`vouchersInMenu`): while they
 * are sold or guests hold money on them, afterwards only for who reads the
 * books. Undefined until the server has answered.
 */
export function useVouchersShown(): boolean | undefined {
  const { can, restaurant } = useAuth();
  const mayRedeem = can(PERMISSION.vouchersRedeem);
  const query = useQuery(() => api.me(), [restaurant?.id], { enabled: mayRedeem });
  useAppEvent('settings-changed', query.reload);
  if (!mayRedeem) return false;
  if (!query.data) return undefined;
  const { vouchers } = query.data;
  return vouchers === 'live' || (vouchers === 'past' && can(PERMISSION.vouchersRead));
}
