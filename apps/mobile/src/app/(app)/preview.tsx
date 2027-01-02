import { router } from 'expo-router';
import { View } from 'react-native';
import { INTENTION_SHORT, INTERESTS, locationLabel, workLine, type Interest, type ParticipantView } from '@alarina/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { Button, Loading, Text, ErrorState } from '@/ui/primitives';
import { ConfirmedLines } from '@/features/vouch-confirms';
import { Chips, Detail, ImmersiveProfile } from '@/features/immersive-profile';

/** Your own profile, the way people in your circles see it: your Discover photos, full screen. */
export default function Preview() {
  const { me } = useSession();
  const { data, error, reload } = useLoad(() => api<ParticipantView>('/participants/me'));
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="profile" />;
  const shown = data.photos.filter((p) => p.discover).map((p) => p.position);
  // Before setup is finished there's often nothing under the photo yet: say so, with a way on.
  const empty = !data.work && !data.bio && !data.intention && !data.preferences.interests.length;
  return (
    <ImmersiveProfile
      own
      photos={shown.length ? shown : [0]}
      version={data.photos[0]?.updatedAt}
      name={(me?.preferredName ?? 'You').split(' ')[0]}
      age={data.age}
      work={data.work ? workLine(data.work) : null}
      location={data.state ? locationLabel(data.state, data.area) : null}
      badge="Preview · how your circles see you"
      onClose={() => router.back()}
    >
      {data.vouchConfirms.length ? (
        <Detail title="Someone who knows you">
          <ConfirmedLines items={data.vouchConfirms} />
        </Detail>
      ) : null}
      {data.bio ? (
        <Detail title="About">
          <Text variant="body" style={{ fontSize: 18, lineHeight: 26 }}>
            {data.bio}
          </Text>
        </Detail>
      ) : null}
      {data.intention ? (
        <Detail title="Looking for">
          <Chips items={[INTENTION_SHORT[data.intention.intention]]} tint />
        </Detail>
      ) : null}
      {data.preferences.interests.length ? (
        <Detail title="Interests">
          <Chips items={(data.preferences.interests as Interest[]).map((k) => INTERESTS[k])} />
        </Detail>
      ) : null}
      {empty ? (
        <View style={{ gap: space.md, paddingVertical: space.lg, alignItems: 'center' }}>
          <Text variant="headline" weight="700" align="center">
            Nothing more to show yet
          </Text>
          <Text variant="subheadline" color="secondaryLabel" align="center">
            Your bio, what you’re looking for and your interests appear here once setup is done.
          </Text>
          <Button size="medium" title="Finish Setting Up" icon="arrowRight" onPress={() => router.push('/journey')} />
        </View>
      ) : null}
      <View style={{ height: space.md }} />
    </ImmersiveProfile>
  );
}
