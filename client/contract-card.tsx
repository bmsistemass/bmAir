import { passengerCapacity } from '../shared/passengers.js';
import React from 'react';
import { categoryOf, contractAccessError, missionCategories, type CareerView } from '../shared/career.js';
import { money, type Mission, type Settings } from '../shared/model.js';
import { PlannedTimes, FlightTimestamp } from './mission-times.js';
import { offerExpired, offerTime } from '../shared/contract-market.js';
import { RevenueDetails } from './revenue-panel.js';

export function Contract({ m, s, career, disabled, accept, now }: { m: Mission; s: Settings; career?: CareerView; disabled: boolean; accept: () => void; now?: number | null }) {
    const category = missionCategories[categoryOf(m)];
    const expired = m.status==='expired'||(now!=null&&offerExpired(m,now));
    const error = expired ? 'Oferta expirada. Escolha uma das novas missões.' : (career ? contractAccessError(m, career) : null) ?? (m.passengers > passengerCapacity(s.seats) ? 'Assentos insuficientes' : m.totalKg > s.maxTakeoffKg ? 'Peso acima do perfil' : m.cargoKg > s.maxCargoKg ? 'Carga acima do perfil' : null);
    const remaining = m.offer&&now!=null ? Math.max(0, Math.ceil((m.offer.expiresAt-offerTime(m,now))/60000)) : null;
    return <section className="card contract"><div className="section-head"><span className="badge">{category.label.toUpperCase()}</span><small>{m.id}</small></div>
        <div className="route"><div><strong>{m.origin.code}</strong><span>{m.origin.city}</span></div><div className="route-line"><span>✈</span></div><div><strong>{m.destination.code}</strong><span>{m.destination.city}</span></div></div>
        <div className="contract-meta"><span>{m.distanceKm.toFixed(0)} km</span><span>{m.passengers ? `${m.passengers} pax` : `${m.cargoKg} kg`}</span><span>~{Math.ceil(m.distanceKm / 200 * 60)} min</span></div>
        <PlannedTimes mission={m}/>
        {m.offer&&<div className="notice"><div><small>Aceitar até</small></div><strong><FlightTimestamp at={m.offer.expiresAt} basis={m.offer.timeBasis}/></strong>{remaining!==null&&<div>{remaining>0?`${remaining} min restantes`:'Prazo encerrado'}</div>}</div>}
        {m.schedule&&<p className="muted">Tolerância de {m.schedule.graceSeconds/60} min · Embarque antecipado permitido · {m.offer?'Programação fixa desta oferta.':'Horários confirmados no aceite.'}</p>}
        <p className="load">Transporte: {m.loadKg.toFixed(0)} kg · Peso planejado: {m.totalKg.toFixed(0)} / {s.maxTakeoffKg.toFixed(0)} kg</p>
        <RevenueDetails mission={m} compact/>
        {m.terms?.demand&&<p className="muted">Demanda do destino: {m.terms.demand.multiplier.toFixed(2)}× · fator fixado ao aceitar.</p>}
        {m.terms && <p className="muted">+{m.terms.xpReward} XP{m.terms.timeLimitSeconds !== null ? ` · Bônus ${money(m.terms.bonusPayCents)} se voar em até ${Math.floor(m.terms.timeLimitSeconds / 60)} min observados` : ''}</p>}
        {m.schedule&&!!m.terms?.bonusPayCents&&<p className="muted">Bônus de pontualidade: {money(m.terms.bonusPayCents)}, respeitando a tolerância e a espera aeroportuária registrada.</p>}
        {error && <p className="warning">{error}</p>}
        <div className="contract-bottom"><div><small>{m.terms?.pricing?.mode==='hourly'?'Receita estimada por horas':m.terms?.bonusPayCents ? 'Receita com bônus de prazo' : 'Receita virtual'}</small><strong>{money(m.payCents)}</strong></div><button className="secondary" disabled={disabled || !!error} onClick={accept}>Aceitar missão</button></div>
    </section>;
}
