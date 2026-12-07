import { useState, useEffect, useMemo, useRef } from 'react';
import { TimelineEventDialog } from '../components/TimelineEventDialog';
import { api } from '../lib/api';
import { getLocalDateString } from '../lib/date-utils';
import type { EventType, Issue } from '../../../shared/types';
import { summarizeWeekday } from '../../../shared/timeline-patterns';

const labels: Record<EventType, string> = { appointment: 'Appointment', win: 'Win', hard_moment: 'Hard moment', observation: 'Observation', legacy: 'Legacy issue' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const displayDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' });
const compactDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });
const impactLabel = (severity: number | null) => severity === null ? 'Impact not scored' : `Impact ${severity}/5`;
type PatternRecord = Awaited<ReturnType<typeof api.issues.patterns>>['records'][number];

export default function IssuesPage() {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState<'history' | 'overview'>('history');
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const pendingSaveFocus = useRef(false);
  const [settledList, setSettledList] = useState(0);
  const [retainedQuery, setRetainedQuery] = useState('');
  const [loadedQuery, setLoadedQuery] = useState('');
  const [editing, setEditing] = useState<Issue>();
  const [listError, setListError] = useState('');
  const [listLoading, setListLoading] = useState(true);
  const [patternError, setPatternError] = useState('');
  const [patternLoading, setPatternLoading] = useState(true);
  const [records, setRecords] = useState<PatternRecord[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [to, setTo] = useState(getLocalDateString);
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 27); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [revision, setRevision] = useState(0);
  const summaries = useMemo(() => weekdays.map((_, i) => summarizeWeekday(records, i)), [records]);
  const selectedSummary = selected === null ? null : summaries[selected];
  const listQuery = JSON.stringify([page, perPage, search]);
  const retainRows = retainedQuery === listQuery && loadedQuery === listQuery;

  useEffect(() => {
    let active = true;
    let adjustingPage = false;
    setListLoading(true);
    api.issues.list({ page, per_page: perPage, search }).then(data => {
      if (!active) return;
      const lastPage = Math.max(1, data.pagination.total_pages);
      if (page > lastPage) { adjustingPage = true; setPage(lastPage); return; }
      setIssues(data.issues); setTotalPages(data.pagination.total_pages); setTotal(data.pagination.total); setListError(''); setLoadedQuery(listQuery);
    }).catch(() => { if (active) setListError('Could not load timeline entries. Check your connection and retry.'); }).finally(() => {
      if (active && !adjustingPage) { setListLoading(false); setRetainedQuery(''); setSettledList(n => n + 1); }
    });
    return () => { active = false; };
  }, [page, perPage, search, revision, listQuery]);
  useEffect(() => {
    if (!pendingSaveFocus.current) return;
    pendingSaveFocus.current = false;
    const opener = openerRef.current;
    (opener?.isConnected ? opener : newButtonRef.current)?.focus({ preventScroll: true });
  }, [settledList]);
  useEffect(() => {
    let active = true;
    setPatternLoading(true);
    api.issues.patterns(from, to).then(data => { if (active) { setRecords(data.records); setPatternError(''); } }).catch(() => { if (active) { setRecords([]); setPatternError('Could not load patterns. Check the date range or connection and retry.'); } }).finally(() => { if (active) setPatternLoading(false); });
    return () => { active = false; };
  }, [from, to, revision]);
  function openForm(opener: HTMLButtonElement, issue?: Issue) {
    openerRef.current = opener; setEditing(issue); setShowForm(true);
  }
  function closeForm(saved = false) {
    setShowForm(false);
    if (saved) {
      pendingSaveFocus.current = true;
      setRetainedQuery(listQuery);
      refresh();
      return;
    }
    requestAnimationFrame(() => {
      const opener = openerRef.current;
      (opener?.isConnected ? opener : newButtonRef.current)?.focus({ preventScroll: true });
    });
  }
  function refresh() { setRevision(n => n + 1); }
  async function remove(issue: Issue) {
    if (!confirm(`Delete event "${issue.title}"?`)) return;
    try { await api.issues.delete(issue.id); refresh(); } catch { setListError('Could not delete event. Check your connection and retry.'); }
  }
  return <div className="timeline-page">
    <h1 className="h1 mb-3">Timeline</h1>
    {showForm && <TimelineEventDialog issue={editing} onCancel={() => closeForm()} onSave={() => closeForm(true)} />}
    <div className="timeline-tabs mb-4" role="tablist" aria-label="Timeline views" onKeyDown={e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 'history' : e.key === 'End' ? 'overview' : tab === 'history' ? 'overview' : 'history';
      setTab(next);
      document.getElementById(`timeline-tab-${next}`)?.focus();
    }}>
      {(['history', 'overview'] as const).map(name => <button key={name} id={`timeline-tab-${name}`} role="tab" aria-selected={tab === name} aria-controls={`timeline-panel-${name}`} tabIndex={tab === name ? 0 : -1} className="btn btn-ghost" onClick={() => setTab(name)}>{name === 'history' ? 'History' : 'Overview'}</button>)}
    </div>
    <div id="timeline-panel-overview" role="tabpanel" aria-labelledby="timeline-tab-overview" hidden={tab !== 'overview'}>
    <section className="card padded mb-4 timeline-patterns" aria-labelledby="patterns-title">
      <h2 id="patterns-title" className="h2">Logged hard moments by weekday</h2>
      <p className="timeline-note">Inclusive date range. Legacy issues are included as hard moments for this view; untyped events, appointments, wins and observations are not. These are logged patterns, not causes. Few or no entries do not imply an absence of hard moments.</p>
      <div className="row gap-4 timeline-range"><div><label htmlFor="pattern-from">From</label><input id="pattern-from" type="date" className="input" value={from} onChange={e => { setFrom(e.target.value); setSelected(null); }} /></div><div><label htmlFor="pattern-to">To</label><input id="pattern-to" type="date" className="input" value={to} onChange={e => { setTo(e.target.value); setSelected(null); }} /></div></div>
      {patternLoading ? <p>Loading patterns…</p> : patternError ? <p role="alert">{patternError} <button className="btn btn-ghost" onClick={refresh}>Retry</button></p> : <>
        <p className="timeline-note">Mean impact includes scored entries only (including zero); unscored entries count as moments but not in the mean.</p>
        <div className="timeline-table-wrap"><table className="table timeline-table"><thead><tr><th>Weekday</th><th>Moments</th><th>Mean impact (scored)</th></tr></thead><tbody>{weekdays.map((name, i) => {
          const summary = summaries[i];
          return <tr key={name}><td><button className="btn btn-ghost" aria-pressed={selected === i} onClick={() => setSelected(i)}>{name}</button></td><td>{summary.count}</td><td>{summary.mean !== null ? `${summary.mean.toFixed(1)} / 5 (${summary.scored})` : 'No scores'}</td></tr>;
        })}</tbody></table></div>
        {selected !== null && selectedSummary && <div><h3>{weekdays[selected]} records</h3><button className="btn btn-ghost" onClick={() => setSelected(null)}>Clear weekday filter</button>{selectedSummary.count === 0 ? <p>No matching records.</p> : <ul>{selectedSummary.matches.map(r => <li key={r.id}>{displayDate(r.date)} — {r.title} ({labels[r.event_type]}, {r.severity === null ? 'unscored' : `impact ${r.severity}/5`}){r.description && ` — ${r.description}`}</li>)}</ul>}</div>}
      </>}
    </section>
    </div>
    <div id="timeline-panel-history" role="tabpanel" aria-labelledby="timeline-tab-history" hidden={tab !== 'history'}>
      <div className="timeline-toolbar mb-4">
        <div className="timeline-search"><label htmlFor="search">Search title or description</label><input id="search" className="input" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} /></div>
        <button ref={newButtonRef} className="btn btn-primary" onClick={e => openForm(e.currentTarget)}>New event</button>
      </div>
      {listError && <p role="alert">{listError} <button className="btn btn-ghost" onClick={refresh}>Retry</button></p>}
      <div className="card">{listLoading && !retainRows ? <p className="padded">Loading timeline…</p> : listError ? null : loadedQuery !== listQuery ? <p className="padded">Loading timeline…</p> : issues.length === 0 ? <p className="padded">No entries found.</p> : <div className="timeline-table-wrap"><table className="table timeline-table timeline-history-table"><thead><tr><th>Date</th><th>Title</th><th>Type</th><th>Impact</th><th>Actions</th></tr></thead><tbody>{issues.map(issue => <tr key={issue.id}><td className="timeline-col-date"><span className="timeline-date-full">{displayDate(issue.date)}</span><time className="timeline-date-compact" dateTime={issue.date} aria-hidden="true">{compactDate(issue.date)}</time></td><td>{issue.title}{issue.description && <p>{issue.description}</p>}<span className="timeline-mobile-meta">{issue.eventType ? labels[issue.eventType] : 'Not specified'} · {impactLabel(issue.severity)}</span></td><td>{issue.eventType ? labels[issue.eventType] : 'Not specified'}</td><td>{issue.severity ?? '—'}</td><td className="timeline-col-actions"><button className="btn btn-ghost" onClick={e => openForm(e.currentTarget, issue)}>Edit</button> <button className="btn btn-danger" onClick={() => void remove(issue)}>Delete</button></td></tr>)}</tbody></table></div>}</div>
      <div className="card padded mt-4"><label htmlFor="per-page">Per page</label> <select id="per-page" value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}><option>10</option><option>25</option><option>50</option></select> <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button> Page {page} of {Math.max(1, totalPages)} ({total} total) <button className="btn btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </div>
  </div>;
}
