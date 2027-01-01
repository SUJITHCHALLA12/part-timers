import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchConversations, fetchEarnings, fetchMessages, markConversationRead,
  openConversation, sendMessage,
} from '../api.js';

/** Integer paise -> rupees, exact (no float rounding of the amount). */
export const rupeesLabel = (paise) => {
  const total = Math.trunc(Number(paise) || 0);
  const sign = total < 0 ? '-' : '';
  const abs = Math.abs(total);
  const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
  const rest = abs % 100;
  return `${sign}₹${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};

const whenLabel = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}) : '');

const monthLabel = (month) => {
  const [year, m] = String(month).split('-').map(Number);
  if (!year || !m) return month;
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'short', year: 'numeric', timeZone: 'UTC',
  });
};

function useLoad(loader, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!navigator.onLine) return setState({ status: 'offline', data: null, error: '' });
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      const data = await loader();
      if (mine !== seq.current) return;
      setState({ status: 'ready', data, error: '' });
    } catch (e) {
      if (mine !== seq.current) return;
      setState({
        status: navigator.onLine ? 'error' : 'offline', data: null,
        error: e.message || 'Could not load. Please try again.',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (data) => setState({ status: 'ready', data, error: '' }) };
}

function LoadState({ state, empty, children }) {
  if (state.status === 'loading' && !state.data) {
    return <div className="card" role="status">Loading…</div>;
  }
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p><button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p role="alert">{state.error}</p>
      <button onClick={state.reload}>Retry</button></div>);
  if (!state.data) return null;
  if (empty && Array.isArray(state.data) && !state.data.length) {
    return <div className="card"><p>{empty}</p></div>;
  }
  return children(state.data);
}

function Thread({ conversation, onBack, onRead }) {
  const page = useLoad(
    () => fetchMessages(conversation.id), [conversation.id]);
  const [older, setOlder] = useState([]);
  const [cursor, setCursor] = useState(undefined); // undefined = first page
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Opening a thread reads it; failure only leaves the badge stale.
    markConversationRead(conversation.id).then(() => onRead?.()).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id]);

  const messages = [...older, ...(page.data?.messages ?? [])];
  const nextCursor = cursor === undefined ? page.data?.next_cursor : cursor;

  async function loadOlder() {
    if (!nextCursor || busy) return;
    setBusy(true); setError('');
    try {
      const data = await fetchMessages(conversation.id, nextCursor);
      setOlder((prev) => [...(data.messages ?? []), ...prev]);
      setCursor(data.next_cursor ?? null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function send(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    if (!navigator.onLine) { setError('You are offline. Your message was not sent.'); return; }
    setBusy(true); setError('');
    try {
      const message = await sendMessage(conversation.id, body);
      page.setData({
        messages: [...(page.data?.messages ?? []), message],
        next_cursor: page.data?.next_cursor ?? null,
      });
      setDraft('');
    } catch (err) {
      // Hired-pair / blocked / contact-info refusals are shown as-is;
      // the draft stays so it can be fixed and resent.
      setError(err.message || 'Message not sent. Please try again.');
    } finally { setBusy(false); }
  }

  return (<>
    <button onClick={onBack}>← All conversations</button>
    <h3>{conversation.other_name || 'Part-Timers user'} · {conversation.job_title}</h3>
    <p>Chat opens only after a hire is confirmed. Do not share phone
      numbers or email addresses here.</p>
    {nextCursor && (
      <button disabled={busy} onClick={loadOlder}>
        {busy ? 'Loading…' : 'Load older messages'}</button>)}
    <LoadState state={page}
      empty={messages.length ? null : 'No messages yet. Say hello to get started.'}>
      {() => (
        <div aria-live="polite">
          {messages.map((m) => (
            <div className="card" key={m.id}
              style={m.mine ? { marginLeft: 'auto', maxWidth: '85%' } : { maxWidth: '85%' }}>
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{m.body}</p>
              <small>{m.mine ? 'You' : (conversation.other_name || 'Them')}
                {' · '}{whenLabel(m.created_at)}
                {m.mine ? (m.read_at ? ' · Read' : ' · Sent') : ''}</small>
            </div>))}
        </div>)}
    </LoadState>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={send}>
      <label>Message
        <textarea value={draft} maxLength={2000} rows={3}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a message…" />
      </label>
      <button className="cta" disabled={busy || !draft.trim()}>
        {busy ? 'Sending…' : 'Send'}</button>
    </form>
  </>);
}

export function Messages({ initialConversation = null }) {
  const list = useLoad(fetchConversations);
  const [open, setOpen] = useState(initialConversation);
  useEffect(() => { if (initialConversation) setOpen(initialConversation); },
    [initialConversation]);
  if (open) {
    return (<>
      <h2>Messages</h2>
      <Thread conversation={open} onBack={() => { setOpen(null); list.reload(); }}
        onRead={() => list.reload()} />
    </>);
  }
  return (<>
    <h2>Messages</h2>
    <p>Conversations open after a worker accepts an offer. Your phone
      number stays private in chat.</p>
    <LoadState state={list}
      empty="No conversations yet. When a hire is confirmed, you can message here.">
      {(conversations) => conversations.map((c) => (
        <article className="card" key={c.id}>
          <h3>{c.other_name || 'Part-Timers user'}
            {c.unread_count > 0 ? ` (${c.unread_count} unread)` : ''}</h3>
          <p>{c.job_title} · {c.application_status === 'completed'
            ? 'Work completed' : 'Hired'}</p>
          {c.last_message
            ? <p>{c.last_message.body}<br />
                <small>{whenLabel(c.last_message.created_at)}</small></p>
            : <p>No messages yet.</p>}
          <button className="cta" onClick={() => setOpen(c)}>Open chat</button>
        </article>))}
    </LoadState>
  </>);
}

/** Opens (or creates) the hired-pair conversation, then shows the thread. */
export function MessageButton({ applicationId, onOpen }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true); setError('');
    try { onOpen(await openConversation(applicationId)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (<>
    <button disabled={busy} onClick={open}>{busy ? 'Opening…' : 'Message'}</button>
    {error && <span role="alert"> {error}</span>}
  </>);
}

export function Earnings() {
  const first = useLoad(() => fetchEarnings());
  const [more, setMore] = useState([]);
  const [cursor, setCursor] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const data = first.data;
  const items = [...(data?.history?.items ?? []), ...more];
  const nextCursor = cursor === undefined ? data?.history?.next_cursor : cursor;

  async function loadMore() {
    if (!nextCursor || busy) return;
    setBusy(true); setError('');
    try {
      const page = await fetchEarnings(nextCursor);
      setMore((prev) => [...prev, ...(page.history?.items ?? [])]);
      setCursor(page.history?.next_cursor ?? null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (<>
    <h2>Earnings</h2>
    <p>Expected earnings from completed jobs. Payouts are coming soon —
      nothing here has been paid through Part-Timers yet, and no fee is
      promised or deducted.</p>
    <LoadState state={first}>
      {(earnings) => (<>
        <div className="grid" aria-label="Earnings summary">
          <div className="card"><strong>
            {rupeesLabel(earnings.summary?.expected_total_paise)}</strong>
            <br />Expected total</div>
          <div className="card"><strong>
            {earnings.summary?.completed_jobs ?? 0}</strong>
            <br />Completed jobs</div>
        </div>
        <h3>Last 12 months</h3>
        <div className="card">
          {(earnings.monthly ?? []).map((m) => (
            <p key={m.month} style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{monthLabel(m.month)}</span>
              <span>{rupeesLabel(m.expected_paise)}
                {m.completed_jobs ? ` · ${m.completed_jobs} job${m.completed_jobs === 1 ? '' : 's'}` : ''}</span>
            </p>))}
        </div>
        <h3>History</h3>
        {!items.length && (
          <div className="card"><p>No completed jobs yet. Completed work
            will appear here with its expected amount.</p></div>)}
        {items.map((item) => (
          <article className="card" key={item.application_id}>
            <h4>{item.job_title}</h4>
            <p><strong>{rupeesLabel(item.expected_amount_paise)}</strong>
              {' '}expected · per {item.pay_period}</p>
            <p>{item.area} · {item.category}
              {item.employer_display_name ? ` · ${item.employer_display_name}` : ''}
              {' · '}{whenLabel(item.completed_at)}</p>
          </article>))}
        {error && <p role="alert">{error}</p>}
        {nextCursor && (
          <button disabled={busy} onClick={loadMore}>
            {busy ? 'Loading…' : 'Load more'}</button>)}
      </>)}
    </LoadState>
  </>);
}
