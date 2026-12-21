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

/** Download a report as Excel, PDF or CSV. `path` may already carry a query string. */
export function ExportMenu({ path, filename, label, feature = 'data_exports' }: { path: string; filename: string; label?: string; feature?: string }) {
  const { t } = useTranslation();
  const { hasFeature } = useSession();
  const [busy, setBusy] = useState(false);
  if (!hasFeature(feature)) return null;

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
