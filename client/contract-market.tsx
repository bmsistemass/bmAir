import React from 'react';
import type { State } from '../shared/model.js';
import { offerExpiryLabels } from '../shared/contract-market.js';
import { FlightTimestamp } from './mission-times.js';

export function ContractMarketPanel({ state, busy, act }: { state: State; busy: boolean; act: (action: string) => Promise<boolean> }) {
    const ready = state.mode!=='career'||(state.simulatorNow!=null&&state.telemetry?.replay!==true);
    const expired = state.missions.filter(m=>m.status==='expired').reverse();
    return <section className="card">
        <div className="section-head"><h2>Ofertas em renovação</h2><button className="secondary" disabled={busy||!ready} onClick={()=>void act('contracts-refresh')}>Renovar ofertas</button></div>
        <p>Novas missões são geradas automaticamente para manter até 12 ofertas. Cada oferta vence pelo prazo de aceite ou ao alcançar a saída prevista, o que ocorrer primeiro.</p>
        <p className="muted">Prazos máximos: expressa 45 min, executivo 60 min, táxi aéreo 90 min, carga leve e panorâmico 120 min, abastecimento 180 min. A carreira usa a hora do X-Plane; Demo usa seu relógio virtual.</p>
        <p className="muted">Renovar substitui agora as ofertas disponíveis. Ofertas vencidas não geram multa. Missões já aceitas seguem suas condições contratadas.</p>
        {!ready&&<p className="warning">Aguardando leitura válida do relógio do X-Plane, fora de replay, para renovar as ofertas.</p>}
        {state.contractMarket?.error&&<p className="warning" role="status">Não foi possível renovar: {state.contractMarket.error}. O BM Air tentará novamente automaticamente.</p>}
        {expired.length>0&&<details><summary>Ofertas encerradas ({expired.length})</summary><div className="table-wrap"><table><thead><tr><th>Oferta</th><th>Rota</th><th>Encerramento</th><th>Motivo</th></tr></thead><tbody>{expired.slice(0,8).map(m=><tr key={m.id}><td>{m.id}</td><td>{m.origin.code} → {m.destination.code}</td><td><FlightTimestamp at={m.offer?.expiredAt} basis={m.offer?.timeBasis}/></td><td>{m.offer?.expiryReason?offerExpiryLabels[m.offer.expiryReason]:'Prazo encerrado'}</td></tr>)}</tbody></table></div><p className="muted">Últimas oito ofertas encerradas. Elas ficam fora do histórico dos seus voos.</p></details>}
    </section>;
}
