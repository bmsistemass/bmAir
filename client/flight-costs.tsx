import React from 'react';
import { money, type Ledger, type Mission } from '../shared/model.js';
import { aircraftCatalog } from '../shared/operations.js';
import { estimateFlightCosts, recordedFlightCosts, rentedFlight } from '../shared/flight-costs.js';
import { estimatedMissionRevenue } from '../shared/revenue.js';

export const flightHours = (seconds: number) => `${(seconds / 3600).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} h`;
export function FlightAircraft({ mission }: { mission: Mission }) {
    if (!mission.fleet) return <>Aeronave não registrada</>;
    return <>{aircraftCatalog[mission.fleet.model].name} · {rentedFlight(mission) ? 'Alugada' : 'Própria'}</>;
}

export function FlightCostPanel({ mission, ledger, estimatedFineCents, estimatedRevenueCents }: {
    mission: Mission; ledger: Ledger[]; estimatedFineCents?: number; estimatedRevenueCents?: number;
}) {
    const settled = mission.status === 'completed' || mission.status === 'cancelled';
    const costs = settled ? recordedFlightCosts(mission, ledger) : estimateFlightCosts(mission, estimatedFineCents);
    const rental = rentedFlight(mission), hours = flightHours(mission.runtime.airSeconds);
    const minimumCents = settled ? -ledger.filter(entry=>entry.missionId===mission.id&&entry.kind==='rental_minimum_share').reduce((sum,entry)=>sum+entry.amountCents,0) : (mission.rentalMinimumDays??[]).reduce((sum,day)=>sum+day.shareCents,0);
    const total = costs?.totalCents ?? mission.costCents;
    const revenue = estimatedRevenueCents ?? estimatedMissionRevenue(mission);
    return <section className="card spaced flight-cost-panel"><div className="section-head"><h2>Custos do voo</h2><span className="badge">{settled ? 'VALORES LANÇADOS' : 'ESTIMATIVA ATUAL'}</span></div>
        <p><strong><FlightAircraft mission={mission}/></strong></p><p>Horas de voo observadas: <strong>{hours}</strong>. Cálculo proporcional aos segundos registrados nesta missão.</p>
        {costs ? <div className="table-wrap"><table><thead><tr><th>Componente</th><th>Tarifa contratada</th><th>Custo</th></tr></thead><tbody>
            <tr><td>Operação do voo</td><td>{money((mission.rules?.hourlyCost ?? 0) * 100)}/h × {hours}</td><td>{money(costs.operationCents)}</td></tr>
            <tr><td>Aeronave · aluguel</td><td>{rental ? `${money(mission.fleet?.rentalHourlyCents ?? 0)}/h × ${hours}` : 'Aeronave própria'}</td><td>{money(costs.rentalCents-minimumCents)}</td></tr>
            {(mission.fleet?.rentalMinimumDailyHours??0)>0&&<tr><td>Complemento do mínimo diário · rateio</td><td>{mission.fleet!.rentalMinimumDailyHours} h/dia de reserva · horas voadas já abatidas</td><td>{money(minimumCents)}</td></tr>}
            <tr><td>Multa por atraso</td><td>Conforme pontualidade</td><td>{money(costs.lateFineCents)}</td></tr>
            {costs.otherCents !== 0 && <tr><td>Outros custos registrados</td><td>Histórico do voo</td><td>{money(costs.otherCents)}</td></tr>}
        </tbody></table></div> : <p className="muted">Detalhamento indisponível para este registro anterior. O total original foi preservado.</p>}
        <dl className="flight-cost-totals"><div><dt>Custo total do voo</dt><dd>{money(total)}</dd></div><div><dt>{settled ? 'Resultado do voo' : 'Lucro estimado'}</dt><dd>{money(revenue - total)}</dd></div></dl>
        {(mission.rentalMinimumDays??[]).map(day=><p className="muted" key={day.key}>Dia {day.day.slice(5).split('-').reverse().join('/')} do jogo: mínimo {money(day.minimumCents)}, complemento dividido entre {day.flights} voo(s). Parcela deste voo: {money(day.shareCents)}. O rateio é atualizado ao finalizar mais voos nesse dia.</p>)}
        {rental && <p className="muted">O aluguel por hora e o complemento do mínimo diário estão incluídos no custo total e no resultado do voo. As horas voadas consomem o mínimo, sem somar uma diária fixa à hora de voo. A taxa inicial foi cobrada ao contratar a aeronave e não é cobrada novamente neste voo.</p>}
    </section>;
}

export function FlightExpense({ mission, ledger }: { mission: Mission; ledger: Ledger[] }) {
    const settled = mission.status === 'completed' || mission.status === 'cancelled';
    const costs = settled ? recordedFlightCosts(mission, ledger) : null;
    return <><strong>{money(mission.costCents)}</strong>{costs && <><small>Operação: {money(costs.operationCents)}</small><small>Aeronave (aluguel): {money(costs.rentalCents)}</small>{(mission.rentalMinimumDays??[]).length>0&&<small>Inclui complemento mínimo diário rateado</small>}{costs.lateFineCents > 0 && <small>Multa: {money(costs.lateFineCents)}</small>}{costs.otherCents !== 0 && <small>Outros: {money(costs.otherCents)}</small>}</>}{!settled && rentedFlight(mission) && <small>Aluguel contratado: {money(mission.fleet?.rentalHourlyCents ?? 0)}/h</small>}</>;
}
