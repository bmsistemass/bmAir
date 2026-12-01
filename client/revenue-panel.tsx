import React from 'react';
import { money, type Mission } from '../shared/model.js';
import { estimatedMissionRevenue } from '../shared/revenue.js';

export function RevenueDetails({mission,compact=false,late=false}:{mission:Mission;compact?:boolean;late?:boolean}) {
    const pricing=mission.terms?.pricing;
    if(!pricing)return compact?null:<p className="muted">Receita de contrato anterior, preservada conforme o aceite.</p>;
    const hourly=pricing.mode==='hourly';
    const details=pricing.mode==='passengers'?<><p>Passagens: <strong>{money(pricing.passengerCents)}</strong> · Bagagens ({pricing.baggageKg} kg): <strong>{money(pricing.baggageCents)}</strong>.</p><p className="muted">Somente passagens e bagagens. Não soma cobrança por hora, distância ou parcela fixa ao cliente.</p></>
        :hourly?<><p>Sem passageiros · Hora de voo: <strong>{money(pricing.hourlyRateCents)}/h</strong>.</p><p className="muted">{mission.status==='available'||!mission.runtime.started?`Oferta estimada para ${(pricing.estimatedFlightSeconds/3600).toLocaleString('pt-BR',{maximumFractionDigits:2})} h de voo.`:'Receita proporcional às horas observadas desta missão.'} A tarifa fica fixada no aceite; o valor final usa o tempo efetivamente registrado.</p></>
        :pricing.mode==='reposition'?<p>Reposicionamento sem receita.</p>:<p>Contrato de carga: parcela fixa {money(pricing.fixedCents)} + distância {money(pricing.distanceCents)} + carga {money(pricing.cargoCents)}.</p>;
    const factor=pricing.multiplier!==1&&<p className="muted">Composição antes do fator de categoria e demanda: {pricing.multiplier.toLocaleString('pt-BR',{maximumFractionDigits:4})}×, fixado no aceite.</p>;
    if(compact)return <div className="revenue-details">{details}{factor}</div>;
    return <section className="card spaced"><div className="section-head"><h2>Receita do voo</h2><span className="badge">{pricing.mode==='passengers'?'PASSAGENS E BAGAGENS':hourly?'HORA SEM PASSAGEIROS':pricing.mode==='cargo'?'CONTRATO DE CARGA':'SEM RECEITA'}</span></div>{details}{factor}<p>{mission.status==='completed'?'Receita recebida':mission.status==='cancelled'?'Receita no cancelamento':'Receita estimada'}: <strong>{money(estimatedMissionRevenue(mission,late))}</strong>.</p><p className="muted">Operação e aluguel são despesas da aeronave, apresentadas separadamente em Custos do voo.</p></section>;
}
