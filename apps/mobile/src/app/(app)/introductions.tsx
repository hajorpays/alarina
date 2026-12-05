import { Redirect } from 'expo-router';

/**
 * Anonymous introductions were replaced by open singles in Discover (ADR 0034). Old links and
 * notifications land there instead.
 */
export default function Introductions() {
  return <Redirect href="/discover" />;
}
