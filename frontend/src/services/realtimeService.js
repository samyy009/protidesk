import { supabase, isSupabaseConfigured } from './supabaseClient';

let channelSequence = 0;

export function createRealtimeTopic(channelName = 'protidesk-live-sync') {
  channelSequence += 1;
  return `${channelName}-${channelSequence}`;
}

/**
 * Subscribes to Supabase Realtime changes for stalls, menu_items, orders, routine_passes,
 * zones, clear_out_offers, partner_change_requests, partner_applications, and hygiene_inspections.
 * Each caller receives a uniquely named channel so nested layouts never collide on `.subscribe()`.
 * Gracefully no-ops when running in local/offline mock mode.
 */
export function subscribeToProtiDeskRealtime({
  onStallChange,
  onMenuItemChange,
  onOrderChange,
  onPassChange,
  onZoneChange,
  onClearOutChange,
  onChangeRequestChange,
  onPartnerAppChange,
  onHygieneChange,
  onStatus,
  channelName,
} = {}) {
  if (!isSupabaseConfigured || !supabase) {
    if (onStatus) onStatus('LOCAL');
    return () => {};
  }

  const topic = createRealtimeTopic(channelName || 'protidesk-live-sync');

  const channel = supabase
    .channel(topic)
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
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'routine_passes' },
      (payload) => onPassChange && onPassChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'zones' },
      (payload) => onZoneChange && onZoneChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'clear_out_offers' },
      (payload) => onClearOutChange && onClearOutChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'partner_change_requests' },
      (payload) => onChangeRequestChange && onChangeRequestChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'partner_applications' },
      (payload) => onPartnerAppChange && onPartnerAppChange(payload)
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'hygiene_inspections' },
      (payload) => onHygieneChange && onHygieneChange(payload)
    )
    .subscribe((status) => {
      if (!onStatus) return;
      if (status === 'SUBSCRIBED') {
        onStatus('LIVE');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onStatus('ERROR');
      } else if (status === 'CLOSED') {
        onStatus('LOCAL');
      } else {
        onStatus(status);
      }
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
