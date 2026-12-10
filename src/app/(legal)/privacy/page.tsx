import type { Metadata } from 'next';
import { getContent } from '@/api/server';
import { LegalPage } from '@/components/legal/LegalPage';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getContent('legal');
  return { title: t('meta.privacy') };
}

export default function PrivacyPage() {
  return <LegalPage doc="privacy" />;
}
