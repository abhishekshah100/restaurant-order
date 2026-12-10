import type { Metadata } from 'next';
import { getContent } from '@/api/server';
import { LegalPage } from '@/components/legal/LegalPage';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getContent('legal');
  return { title: t('meta.terms') };
}

export default function TermsPage() {
  return <LegalPage doc="terms" />;
}
