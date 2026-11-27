import React from 'react';
import { categoryOf, contractAccessError, missionCategories, type CareerView } from '../shared/career.js';
import { money, type Mission, type Settings } from '../shared/model.js';
import { PlannedTimes } from './mission-times.js';

export function Contract({ m, s, career, disabled, accept }: { m: Mission; s: Settings; career?: CareerView; disabled: boolean; accept: () => void }) {
    const category = missionCategories[categoryOf(m)];
    const error = (career ? contractAccessError(m, career) : null) ?? (m.passengers > s.seats - 1 ? 'Assentos insuficientes' : m.totalKg > s.maxTakeoffKg ? 'Peso acima do perfil' : m.cargoKg > s.maxCargoKg ? 'Carga acima do perfil' : null);
    return <section className="card contract"><div className="section-head"><span className="badge">{category.label.toUpperCase()}</span><small>{m.id}</small></div>
        <div className="route"><div><strong>{m.origin.code}</strong><span>{m.origin.city}</span></div><div className="route-line"><span>✈</span></div><div><strong>{m.destination.code}</strong><span>{m.destination.city}</span></div></div>
        <div className="contract-meta"><span>{m.distanceKm.toFixed(0)} km</span><span>{m.passengers ? `${m.passengers} pax` : `${m.cargoKg} kg`}</span><span>~{Math.ceil(m.distanceKm / 200 * 60)} min</span></div>
        <PlannedTimes mission={m}/>
        {m.schedule&&<p className="muted">Tolerância de {m.schedule.graceSeconds/60} min · Embarque antecipado permitido · Horários confirmados no aceite.</p>}
        <p className="load">Transporte: {m.loadKg.toFixed(0)} kg · Peso planejado: {m.totalKg.toFixed(0)} / {s.maxTakeoffKg.toFixed(0)} kg</p>
        {m.terms?.demand&&<p className="muted">Demanda do destino: {m.terms.demand.multiplier.toFixed(2)}× · fator fixado ao aceitar.</p>}
        {m.terms && <p className="muted">+{m.terms.xpReward} XP{m.terms.timeLimitSeconds !== null ? ` · Bônus ${money(m.terms.bonusPayCents)} se voar em até ${Math.floor(m.terms.timeLimitSeconds / 60)} min observados` : ''}</p>}
        {m.schedule&&!!m.terms?.bonusPayCents&&<p className="muted">Bônus de pontualidade: {money(m.terms.bonusPayCents)}, respeitando a tolerância e a espera aeroportuária registrada.</p>}
        {error && <p className="warning">{error}</p>}
        <div className="contract-bottom"><div><small>{m.terms?.bonusPayCents ? 'Receita com bônus de prazo' : 'Receita virtual'}</small><strong>{money(m.payCents)}</strong></div><button className="secondary" disabled={disabled || !!error} onClick={accept}>Aceitar missão</button></div>
    </section>;
}
