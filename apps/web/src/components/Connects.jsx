import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createConnect, exchangeCoins, fetchClients, fetchCoinPlans,
  fetchMyConnects, purchaseCoins, redeemReferralCode, setConnectStatus,
} from '../api.js';

/**
 * Connects + referral coins.
 *
 * One component, two completely different surfaces, chosen by `mode`:
 *  - worker: balance, own referral code, redeem a code, exchange coins,
 *    browse clients and send them a Connect, track sent Connects.
 *  - client: incoming Connects from workers, accept / decline them.
 *    (No referral/coin/client-browsing UI in client mode.)
 *
 * API (all under /api/v1, see api.js):
 *   GET    /me/connects            balance + coins + referral code + lists
 *   POST   /me/referral/redeem     { code }
 *   POST   /me/coins/exchange      { coins }
 *   GET    /clients                clients a worker can connect with
 *   POST   /connects               { client_id }
 *   PATCH  /connects/:id           { status }  accepted | declined | cancelled
 *
 * Response field names are normalised defensively (aliases below) because
 * this slice is built against the endpoint contract, not a live payload.
 * Nothing here invents a coin rate, a Connect cost or a fee: figures are
 * only shown when the API returns them.
 */

const num = (...values) => {
  for (const v of values) {
    if (v != null && v !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
};
const str = (...values) => {
  for (const v of values) if (typeof v === 'string' && v.trim()) return v.trim();
  return '';
};
const list = (...values) => values.find(Array.isArray) ?? [];

export function normalizeConnectsSummary(raw, mode = 'worker') {
  const d = raw?.data ?? raw ?? {};
  if (Array.isArray(d)) {
    return {
      balance: null, coins: null, referralCode: '', connectCost: null,
      coinsPerConnect: null,
      incoming: mode === 'client' ? d : [], outgoing: mode === 'client' ? [] : d,
    };
  }
  const connects = list(d.connects, d.items);
  const byDirection = (dir) => connects.filter(
    (c) => str(c.direction, c.type).toLowerCase() === dir);
  return {
    balance: num(d.balance, d.connects_balance, d.available_connects,
      d.available, d.connect_balance, d.wallet?.connects),
    coins: num(d.coins, d.coin_balance, d.coins_balance, d.referral_coins,
      d.wallet?.coins),
    referralCode: str(d.referral_code, d.my_referral_code, d.code,
      d.referral?.code),
    connectCost: num(d.connect_cost, d.cost_per_connect, d.price_per_connect),
    coinsPerConnect: num(d.coins_per_connect, d.exchange_rate,
      d.coin_exchange_rate),
    // An unsplit `connects` list (no direction field) is shown on the
    // side this mode acts on: incoming for clients, sent for workers.
    incoming: list(d.incoming, d.received, d.incoming_connects,
      byDirection('incoming').length ? byDirection('incoming')
        : mode === 'client' && connects.length ? connects : undefined),
    outgoing: list(d.outgoing, d.sent, d.outgoing_connects,
      byDirection('outgoing').length ? byDirection('outgoing')
        : mode !== 'client' && connects.length ? connects : undefined),
  };
}

export const clientIdOf = (c) => c?.id ?? c?.client_id ?? c?.user_id;
export const clientNameOf = (c) => str(
  c?.business_name, c?.display_name, c?.name, c?.client_name, 'Client');

const connectStatusLabel = (status) => ({
  pending: 'Pending', accepted: 'Accepted', declined: 'Declined',
  rejected: 'Declined', cancelled: 'Cancelled', canceled: 'Cancelled',
  withdrawn: 'Withdrawn', expired: 'Expired',
}[String(status ?? '').toLowerCase()] ?? (status || 'Pending'));

const isPending = (c) => ['pending', ''].includes(
  String(c?.status ?? '').toLowerCase());
const isAccepted = (c) => String(c?.status ?? '').toLowerCase() === 'accepted';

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
  return { ...state, reload: load };
}

function LoadState({ state, children }) {
  if (state.status === 'loading') return <div className="card" role="status">Loading…</div>;
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p>
      <button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p>{state.error}</p>
      <button onClick={state.reload}>Retry</button></div>);
  return children(state.data);
}

function ContactLinks({ phone }) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^0-9]/g, '');
  return (<span>
    <a href={`tel:${phone}`}>Call {phone}</a>{' · '}
    <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">WhatsApp</a>
  </span>);
}

function ConnectRow({ connect, side, busy, onStatus }) {
  const name = side === 'incoming'
    ? str(connect.worker_name, connect.display_name, connect.name, 'Worker')
    : str(connect.client_name, connect.business_name, connect.display_name,
      connect.name, 'Client');
  const meta = [str(connect.area, connect.worker_area, connect.client_area),
    str(connect.category, connect.skill, connect.trade)].filter(Boolean).join(' · ');
  const phone = str(connect.contact_phone, connect.phone);
  return (
    <article className="card">
      <h3>{name}</h3>
      {meta && <p>{meta}</p>}
      {connect.message && <p>{connect.message}</p>}
      <p>Status: <strong>{connectStatusLabel(connect.status)}</strong></p>
      {isAccepted(connect) && (phone
        ? <ContactLinks phone={phone} />
        : <p>Connected. Contact details appear here once they are shared.</p>)}
      {side === 'incoming' && isPending(connect) && (<>
        <button className="cta" disabled={busy === connect.id}
          onClick={() => onStatus(connect, 'accepted')}>
          {busy === connect.id ? 'Working…' : 'Accept'}
        </button>{' '}
        <button disabled={busy === connect.id}
          onClick={() => onStatus(connect, 'declined')}>Decline</button>
      </>)}
      {side === 'outgoing' && isPending(connect) && (
        <button disabled={busy === connect.id}
          onClick={() => onStatus(connect, 'cancelled')}>
          {busy === connect.id ? 'Cancelling…' : 'Cancel Connect'}
        </button>)}
    </article>
  );
}

function ReferralCoins({ summary, onChanged, setNotice }) {
  const [code, setCode] = useState('');
  const [coins, setCoins] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function redeem(e) {
    e.preventDefault();
    if (!code.trim()) return setError('Enter the referral code you received.');
    setBusy('redeem'); setError('');
    try {
      const res = await redeemReferralCode(code);
      setCode('');
      setNotice(str(res?.message) || 'Referral code redeemed. Your balance is updated below.');
      onChanged();
    } catch (err) { setError(err.message); }
    finally { setBusy(''); }
  }

  async function exchange(e) {
    e.preventDefault();
    const amount = Number(coins);
    if (!Number.isInteger(amount) || amount <= 0) {
      return setError('Enter a whole number of coins to exchange.');
    }
    if (summary.coins != null && amount > summary.coins) {
      return setError(`You have ${summary.coins} coin${summary.coins === 1 ? '' : 's'} — enter ${summary.coins} or less.`);
    }
    setBusy('exchange'); setError('');
    try {
      const res = await exchangeCoins(amount);
      setCoins('');
      setNotice(str(res?.message) || 'Coins exchanged for Connects. Your balance is updated below.');
      onChanged();
    } catch (err) { setError(err.message); }
    finally { setBusy(''); }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(summary.referralCode);
      setNotice('Referral code copied. Share it with friends who want work.');
    } catch { setNotice(`Your referral code is ${summary.referralCode}`); }
  }

  return (<>
    <div className="grid" aria-label="Connects balance">
      <div className="card">
        <strong>{summary.balance ?? '—'}</strong><br />Connects available
        {summary.connectCost != null && (
          <><br />Sending a Connect uses {summary.connectCost}</>)}
      </div>
      <div className="card">
        <strong>{summary.coins ?? '—'}</strong><br />Referral coins
        {summary.coinsPerConnect != null && (
          <><br />{summary.coinsPerConnect} coins = 1 Connect</>)}
      </div>
      {summary.referralCode && (
        <div className="card">
          <strong>{summary.referralCode}</strong><br />Your referral code<br />
          <button onClick={copyCode}>Copy code</button>
        </div>)}
    </div>
    {error && <div className="card" role="alert">{error}</div>}
    <form className="card" onSubmit={redeem}>
      <h3>Redeem a referral code</h3>
      <p>Got a code from a friend? Redeem it here to earn coins.</p>
      <label>Referral code
        <input value={code} onChange={(e) => setCode(e.target.value)}
          placeholder="e.g. PT-XXXXXX" autoComplete="off" /></label>
      <button className="cta" disabled={busy === 'redeem'}>
        {busy === 'redeem' ? 'Redeeming…' : 'Redeem code'}</button>
    </form>
    <form className="card" onSubmit={exchange}>
      <h3>Exchange coins for Connects</h3>
      <p>Turn referral coins into Connects you can send to clients.
        {summary.coinsPerConnect == null
          && ' The exchange rate is applied by the server when you confirm.'}</p>
      <label>Coins to exchange
        <input type="number" min="1" step="1" inputMode="numeric" value={coins}
          onChange={(e) => setCoins(e.target.value)} placeholder="100" /></label>
      <button className="cta" disabled={busy === 'exchange'}>
        {busy === 'exchange' ? 'Exchanging…' : 'Exchange coins'}</button>
    </form>
  </>);
}

export function parseCoinPlans(raw) {
  const d = raw?.data ?? raw ?? {};
  return {
    plans: list(d.plans),
    purchaseEnabled: Boolean(d.purchase_enabled),
    provider: str(d.provider),
  };
}

const rupees = (paise) => {
  const v = Number(paise) / 100;
  return Number.isInteger(v) ? `₹${v}` : `₹${v.toFixed(2)}`;
};

/**
 * Buy coins. Plans and prices come from the API. When purchases are
 * not set up yet the Buy buttons stay disabled with an honest note —
 * no fake checkout, and coins are only ever credited by the server
 * after a confirmed payment.
 */
function CoinPlans({ setNotice }) {
  const plansState = useLoad(fetchCoinPlans);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function buy(plan) {
    setBusy(plan.id); setError('');
    try {
      const res = await purchaseCoins(plan.id);
      setNotice(str(res?.message)
        || 'Order created. Complete payment with the provider — '
          + 'coins are added only after payment is confirmed.');
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  return (<>
    <h2>Buy coins</h2>
    <p>Top up coins, then exchange them for Connects
      (10 coins = 1 Connect). Coins are in-app credits and cannot be
      withdrawn as cash.</p>
    {error && <div className="card" role="alert">{error}</div>}
    <LoadState state={plansState}>
      {(raw) => {
        const { plans, purchaseEnabled } = parseCoinPlans(raw);
        if (!plans.length) return (
          <div className="card"><p>No coin plans right now.</p></div>);
        return (<>
          {!purchaseEnabled && (
            <div className="card" role="status">
              Coin purchases are coming soon — payments are not set up
              yet. You can still earn coins by referring friends above.
            </div>)}
          <div className="grid" aria-label="Coin plans">
            {plans.map((plan) => (
              <article className="card" key={plan.id}>
                <h3>{plan.name}{plan.popular ? ' · Popular' : ''}</h3>
                <p><strong>{plan.total_coins} coins</strong>
                  {plan.bonus_coins > 0
                    && <> ({plan.coins} + {plan.bonus_coins} bonus)</>}</p>
                <p>Enough for {plan.connects_value} Connects</p>
                <p><strong>{rupees(plan.price_paise)}</strong></p>
                <button className="cta"
                  disabled={!purchaseEnabled || busy === plan.id}
                  onClick={() => buy(plan)}>
                  {busy === plan.id ? 'Starting…'
                    : purchaseEnabled ? `Buy ${plan.name}`
                      : 'Coming soon'}
                </button>
              </article>))}
          </div>
        </>);
      }}
    </LoadState>
  </>);
}

function BrowseClients({ outgoing, onChanged, setNotice }) {
  const clients = useLoad(fetchClients);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const liveByClient = new Map(outgoing
    .filter((c) => isPending(c) || isAccepted(c))
    .map((c) => [String(c.client_id ?? c.to_user_id ?? ''), c]));

  async function connect(client) {
    const id = clientIdOf(client);
    setBusy(String(id)); setError('');
    try {
      await createConnect(id);
      setNotice(`Connect sent to ${clientNameOf(client)}. They can accept or decline it.`);
      onChanged();
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  return (<>
    <h2>Clients you can connect with</h2>
    <p>Send a Connect to introduce yourself to a client directly, even
      before they post a job. They choose whether to accept.</p>
    {error && <div className="card" role="alert">{error}</div>}
    <label>Search clients
      <input value={query} onChange={(e) => setQuery(e.target.value)}
        placeholder="Name, area or kind of work" /></label>
    <LoadState state={clients}>
      {(all) => {
        const q = query.trim().toLowerCase();
        const shown = (all ?? []).filter((c) => !q || [
          clientNameOf(c), c.area, c.category, c.description,
        ].filter(Boolean).join(' ').toLowerCase().includes(q));
        if (!shown.length) return (
          <div className="card"><p>{q
            ? 'No clients match that search.'
            : 'No clients to connect with yet. Check back soon.'}</p></div>);
        return <div className="grid">{shown.map((c) => {
          const id = clientIdOf(c);
          const existing = liveByClient.get(String(id));
          const meta = [str(c.area), str(c.category, c.industry)]
            .filter(Boolean).join(' · ');
          return (
            <article className="card" key={id}>
              <h3>{clientNameOf(c)}</h3>
              {meta && <p>{meta}</p>}
              {c.description && <p>{c.description}</p>}
              {c.rating != null && <p>Rating: {c.rating}</p>}
              <button className="cta" disabled={busy === String(id) || Boolean(existing)}
                onClick={() => connect(c)}>
                {existing
                  ? `Connect ${connectStatusLabel(existing.status).toLowerCase()}`
                  : busy === String(id) ? 'Sending…' : 'Send Connect'}
              </button>
            </article>);
        })}</div>;
      }}
    </LoadState>
  </>);
}

export default function Connects({ mode = 'worker' }) {
  const summaryState = useLoad(fetchMyConnects);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const isWorker = mode !== 'client';

  async function setStatus(connect, status) {
    setBusy(connect.id); setError(''); setNotice('');
    try {
      await setConnectStatus(connect.id, status);
      setNotice(status === 'accepted'
        ? 'Connect accepted. You can now contact each other.'
        : status === 'declined' ? 'Connect declined.' : 'Connect cancelled.');
      summaryState.reload();
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  return (
    <section aria-label={isWorker ? 'Connects and referral coins' : 'Incoming Connects'}>
      <h2>{isWorker ? 'Connects & referral coins' : 'Incoming Connects'}</h2>
      <p>{isWorker
        ? 'Connects let you reach clients directly. Earn coins by referring friends, then exchange coins for more Connects.'
        : 'Workers who want to work with you send Connects here. Accept the ones you want to talk to — contact details are shared only after you accept.'}</p>
      {notice && <div className="card" role="status">{notice}</div>}
      {error && <div className="card" role="alert">{error}</div>}
      <LoadState state={summaryState}>
        {(raw) => {
          const summary = normalizeConnectsSummary(raw, mode);
          return (<>
            {isWorker && (
              <ReferralCoins summary={summary} setNotice={setNotice}
                onChanged={summaryState.reload} />)}
            {isWorker && <CoinPlans setNotice={setNotice} />}
            {!isWorker && summary.balance != null && (
              <div className="card"><strong>{summary.balance}</strong> Connects available</div>)}
            {(summary.incoming.length > 0 || !isWorker) && (<>
              <h2>{isWorker ? 'Connects sent to you' : 'Workers who connected with you'}</h2>
              {summary.incoming.length
                ? summary.incoming.map((c) => (
                  <ConnectRow key={c.id} connect={c} side="incoming"
                    busy={busy} onStatus={setStatus} />))
                : <div className="card"><p>No incoming Connects yet. When a worker
                    sends you one, it will appear here for you to accept or decline.</p></div>}
            </>)}
            {isWorker && (
              <BrowseClients outgoing={summary.outgoing} setNotice={setNotice}
                onChanged={summaryState.reload} />)}
            {(summary.outgoing.length > 0 || isWorker) && (<>
              <h2>Connects you sent</h2>
              {summary.outgoing.length
                ? summary.outgoing.map((c) => (
                  <ConnectRow key={c.id} connect={c} side="outgoing"
                    busy={busy} onStatus={setStatus} />))
                : <div className="card"><p>You have not sent any Connects yet.
                    Pick a client above to introduce yourself.</p></div>}
            </>)}
          </>);
        }}
      </LoadState>
    </section>
  );
}
