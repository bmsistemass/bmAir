import React, { useState } from 'react';
import { airports } from '../shared/airports.js';
import { categoryOf, missionCategories, pilotRanks } from '../shared/career.js';
import { distance, type State } from '../shared/model.js';

type Props = { state: State; busy: boolean; act: (action: string, data?: unknown) => Promise<boolean>; goToFlight: () => void };
export function CareerPanel({ state, busy, act, goToFlight }: Props) {
    const career = state.career;
    const [base, setBase] = useState('SBFZ'), [destination, setDestination] = useState('');
    if (!career) return <section className="card"><p>Reinicie o BM Air atualizado para ativar os recursos da carreira.</p></section>;
    const location = airports.find(a => a.code === career.locationAirportCode);
    const home = airports.find(a => a.code === career.baseAirportCode);
    const occupied = state.boarding.manifest?.status === 'boarded' || state.boarding.manifest?.status === 'removal_pending';
    const blocked = busy || !!state.active || occupied;
    const progress = career.nextLevelXp === null ? 100 : Math.min(100, (career.xp - career.levelStartXp) / (career.nextLevelXp - career.levelStartXp) * 100);
    const destinations = airports.filter(a => a.code !== location?.code && (!location || distance(location, a) <= 450));
    const target = destinations.find(a => a.code === destination)?.code ?? destinations[0]?.code ?? '';
    return <div className="career-content">
        <section className="card career-progress">
            <div className="section-head"><div><span className="eyebrow">SUA PROGRESSÃO</span><h2>Nível {career.level} · {career.rank}</h2></div><span className="badge">{career.xp} XP</span></div>
            <progress value={progress} max="100" aria-label="Progresso para o próximo nível" />
            <p className="muted">{career.nextLevelXp === null ? 'Você atingiu o nível máximo desta etapa.' : `${career.nextLevelXp - career.xp} XP para o próximo nível.`} Missões concluídas anteriormente também contam.</p>
            <div className="career-reputation"><strong>Reputação: {career.reputation}/100</strong><span>Conclusão: +2 · Executivo: +3 · Cancelamento: −3 antes da decolagem, −8 depois.</span></div>
            <p className="muted">Atrasos além dos horários e da tolerância geram multa e perda de XP acumulado, sem XP de conclusão. A espera aeroportuária registrada é descontada. O bônus de encomenda expressa também depende da pontualidade. Contratos já aceitos conservam suas condições anteriores. Reposicionamentos não rendem XP nem reputação.</p>
            <div className="rank-list">{pilotRanks.map(rank => <span key={rank.level} className={career.level >= rank.level ? 'rank unlocked' : 'rank'}>{rank.level} · {rank.name}<small>{rank.xp} XP</small></span>)}</div>
        </section>
        <section className="card">
            <div className="section-head"><h2>Base e aeronave</h2><span className="badge">{home?.code ?? 'DEFINA SUA BASE'}</span></div>
            {home ? <><p>Base: <strong>{home.code} · {home.city}</strong></p><p>Localização registrada: <strong>{location ? `${location.code} · ${location.city}` : 'A confirmar no solo'}</strong></p>
                <p className="muted">{state.active ? `Voo ativo: ${state.active.origin.code} → ${state.active.destination.code}. A localização muda após validar a chegada.` : 'Aceite contratos na localização registrada ou faça um voo de reposicionamento. Após um voo livre, a localização acompanha o simulador ao permanecer 15 segundos parado em um aeroporto da malha, abaixo de dois nós, conectado e sem pausa ou replay. Conclua as missões e sequências e desembarque os passageiros antes.'}</p>
                {!location && <><button className="secondary" disabled={blocked} onClick={() => void act('confirm-location')}>Confirmar localização pelo simulador</button><p className="muted">Pare em um aeroporto da malha, abaixo de dois nós, conectado, sem pausa ou replay. Desembarque antes de confirmar.</p>{state.mode === 'demo' && !state.connection.connected && <button className="text-btn" disabled={busy} onClick={() => void act('connect')}>Preparar telemetria de demonstração</button>}</>}
                <div className="button-row"><label>Destino do reposicionamento<select value={target} disabled={blocked || !location} onChange={e => setDestination(e.target.value)}>{destinations.map(a => <option key={a.code} value={a.code}>{a.code} · {a.city}</option>)}</select></label><button className="secondary" disabled={blocked || !location || !target} onClick={() => void act('reposition', { destination: target }).then(ok => { if (ok) goToFlight(); })}>Preparar reposicionamento</button></div>
                <p className="muted">Sem passageiros, carga ou receita. O voo usa a validação normal de origem, decolagem e chegada, com custo de operação por tempo observado. Máximo de 450 km por trecho.</p>
            </> : <><p>Escolha onde ficará a sede da sua operação. Ao definir a base, os contratos passam a seguir a localização da aeronave.</p>
                <div className="button-row"><label>Aeroporto da base<select value={base} disabled={blocked} onChange={e => setBase(e.target.value)}>{airports.map(a => <option key={a.code} value={a.code}>{a.code} · {a.city}</option>)}</select></label><button className="primary" disabled={blocked} onClick={() => void act('base', { airportCode: base })}>Definir base operacional</button></div>
                <p className="muted">Na carreira existente, a localização inicial considera a última chegada registrada. A escolha da base não transporta a aeronave. Antes de definir uma base, os contratos mantêm o funcionamento anterior.</p>
            </>}
            {(state.active || occupied) && <p className="warning">Conclua a missão e desembarque antes de configurar a operação ou preparar outro voo.</p>}
        </section>
        <section className="card"><h2>Categorias de missão</h2><div className="category-list">{Object.entries(missionCategories).filter(([id]) => id !== 'reposition').map(([id, spec]) => {
            const unlocked = career.unlockedCategories.includes(id as ReturnType<typeof categoryOf>);
            return <div key={id} className={unlocked ? 'category unlocked' : 'category'}><div className="section-head"><strong>{spec.label}</strong><span className="badge">{unlocked ? 'LIBERADA' : `NÍVEL ${spec.level} · REP ${spec.reputation}`}</span></div><p>{spec.description}</p><small>{spec.xp} XP base + distância · {spec.multiplier.toFixed(2)}× da tarifa{ id === 'express_cargo' ? ' + bônus por prazo' : ''}</small></div>;
        })}</div><p className="muted">As categorias liberadas entram nas próximas ofertas compatíveis com a rota e a capacidade da aeronave. Valores e condições ficam fixados no aceite.</p></section>
        {career.recentResults.length > 0 && <section className="card"><h2>Últimos resultados</h2><div className="ledger">{career.recentResults.map(result => <div key={result.missionId}><div><strong>{result.missionId}</strong><small>{result.late ? 'Prazo excedido' : 'Resultado registrado'}{result.lateFineCents!=null&&` · Multa ${(result.lateFineCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}`}</small></div><span>{result.xp>=0?'+':''}{result.xp} XP · {result.reputationDelta >= 0 ? '+' : ''}{result.reputationDelta} reputação</span></div>)}</div></section>}
    </div>;
}
