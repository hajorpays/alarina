import { useSegments } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useColors } from '@/theme/use-theme';

/** Open on Discover. Without this the first tab alphabetically ("chats") was the starting screen. */
export const unstable_settings = { anchor: 'discover' };

/**
 * The system tab bar (UITabBarController on iOS, with Liquid Glass on iOS 26; Material on
 * Android). Four tabs, nothing else: Discover, Circles, Chats, You (ADR 0031). Inside a
 * conversation the bar goes away, as in WhatsApp, so the message bar sits where it was.
 */
export default function TabsLayout() {
  const c = useColors();
  const segments = useSegments() as string[];
  const inChat = segments.includes('chats') && segments[segments.length - 1] === '[id]';
  return (
    <NativeTabs tintColor={c.tint} minimizeBehavior="onScrollDown" hidden={inChat}>
      <NativeTabs.Trigger name="discover">
        <NativeTabs.Trigger.Label>Discover</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'heart.text.square', selected: 'heart.text.square.fill' }} md="favorite" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="circles">
        <NativeTabs.Trigger.Label>Circles</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chats">
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} md="forum" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
