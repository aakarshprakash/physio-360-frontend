import { Button, Card, CardContent } from '@physio/ui';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

/** Go back to where the user came from, or to a fallback when the page was opened directly. */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  const { key } = useLocation();
  return () => (key !== 'default' ? navigate(-1) : navigate(fallback));
}

interface Props {
  title: string;
  description?: string;
  onBack: () => void;
  /** Buttons for the bar pinned to the bottom of the window. */
  footer: ReactNode;
  children: ReactNode;
}

/** A form that takes the whole content area (instead of a modal): back link, title, the form, and a pinned action bar. */
export function FormPage({ title, description, onBack, footer, children }: Props) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-4xl">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ms-2 mb-2">
        <ArrowLeft className="rtl:rotate-180" />
        {t('common:actions.back')}
      </Button>
      <h1 className="text-2xl font-bold tracking-tight sm:text-[26px]">{title}</h1>
      {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      <Card className="mt-5">
        <CardContent className="p-5 sm:p-6">{children}</CardContent>
      </Card>
      <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex justify-end gap-2 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">{footer}</div>
    </div>
  );
}
