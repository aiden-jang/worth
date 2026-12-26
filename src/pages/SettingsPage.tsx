import {
  Camera,
  DeviceMobile,
  DownloadSimple,
  FileCode,
  FileXls,
  Images,
  Trash,
  UploadSimple,
  UserCircle,
  WarningCircle,
  WifiSlash,
} from '@phosphor-icons/react';
import { usePageTitle } from '../hooks/usePageTitle';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { TrashPanel } from '../components/TrashTools';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useConnection } from '../hooks/useConnection';
import { cleanDeviceData, draftLifetime } from '../shared/device-data';
import { archiveByteLimit, archiveFile, type ArchiveFile } from '../shared/portability';

const settingsLinks = [
  ['downloads', 'Downloads', DownloadSimple],
  ['restore', 'Restore', UploadSimple],
  ['trash', 'Trash', Trash],
  ['offline-copy', 'Offline copy', WifiSlash],
  ['capture-shortcuts', 'Capture', Camera],
  ['device-data', 'Device', DeviceMobile],
  ['delete-data', 'Deletion', WarningCircle],
  ['account-help', 'Account & help', UserCircle],
] as const;

export function SettingsPage() {
  usePageTitle('Settings');
  return (
    <main className="data-page">
      <header className="data-heading">
        <h1>Settings.</h1>
        <p>Copies, drafts and a little housekeeping.</p>
      </header>
      <div className="settings-layout">
        <nav className="settings-navigation" aria-label="Settings sections">
          {settingsLinks.map(([id, label, Icon]) => (
            <a key={id} href={'#' + id}>
              <Icon size={19} aria-hidden />
              {label}
            </a>
          ))}
        </nav>
        <SettingsSections />
      </div>
    </main>
  );
}

function SettingsSections() {
  const client = useQueryClient();
  const owner = client.getQueryData<{ user?: { id: string } }>(['me'])?.user?.id;
  const online = useConnection();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [noticeFor, setNoticeFor] = useState('');
  const [confirm, setConfirm] = useState<'clear' | 'delete' | null>(null);
  const [file, setFile] = useState<ArchiveFile | null>(null);
  const [fileName, setFileName] = useState('');
  const retryStorage = useRef<string | null>(null);
  const retry = useRef(crypto.randomUUID());
  async function run(name: string, action: () => Promise<void>) {
    setNoticeFor(name);
    setBusy(name);
    setError('');
    setStatus('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete this action. Try again.');
    } finally {
      setBusy('');
    }
  }
  async function download(format: 'json' | 'photos' | 'excel') {
    const photos = format === 'photos';
    await run(format === 'excel' ? 'excel' : photos ? 'backup' : 'export', async () => {
      const archive = await api.exportArchive(photos);
      let blob: Blob;
      if (format === 'excel') {
        const { archiveSpreadsheet, spreadsheetMime } = await import('../shared/archive-spreadsheet');
        blob = new Blob([archiveSpreadsheet(archiveFile.parse(archive))], { type: spreadsheetMime });
      } else blob = new Blob([JSON.stringify(archive)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `worth-${photos ? 'backup' : 'records'}-${new Date().toISOString().slice(0, 10)}.${format === 'excel' ? 'xlsx' : 'json'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatus(
        format === 'excel'
          ? 'Excel download started. Use JSON for restoring your archive.'
          : photos
            ? 'Backup download started, including photos.'
            : 'Records download started. Photos are not included.',
      );
    });
  }
  async function choose(input: HTMLInputElement) {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected) return;
    setFile(null);
    setFileName('');
    await run('read', async () => {
      if (selected.size > archiveByteLimit) throw new Error('Choose a Worth file smaller than 32 MB.');
      let raw: unknown;
      try {
        raw = JSON.parse(await selected.text());
      } catch {
        throw new Error('This file is not valid JSON.');
      }
      const parsed = archiveFile.safeParse(raw);
      if (!parsed.success)
        throw new Error(
          `Could not read this Worth file: ${parsed.error.issues[0]?.message ?? 'Invalid records'}`,
        );
      if (
        !parsed.data.lists.length &&
        !parsed.data.collectionTemplates.length &&
        !parsed.data.inbox.length &&
        !parsed.data.boards.length &&
        !parsed.data.receipts.length &&
        !parsed.data.capsules.length &&
        !parsed.data.sharedArchives.length
      )
        throw new Error(
          'This file has no lists, Unfiled finds, boards, receipts, capsules, shared copies or templates to restore.',
        );
      setFile(parsed.data);
      setFileName(selected.name);
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(parsed.data)),
      );
      const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
      retryStorage.current = `worth:restore:${owner}:${hash}`;
      try {
        const old = JSON.parse(localStorage.getItem(retryStorage.current) ?? 'null');
        retry.current =
          old && old.updatedAt > Date.now() - draftLifetime && typeof old.key === 'string'
            ? old.key
            : crypto.randomUUID();
        localStorage.setItem(
          retryStorage.current,
          JSON.stringify({ key: retry.current, updatedAt: Date.now() }),
        );
      } catch {
        retry.current = crypto.randomUUID();
        setStatus('Restore retry protection is available only while this page stays open on this device.');
      }
    });
  }
  const feedback =
    error && !confirm ? (
      <p className="form-error" role="alert">
        {error}
      </p>
    ) : status ? (
      <p className="data-status" role="status">
        {status}
      </p>
    ) : null;
  return (
    <div className="settings-sections">
      <section id="downloads" className="data-section">
        <h2>Download a copy.</h2>
        <p>
          Choose a JSON backup to restore Worth. Include photos and covers, or keep just the records. Excel is
          for browsing your data in a spreadsheet.
        </p>
        <div className="data-actions download-actions">
          <button
            className="button button-accent"
            disabled={!!busy || !online}
            onClick={() => void download('photos')}
          >
            <Images size={28} aria-hidden />
            <span>{busy === 'backup' ? 'Preparing backup…' : 'Back up with photos'}</span>
            <small aria-hidden="true">JSON with photos and covers</small>
          </button>
          <button
            className="button button-outline"
            disabled={!!busy || !online}
            onClick={() => void download('json')}
          >
            <FileCode size={28} aria-hidden />
            <span>{busy === 'export' ? 'Preparing JSON…' : 'Export records without photos'}</span>
            <small aria-hidden="true">JSON records only</small>
          </button>
          <button
            className="button button-outline"
            disabled={!!busy || !online}
            onClick={() => void download('excel')}
          >
            <FileXls size={28} aria-hidden />
            <span>{busy === 'excel' ? 'Preparing Excel…' : 'Export Excel (.xlsx)'}</span>
            <small aria-hidden="true">Spreadsheet</small>
          </button>
        </div>
        {['export', 'excel', 'backup'].includes(noticeFor) && feedback}
        <p>
          Excel includes collections, experiences, Unfiled (the Inbox sheet), earlier activity records,
          workouts, sets and routines. Share links and Trash aren’t included. Time capsule backups include
          unopened contents; keep downloaded files private. Shared spaces and saved private copies restore as
          disconnected private archives. Invitations and unrevealed choices are excluded.
        </p>
        <p className="data-hint">
          Records-only JSON excludes photos and covers. Photo backups and restore files are limited to 32 MB;
          restore supports up to 5,000 records, 500 lists, 500 Unfiled finds, 50 templates, 1,000 connections,
          10,000 history changes (up to 16 MB of history) and 200 photos/covers. Keep downloaded files
          somewhere private.
        </p>
      </section>
      <section id="restore" className="data-section">
        <h2>Restore a backup.</h2>
        <p>
          Restore a Worth file as new collections, templates and Unfiled finds. Review it first; your existing
          archive stays intact.
        </p>
        <label className="button button-outline file-choice">
          <UploadSimple size={19} aria-hidden /> Choose backup
          <input
            type="file"
            accept=".json,application/json"
            disabled={!!busy}
            onChange={(e) => void choose(e.currentTarget)}
          />
        </label>
        {(noticeFor === 'read' || noticeFor === 'restore') && feedback}
        {file && (
          <div className="restore-preview">
            <p className="overline">RESTORE PREVIEW</p>
            <h3>{fileName}</h3>
            <p>
              {file.lists.length} lists · {file.items.length} items · {file.logs.length} logs ·{' '}
              {file.workoutSessions.length} earlier workouts · {file.workoutRoutines.length} routines ·{' '}
              {file.photos.length} photos · {file.collectionTemplates.length} templates · {file.inbox.length}{' '}
              Unfiled finds · {file.tasteHistory.length} history changes · {file.connections.length}{' '}
              connections · {file.boards.length} boards · {file.receipts.length} receipts ·{' '}
              {file.capsules.length} capsules · {file.sharedArchives.length} shared copies
            </p>
            {!!file.capsules.length && (
              <section aria-label="Capsules to restore">
                <p>
                  {file.capsules.length} fixed capsules will restore with fresh IDs and their original opening
                  dates and opened state. Unopened contents are present in this file.
                </p>
                <ul>
                  {file.capsules.map((c) => (
                    <li key={c.id}>
                      {c.name} · {c.openedAt === null ? 'Closed' : 'Opened'} · {c.opening.day} ·{' '}
                      {c.opening.zone}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!!file.sharedArchives.length && (
              <section aria-label="Shared copies to restore">
                <p>
                  {file.sharedArchives.length} disconnected private copies will restore with fresh IDs. No
                  invitations, live access or unrevealed choices will be created.
                </p>
                <ul>
                  {file.sharedArchives.map((c) => (
                    <li key={c.id}>
                      {c.name} · {c.entries.length} snapshots · {c.outcomes.length} revealed rounds
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!!file.receipts.length && (
              <section aria-label="Receipts to restore">
                <p>
                  {file.receipts.length} private receipts will restore with fresh IDs. Record choices follow
                  restored records; restoring a receipt does not create extra items.
                </p>
                <ul>
                  {file.receipts.map((receipt) => (
                    <li key={receipt.id}>
                      {receipt.name} · {receipt.lines.length} lines
                      {receipt.attachment ? ' · Attachment metadata' : ''}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!!file.boards.length && (
              <section aria-label="Boards to restore">
                <p>
                  {file.boards.length} private boards will be restored with new IDs. Their source links will
                  follow restored records.
                </p>
                <ul>
                  {file.boards.map((board) => (
                    <li key={board.id}>
                      {board.name} · {board.entries.length} entries
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!!file.lists.length && (
              <ul>
                {file.lists.map((l) => (
                  <li key={l.id}>
                    {l.name} <span> / {l.kind}</span>
                  </li>
                ))}
              </ul>
            )}
            {!!file.collectionTemplates.length && (
              <ul aria-label="Templates to restore">
                {file.collectionTemplates.map((template) => (
                  <li key={template.id}>{template.name} / template</li>
                ))}
              </ul>
            )}
            {!!file.inbox.length && (
              <div>
                <p>{file.inbox.length} Unfiled finds will be restored with new private IDs.</p>
                <details>
                  <summary>Preview Unfiled finds</summary>
                  <ul aria-label="Unfiled finds to restore">
                    {file.inbox.map((entry) => (
                      <li key={entry.id}>
                        {entry.title}
                        {entry.type ? ` / ${entry.type}` : ''}
                        {entry.visits?.length
                          ? ` · ${entry.visits.length} dated ${entry.visits.length === 1 ? 'entry' : 'entries'}`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            )}
            {file.photosExcluded && <p>Photos are not in this file and will not be restored.</p>}
            {!!file.photoAssets.length && (
              <p>
                {file.photoAssets.length} saved photo sources include their captions, order and arrows.{' '}
                {file.photosExcluded
                  ? 'The original images are absent; restored galleries will mark them unavailable.'
                  : 'Only originals present in this file can be restored.'}
              </p>
            )}

            <p>
              No public share links will be created. Restoring the same file again after a successful restore
              creates another copy.
            </p>
            <div className="data-actions">
              <button
                className="button button-accent"
                disabled={!!busy || !online}
                onClick={() =>
                  void run('restore', async () => {
                    const result = await api.restoreArchive(file, retry.current);
                    await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
                    if (retryStorage.current) {
                      try {
                        localStorage.removeItem(retryStorage.current);
                      } catch {
                        /* Device storage may be unavailable or blocked. */
                      }
                    }
                    setFile(null);
                    setStatus(
                      `${result.ids.length} ${result.ids.length === 1 ? 'list' : 'lists'} and ${file.collectionTemplates.length} ${file.collectionTemplates.length === 1 ? 'template' : 'templates'}${file.inbox.length ? ` and ${file.inbox.length} Unfiled ${file.inbox.length === 1 ? 'find' : 'finds'}` : ''}${file.boards.length ? ` and ${file.boards.length} ${file.boards.length === 1 ? 'board' : 'boards'}` : ''}${file.receipts.length ? ` and ${file.receipts.length} ${file.receipts.length === 1 ? 'receipt' : 'receipts'}` : ''}${file.capsules.length ? ` and ${file.capsules.length} ${file.capsules.length === 1 ? 'capsule' : 'capsules'}` : ''}${file.sharedArchives.length ? ` and ${file.sharedArchives.length} shared ${file.sharedArchives.length === 1 ? 'copy' : 'copies'}` : ''} restored. Existing data was kept.`,
                    );
                  })
                }
              >
                {busy === 'restore' ? 'Restoring…' : 'Restore previewed data'}
              </button>
              <button className="button button-outline" disabled={!!busy} onClick={() => setFile(null)}>
                Cancel restore
              </button>
            </div>
          </div>
        )}
      </section>
      <TrashPanel />
      <section id="offline-copy" className="data-section">
        <h2>Offline copy.</h2>
        <p>
          Prepare an encrypted text copy for this browser, queue Unfiled captures and note edits, then
          explicitly sync when connected. Manage or remove offline copies and pending saves on the offline
          page.
        </p>
        <a className="button button-outline" href={`/offline/?account=${encodeURIComponent(owner ?? '')}`}>
          Open offline copy →
        </a>
      </section>
      <section className="data-section" id="capture-shortcuts">
        <h2>Capture and shortcuts.</h2>
        <ul className="settings-shortcuts">
          <li>
            <Link to="/receipts">Reviewed receipts</Link> keeps checked text, optional image copies and chosen
            record links.
          </li>{' '}
          <li>
            <Link to="/read">Read text from a photo</Link> or{' '}
            <Link to="/code">capture a barcode or ISBN</Link> on this device.
          </li>
          <li>
            <Link to="/inbox">Unfiled</Link> keeps unfiled finds until you choose a collection.
          </li>
          <li>
            <Link to="/capture">Web capture</Link> reviews a name, source link or shared text before saving.
          </li>
          <li>
            <Link to="/quick">Shortlist and saved-find shortcuts</Link> open your own records from a bookmark
            or home-screen link.
          </li>
        </ul>
      </section>
      <section id="device-data" className="data-section">
        <h2>This device.</h2>
        <p>
          Clear this account’s unfinished drafts, photo drafts and rest timers. Saved records stay in Worth.
          Encrypted offline copies and their pending saves are managed separately on the offline page.
        </p>
        <button
          className="button button-outline"
          disabled={!!busy}
          onClick={() => {
            setError('');
            setConfirm('clear');
          }}
        >
          Clear device drafts
        </button>
        {noticeFor === 'clear' && feedback}
      </section>
      <section id="delete-data" className="data-section">
        <h2>Delete Worth data.</h2>
        <p>
          Remove your collections, Unfiled finds, records, photos, routines and shared snapshots. Your shared
          login remains. Existing downloaded backups and encrypted device copies remain; remove them
          separately. Owned shared spaces are removed and your memberships end; other people’s independent
          copies remain.
        </p>
        <p className="data-hint">
          Download a copy first. This removes live Worth data; provider recovery copies and logs may remain
          under their retention practices.
        </p>
        <button
          className="button button-danger"
          disabled={!!busy || !online}
          onClick={() => {
            setError('');
            setConfirm('delete');
          }}
        >
          Delete all Worth data
        </button>
        {noticeFor === 'delete' && feedback}
      </section>
      <section id="account-help" className="data-section">
        <h2>Account & help.</h2>
        <p>
          <a href="https://accounts.aidenjang.com/account">Shared account settings ↗</a> ·{' '}
          <Link to="/help">Help & contact</Link> · <Link to="/privacy">Privacy</Link>
        </p>
        <p>
          Worth data deletion leaves your other apps and shared login intact. For shared account deletion,{' '}
          <a href="mailto:support@aidenjang.com?subject=Account%20and%20Worth%20data%20deletion">
            contact us
          </a>{' '}
          and ask for Worth data to be removed too.
        </p>
      </section>
      {confirm && (
        <ConfirmDialog
          title={confirm === 'delete' ? 'Delete all Worth data?' : 'Clear drafts on this device?'}
          description={
            confirm === 'delete'
              ? 'This permanently removes all your Worth collections, records, photos, workouts, routines, shared links and Trash. It cannot be undone. Your shared login and other apps remain.'
              : 'This removes this account’s unfinished text/photo drafts and timers from this device. Saved Worth records and other accounts’ drafts remain.'
          }
          confirmLabel={confirm === 'delete' ? 'Delete all Worth data' : 'Clear device drafts'}
          pending={!!busy}
          error={error}
          onClose={() => {
            if (!busy) setConfirm(null);
          }}
          onConfirm={() =>
            void run(confirm, async () => {
              if (!owner) throw new Error('Sign in again to manage your data.');
              if (confirm === 'delete') await api.deleteWorthData();
              try {
                await cleanDeviceData(owner, true);
              } catch {
                if (confirm === 'delete') {
                  await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
                  setConfirm(null);
                  throw new Error(
                    'Worth data was deleted. Device storage could not be fully cleared; clear Worth’s site data in your browser.',
                  );
                }
                throw new Error(
                  'Device storage could not be fully cleared. Clear Worth’s site data in your browser.',
                );
              }
              if (confirm === 'delete')
                await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
              setConfirm(null);
              setFile(null);
              setStatus(
                confirm === 'delete'
                  ? 'All Worth data deleted. Your shared login remains.'
                  : 'Device drafts and timers cleared.',
              );
            })
          }
        />
      )}
    </div>
  );
}
