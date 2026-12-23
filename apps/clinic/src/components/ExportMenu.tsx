import { openFile } from '@physio/api';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@physio/ui';
import { ChevronDown, Download, FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toastError } from '../lib/errors';
import { useSession } from '../lib/session';

const FORMATS = [
  { format: 'xlsx', icon: FileSpreadsheet },
  { format: 'pdf', icon: FileText },
  { format: 'csv', icon: Sheet },
] as const;

/**
 * Download a report as Excel, PDF or CSV. `path` may already carry a query string.
 * `leaving`: the clinic is closing, so its own data must be exportable whatever the plan.
 */
export function ExportMenu({ path, filename, label, feature = 'data_exports', leaving = false }: { path: string; filename: string; label?: string; feature?: string; leaving?: boolean }) {
  const { t } = useTranslation();
  const { hasFeature, session } = useSession();
  const [busy, setBusy] = useState(false);
  // A read-only clinic can still take its patient and invoice data with it (the API's "leaving" rule).
  // Not read_only_from: every paid or trial term carries that future date.
  const readOnly = session.subscription.state === 'expired';
  if (!hasFeature(feature) && !(feature === 'data_exports' && (leaving || readOnly))) return null;

  const download = async (format: (typeof FORMATS)[number]['format']) => {
    setBusy(true);
    try {
      await openFile(`${path}${path.includes('?') ? '&' : '?'}format=${format}`, `${filename}.${format}`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" loading={busy}>
          <Download />
          {label ?? t('reports.export')}
          <ChevronDown className="size-4 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {FORMATS.map(({ format, icon: Icon }) => (
          <DropdownMenuItem key={format} onSelect={() => void download(format)}>
            <Icon className="size-4" />
            {t(`reports.formats.${format}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
