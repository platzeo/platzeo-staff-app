import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { setPendingReservation } from '../../lib/events';
import { useTheme } from '../../lib/theme-context';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Deep link `platzeo-staff://reservation/<id>`: opens that reservation.
 *
 * Logged in, it goes to Reservierungen with the reservation open (in the
 * detail pane on a tablet, as a sheet on a phone). Logged out, the id is
 * remembered and the login screen opens it after the login. An id that is
 * not a reservation id is ignored.
 */
export default function ReservationLink() {
  const { colors } = useTheme();
  const { user, loading } = useAuth();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const raw = Array.isArray(params.id) ? params.id[0] : params.id;
  const id = raw && UUID_RE.test(raw) ? raw.toLowerCase() : null;

  useEffect(() => {
    if (!loading && !user && id) setPendingReservation(id);
  }, [loading, user, id]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surface }}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!user) return <Redirect href="/login" />;
  if (!id) return <Redirect href="/(admin)/dashboard" />;
  return <Redirect href={{ pathname: '/(admin)/reservations', params: { open: id } }} />;
}
