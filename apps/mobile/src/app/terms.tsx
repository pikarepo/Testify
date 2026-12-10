import { LegalScreen } from '@/features/legal/legal-screen';
import { TERMS_DOCUMENT } from '@/lib/legal';

export default function TermsRoute() {
  return <LegalScreen document={TERMS_DOCUMENT} />;
}
