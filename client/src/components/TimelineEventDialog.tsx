import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { getLocalDateString } from '../lib/date-utils';
import type { EventType, Issue } from '../../../shared/types';

export function TimelineEventDialog({ issue, onSave, onCancel }: { issue?: Issue; onSave: () => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [date, setDate] = useState(issue?.date ?? getLocalDateString());
  const [title, setTitle] = useState(issue?.title ?? '');
  const [type, setType] = useState<EventType | ''>(issue?.eventType ?? '');
  const [severity, setSeverity] = useState(issue?.severity?.toString() ?? '');
  const [description, setDescription] = useState(issue?.description ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('#event-title')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const data = { date, title, severity: severity === '' ? null : Number(severity), description: description || null, event_type: type || null };
      if (issue) await api.issues.update(issue.id, data);
      else await api.issues.create({ ...data, event_type: data.event_type === 'legacy' ? null : data.event_type });
      onSave();
    } catch {
      setError('Could not save this event. Check your connection and try again; your edits are still here.');
    } finally { savingRef.current = false; setSubmitting(false); }
  }
  function chooseDate() {
    const input = dateRef.current;
    if (!input) return;
    try {
      if (typeof input.showPicker === 'function') { input.showPicker(); return; }
    } catch { /* Native picker unavailable; leave the input usable. */ }
    input.focus();
  }
  return <dialog ref={dialogRef} className="timeline-dialog card" aria-labelledby="event-dialog-title" onCancel={e => { e.preventDefault(); if (!savingRef.current) onCancel(); }}>
    <h2 id="event-dialog-title" className="h2">{issue ? 'Edit event' : 'New event'}</h2>
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <p role="alert">{error}</p>}
      <div><label htmlFor="event-date">Date *</label><div className="row gap-4 timeline-date"><input ref={dateRef} id="event-date" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} required /><button type="button" className="btn btn-ghost" onClick={chooseDate}>Choose date</button></div></div>
      <div><label htmlFor="event-title">Title *</label><input id="event-title" className="input" autoFocus value={title} onChange={e => setTitle(e.target.value)} maxLength={255} required /></div>
      <div><label htmlFor="event-type">Event type (optional)</label><select id="event-type" className="input" value={type} onChange={e => setType(e.target.value as EventType | '')}>
        <option value="">Not specified</option>{issue?.eventType === 'legacy' && <option value="legacy">Legacy issue</option>}
        <option value="appointment">Appointment</option><option value="win">Win</option><option value="hard_moment">Hard moment</option><option value="observation">Observation</option>
      </select></div>
      <div><label htmlFor="event-severity">Impact (0–5, optional)</label><input id="event-severity" className="input" type="number" min="0" max="5" step="1" value={severity} onChange={e => setSeverity(e.target.value)} /></div>
      <div><label htmlFor="event-description">Description (optional)</label><textarea id="event-description" className="input" value={description} onChange={e => setDescription(e.target.value)} rows={4} /></div>
      <div className="row gap-4 timeline-dialog-actions"><button className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save'}</button><button type="button" disabled={submitting} onClick={onCancel} className="btn btn-ghost">Cancel</button></div>
    </form>
  </dialog>;
}
