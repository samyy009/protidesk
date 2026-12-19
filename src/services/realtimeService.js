import { supabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Subscribes to Supabase Realtime changes for stalls, menu_items, and orders.
 * Gracefully no-ops when running in local/offline mock mode.
 */
export function subscribeToProtiDeskRealtime({
  onStallChange,
  onMenuItemChange,
  onOrderChange,
  onStatus,
}) {
  if (!isSupabaseConfigured || !supabase) {
    if (onStatus) onStatus('LOCAL');
    return () => {};
  }

  const channel = supabase
    .channel('protidesk-live-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'stalls' },
      (payload) => onStallChange && onStallChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'menu_items' },
      (payload) => onMenuItemChange && onMenuItemChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'orders' },
      (payload) => onOrderChange && onOrderChange(payload)
    )
    .subscribe((status) => {
      if (onStatus) {
        onStatus(status === 'SUBSCRIBED' ? 'LIVE' : status);
      }
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
