import { LegalScreen } from '@/features/legal/legal-screen';
import { PRIVACY_DOCUMENT } from '@/lib/legal';

export default function PrivacyRoute() {
  return <LegalScreen document={PRIVACY_DOCUMENT} />;
}
