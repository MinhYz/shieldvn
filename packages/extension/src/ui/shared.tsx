import React from 'react';
import type { ShieldSettings } from '@shieldvn/shared';

export async function bg<T = unknown>(msg: Record<string, unknown>): Promise<T> {
  return (await chrome.runtime.sendMessage(msg)) as T;
}

export function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-2 cursor-pointer select-none">
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-100">{label}</div>
        {desc && <div className="text-xs text-slate-400">{desc}</div>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-emerald-500 rounded shrink-0 cursor-pointer"
      />
    </label>
  );
}

export function useSettings() {
  const [settings, setSettings] = React.useState<ShieldSettings | null>(null);
  const load = React.useCallback(async () => {
    const s = await bg<ShieldSettings>({ type: 'GET_SETTINGS' });
    setSettings(s);
  }, []);
  React.useEffect(() => {
    void load();
  }, [load]);

  const update = React.useCallback(async (patch: Partial<ShieldSettings>) => {
    const next = await bg<ShieldSettings>({ type: 'UPDATE_SETTINGS', patch });
    setSettings(next);
    return next;
  }, []);

  return { settings, update, reload: load };
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeParseCsv(items: Array<Record<string, unknown>>): string {
  if (items.length === 0) return '';
  const keys = Object.keys(items[0]!);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [keys.join(','), ...items.map((row) => keys.map((k) => esc(row[k])).join(','))].join('\n');
}
