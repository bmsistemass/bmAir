import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CockpitAction, CockpitRow, CockpitTab, CockpitView } from '../shared/cockpit.js';

export function CockpitPanel() {
    const [view, setView] = useState<CockpitView | null>(null), [offline, setOffline] = useState(false);
    const [error, setError] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [lastSeen, setLastSeen] = useState(0);
    const [tick, setTick] = useState(Date.now()), [target, setTarget] = useState({ tab: 'resumo' as CockpitTab, page: 0 });
    const [confirmation, setConfirmation] = useState<{ action: CockpitAction; value?: string } | null>(null);
    const pending = useRef(false), confirming = useRef(false), polling = useRef(false), revision = useRef(0), mounted = useRef(true);
    const current = useRef(target); current.current = target;
    const validate = (value: CockpitView) => {
        if (value.protocol !== 1 || !Array.isArray(value.rows) || !Array.isArray(value.tabs)) throw Error('Atualize e reinicie o servidor BM Air para usar o painel.');
        return value;
    };
    const refresh = useCallback(async () => {
        if (pending.current || confirming.current || polling.current || document.hidden) return;
        polling.current = true;
        const version = revision.current, params = new URLSearchParams({ tab: current.current.tab, page: String(current.current.page) });
        try {
            const response = await fetch(`/api/career/cockpit?${params}`, { signal: AbortSignal.timeout(1800), cache: 'no-store' });
            const result = await response.json();
            if (!response.ok) throw Error(result.error ?? 'Não foi possível ler o painel.');
            const next = validate(result);
            if (mounted.current && revision.current === version && !pending.current && !confirming.current) {
                setView(next); setLastSeen(Date.now()); setOffline(false); setLoading(false);
            }
        } catch (e) {
            if (mounted.current && revision.current === version && !pending.current) {
                setOffline(true); setLoading(false);
                if (e instanceof Error && !/timeout|abort|fetch/i.test(e.message)) setError(e.message);
            }
        } finally { polling.current = false; }
    }, []);
    useEffect(() => {
        mounted.current = true;
        const timer = setInterval(() => { setTick(Date.now()); void refresh(); }, 1000);
        return () => { mounted.current = false; revision.current++; clearInterval(timer); };
    }, [refresh]);
    useEffect(() => { revision.current++; setLoading(true); void refresh(); }, [target, refresh]);
    const stale = offline || (!!view && tick - lastSeen > 5000);
    function navigate(tab: CockpitTab, page = 0) {
        if (pending.current) return;
        revision.current++; confirming.current = false; setConfirmation(null); setError(''); setLoading(true); setTarget({ tab, page });
    }
    async function execute(action: CockpitAction, value?: string) {
        if (pending.current || !action.enabled) return;
        pending.current = true; confirming.current = false; revision.current++;
        setConfirmation(null); setBusy(true); setError('');
        try {
            const response = await fetch('/api/career/cockpit-action', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: action.token, ...(value !== undefined ? { value } : {}) }), signal: AbortSignal.timeout(5000),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error ?? 'A operação foi recusada.');
            const next = validate(result);
            if (!mounted.current) return;
            current.current = { tab: next.tab, page: next.page };
            setTarget(old => old.tab === next.tab && old.page === next.page ? old : current.current);
            setView(next); setLastSeen(Date.now()); setOffline(false); setLoading(false);
        } catch (e) {
            if (!mounted.current) return;
            setError(e instanceof Error && !/timeout|abort|fetch/i.test(e.message) ? e.message :
                'Sem confirmação do servidor. Confira o estado atualizado antes de tentar novamente; o comando não será reenviado automaticamente.');
        } finally {
            pending.current = false;
            if (mounted.current) { setBusy(false); void refresh(); }
        }
    }
    function choose(action: CockpitAction, value?: string) {
        if (stale || loading || !view || pending.current || !action.enabled) return;
        if (action.confirm) { confirming.current = true; revision.current++; setConfirmation({ action, value }); }
        else void execute(action, value);
    }
    return <div className="cockpit-shell">
        <header className="cockpit-header"><div><span className="eyebrow">BM AIR / CENTRAL DE MISSÕES</span><strong>{view?.summary ?? 'Conectando à sua operação…'}</strong></div>
            <a className="secondary" href="/?cockpit=full">Interface completa ↗</a></header>
        <div className="cockpit-status"><span className={`dot ${!stale ? 'online' : ''}`} /><span>{stale ? 'Servidor BM Air indisponível ou sem atualização' : view?.connection}</span>
            <button className="text-btn" disabled={busy || !!confirmation} onClick={() => void refresh()}>Atualizar</button></div>
        <nav className="cockpit-tabs" aria-label="Áreas do BM Air">{(view?.tabs ?? [
            { id: 'resumo' as CockpitTab, label: 'Resumo' }, { id: 'contratos' as CockpitTab, label: 'Contratos' }, { id: 'voo' as CockpitTab, label: 'Meu voo' },
        ]).map(tab => <button key={tab.id} disabled={busy} aria-current={target.tab === tab.id ? 'page' : undefined} onClick={() => navigate(tab.id)}>{tab.label}</button>)}</nav>
        <main className="cockpit-main" aria-busy={busy}>
            {error && <div className="cockpit-message warning" role="alert">{error}<button className="text-btn" onClick={() => setError('')}>Fechar aviso</button></div>}
            {stale && <div className="cockpit-message" role="status">Mantenha o servidor BM Air ligado neste computador. Se acabou de atualizá-lo, reinicie o servidor e use “Atualizar”. Navegador e tablet não precisam ficar abertos.</div>}
            {!view ? <div className="cockpit-empty">Aguardando o painel de missões…</div> : <>
                <div className="cockpit-page"><strong>{view.tabs.find(t => t.id === view.tab)?.label}</strong><span>{loading ? 'Carregando…' : `${view.total} itens · Página ${view.page + 1} de ${view.pages}`}</span></div>
                <div className="cockpit-rows">{view.rows.map(row => <CockpitCard key={row.id} row={row} disabled={busy || stale || loading || !!confirmation} choose={choose} />)}</div>
                <div className="cockpit-pagination"><button className="secondary" disabled={busy || view.page === 0} onClick={() => navigate(view.tab, view.page - 1)}>← Anterior</button><span>{view.page + 1} / {view.pages}</span>
                    <button className="secondary" disabled={busy || view.page + 1 >= view.pages} onClick={() => navigate(view.tab, view.page + 1)}>Próxima →</button></div>
            </>}
        </main>
        <footer className="cockpit-footer">Carreira compartilhada com navegador e tablet<span>{busy ? 'Processando…' : 'Atualização automática · Moeda virtual'}</span></footer>
        {confirmation && <div className="cockpit-modal-backdrop"><section className="cockpit-modal" role="alertdialog" aria-modal="true" aria-labelledby="cockpit-confirm-title">
            <h2 id="cockpit-confirm-title">Confirmar operação</h2><p>{confirmation.action.confirm}</p>{confirmation.value !== undefined && <p>Novo valor: <strong>{confirmation.value}</strong></p>}
            <div className="button-row"><button className="secondary" autoFocus onClick={() => { confirming.current = false; setConfirmation(null); void refresh(); }}>Voltar</button>
                <button className="primary" disabled={busy} onClick={() => void execute(confirmation.action, confirmation.value)}>Confirmar</button></div>
        </section></div>}
    </div>;
}
function CockpitCard({ row, disabled, choose }: { row: CockpitRow; disabled: boolean; choose: (action: CockpitAction, value?: string) => void }) {
    const [draft, setDraft] = useState(row.field?.value ?? ''), [dirty, setDirty] = useState(false);
    useEffect(() => {
        const committed = row.field?.value ?? '';
        if (!dirty || draft.trim().replace(',', '.') === committed) { setDraft(committed); setDirty(false); }
    }, [row.field?.value, dirty, draft]);
    return <section className="cockpit-card"><h2>{row.title}</h2><div className="cockpit-lines">{row.lines.map((line, index) => <p key={index}>{line}</p>)}</div>
        {row.field && <label className="cockpit-field">Valor<input aria-label={row.title} value={draft} maxLength={row.field.maxLength} disabled={disabled} onChange={event => { setDraft(event.target.value); setDirty(true); }} />{dirty && <small>Valor editado · use Salvar para aplicar.</small>}</label>}
        {row.actions.length > 0 && <div className="cockpit-actions">{row.actions.map((action, index) => <button key={index} className={index === 0 ? 'primary' : 'secondary'} disabled={disabled || !action.enabled} onClick={() => choose(action, row.field ? draft : undefined)}>{action.label}</button>)}</div>}
    </section>;
}
