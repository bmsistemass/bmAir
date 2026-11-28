import React, { useState } from 'react';
import { aircraftCatalog, maintenanceDue, maintenancePrice, rentalHourlyPrice } from '../shared/operations.js';
import { money, type Mission, type State } from '../shared/model.js';
import { PlannedTimes,Timetable } from './mission-times.js';

type Props = { state: State; busy: boolean; act: (action: string, data?: unknown) => Promise<boolean>; goToFlight: () => void };
const fleetParked = (state: State) => !state.connection.connected || (state.telemetry?.onGround === true && state.telemetry.speedMps != null && state.telemetry.speedMps * 1.943844492 < 2);
const occupied = (state: State) => state.boarding.manifest?.status === 'boarded' || state.boarding.manifest?.status === 'removal_pending';
export function OperationsPanel(props: Props) {
    const [tab, setTab] = useState<'journeys'|'rentals'|'fleet'|'demand'|'achievements'>('journeys');
    if (!props.state.operations) return <section className="card"><p>Reinicie o BM Air atualizado para ativar a operação completa.</p></section>;
    return <><div className="operations-tabs" aria-label="Áreas da operação">{([['journeys','Conexões'],['rentals','Aluguel de aeronaves'],['fleet','Frota'],['demand','Demanda'],['achievements','Conquistas']] as const).map(([id,label]) => <button key={id} className={tab===id?'secondary selected':'secondary'} onClick={()=>setTab(id)} aria-pressed={tab===id}>{label}</button>)}</div>
        {tab==='journeys'&&<JourneysPanel {...props}/>}{tab==='rentals'&&<div className="career-content"><AircraftMarket {...props} rentalOnly/><button className="secondary" onClick={()=>setTab('fleet')}>Selecionar ou devolver aeronave na frota</button></div>}{tab==='fleet'&&<FleetPanel {...props}/>}{tab==='demand'&&<DemandPanel state={props.state}/>}{tab==='achievements'&&<AchievementsPanel state={props.state}/>}</>;
}
export function JourneysPanel({ state, busy, act, goToFlight }: Props) {
    const active = state.operations.journeys.find(j=>j.status==='active');
    const blocked = busy || !!state.active || occupied(state);
    const eligible = !!state.career.baseAirportCode && !!state.career.locationAirportCode && state.career.level>=2 && state.career.reputation>=45 && (state.mode!=='career'||state.simulatorNow!=null);
    return <div className="career-content">
        <section className="card"><h2>Contratos com conexões</h2><p>Complete dois ou três trechos, com embarque e desembarque em cada parada. Cada etapa paga sua tarifa; concluir a sequência rende mais 15% das tarifas contratadas.</p><p className="muted">Requer base definida, localização confirmada, nível 2 e reputação 45. A aeronave fica reservada até concluir ou cancelar. As tarifas de todas as etapas são fixadas no aceite.</p></section>
        {active&&<section className="card"><div className="section-head"><h2>{active.id} · Em andamento</h2><span className="badge">ETAPA {active.currentLeg+1}/{active.legs.length}</span></div><ol className="journey-legs">{active.legs.map((leg,i)=><li key={leg.id}><strong>{i+1}. {leg.origin.code} → {leg.destination.code}</strong><span>{leg.status==='completed'?'Concluída':i===active.currentLeg?'Etapa atual':'Próxima parada'} · {money(leg.payCents)}</span><PlannedTimes mission={leg}/></li>)}</ol><p>Bônus ao concluir tudo: <strong>{money(active.bonusCents)}</strong></p>
            <div className="button-row">{state.active?<button className="primary" onClick={goToFlight}>Acompanhar etapa atual</button>:<button className="primary" disabled={blocked} onClick={()=>void act('journey-next').then(ok=>{if(ok)goToFlight()})}>Preparar próxima etapa</button>}{!state.active&&<button className="text-btn danger" disabled={busy} onClick={()=>void act('journey-cancel')}>Encerrar sequência sem bônus</button>}</div>{occupied(state)&&<p className="warning">Desembarque os passageiros em Meu voo antes de continuar.</p>}
        </section>}
        {!active&&<div className="contract-grid">{state.operations.journeyOffers.map(offer=><section className="card" key={offer.id}><span className="badge">{offer.airports.length-1} ETAPAS · {offer.type==='passengers'?'PASSAGEIROS':'CARGA'}</span><h3>{offer.airports.map(a=>a.code).join(' → ')}</h3><p>{offer.airports.map(a=>a.city).join(' · ')}</p><Timetable schedule={offer.schedules?.length?{departureAt:offer.schedules[0].departureAt,arrivalAt:offer.schedules.at(-1)!.arrivalAt}:undefined}/><p>{offer.type==='passengers'?`${offer.quantity} passageiro(s)`:`${offer.quantity} kg de carga`} por trecho · Bônus de sequência de 15%</p><button className="primary" disabled={blocked||!eligible} onClick={()=>void act('journey-start',{id:offer.id}).then(ok=>{if(ok)goToFlight()})}>Aceitar sequência</button>{!eligible&&<p className="muted">Defina sua base e cumpra os requisitos de nível e reputação.</p>}</section>)}</div>}
        {state.operations.journeys.filter(j=>j.status!=='active').slice(0,5).map(j=><section className="card" key={j.id}><div className="section-head"><strong>{j.id} · {j.status==='completed'?'Sequência concluída':'Sequência cancelada'}</strong><span>Bônus pago: {money(j.bonusPaidCents)}</span></div><p>{j.legs.map(leg=>leg.origin.code).concat(j.legs.at(-1)!.destination.code).join(' → ')}</p></section>)}
    </div>;
}
export function FleetPanel({ state, busy, act }: Props) {
    const fleet=state.operations.fleet, selected=fleet.aircraft.find(a=>a.id===fleet.activeId)!, journey=state.operations.journeys.some(j=>j.status==='active');
    const blocked=busy||!!state.active||occupied(state), parked=fleetParked(state);
    return <div className="career-content"><section className="card"><h2>Sua frota</h2><p>Seu C172 inicial permanece próprio. Compra, aluguel e manutenção usam o saldo virtual; não instalam aeronaves nem mudam o simulador.</p><p className="muted">Para novas aeronaves, carregue o modelo correspondente no X-Plane. O manifesto suporta até cinco passageiros; o plugin 3D permanece exclusivo do C172.</p>{(blocked||journey)&&<p className="warning">A frota está reservada durante o contrato. Manutenção pode ser feita entre etapas, após desembarcar.</p>}{!state.career.baseAirportCode&&<p className="warning">Defina a base na aba Carreira antes de comprar ou alugar.</p>}</section>
        <div className="contract-grid">{fleet.aircraft.map((aircraft,i)=>{const spec=aircraftCatalog[aircraft.model], current=aircraft.id===fleet.activeId, due=maintenanceDue(aircraft);return <section className="card" key={aircraft.id}><div className="section-head"><span className="badge">{current?'EM USO':aircraft.ownership==='owned'?'PRÓPRIA':'ALUGADA'}</span><small>Aeronave {i+1} · {aircraft.ownership==='rented'?'Alugada':'Própria'}</small></div><h3>{spec.name}</h3><p>{aircraft.profile.seats} assentos totais · {aircraft.locationAirportCode??'Localização a confirmar'}</p><p>{(aircraft.totalSeconds/3600).toFixed(1)} h observadas · {(aircraft.serviceSeconds/3600).toFixed(1)}/{spec.serviceHours} h desde a revisão</p><progress aria-label="Intervalo de manutenção utilizado" value={Math.min(aircraft.serviceSeconds,spec.serviceHours*3600)} max={spec.serviceHours*3600}/><p className={due?'warning':'muted'}>{due?'Revisão necessária antes de aceitar outro voo.':'Manutenção em dia.'}</p>{aircraft.ownership==='rented'&&<p>Aluguel adicional: {money(rentalHourlyPrice(aircraft))}/h de missão. Tarifa contratada.</p>}<div className="button-row">{!current&&<button className="secondary" disabled={blocked||journey||!parked||aircraft.locationAirportCode!==state.career.locationAirportCode} onClick={()=>void act('fleet',{action:'select',aircraftId:aircraft.id})}>Usar aeronave</button>}{aircraft.ownership==='rented'&&!current&&<button className="text-btn" disabled={blocked||journey||!parked||aircraft.locationAirportCode!==state.career.locationAirportCode} onClick={()=>void act('fleet',{action:'return',aircraftId:aircraft.id})}>Devolver aluguel</button>}{current&&<button className="secondary" disabled={blocked||!parked||aircraft.serviceSeconds<=0||state.balanceCents<maintenancePrice(aircraft)} onClick={()=>void act('fleet',{action:'service'})}>Revisar · {money(maintenancePrice(aircraft))}</button>}</div></section>})}</div>
        <AircraftMarket state={state} busy={busy} act={act}/>
        <section className="card"><h3>Perfil ativo: {aircraftCatalog[selected.model].name}</h3><p>Prepare peso e combustível manualmente no simulador. Os custos são escolhas fictícias de jogo; confira o perfil da aeronave em Configurações.</p></section>
    </div>;
}
export function AircraftMarket({ state, busy, act, rentalOnly = false }: Pick<Props, 'state'|'busy'|'act'> & { rentalOnly?: boolean }) {
    const journey = state.operations.journeys.some(j=>j.status==='active');
    const restriction = state.active || occupied(state) ? 'Conclua a missão e o desembarque antes de alugar.'
        : journey ? 'Conclua ou cancele a sequência antes de alugar.'
        : !state.career.baseAirportCode ? 'Defina sua base na aba Carreira para liberar o aluguel.'
        : !state.career.locationAirportCode ? 'Confirme a localização da operação antes de alugar.'
        : !fleetParked(state) ? 'Pare a aeronave no solo para gerenciar os aluguéis.' : null;
    return <section className="card aircraft-market"><div className="section-head"><h2>{rentalOnly?'Aluguel de aeronaves':'Comprar ou alugar'}</h2><span className="badge">SALDO {money(state.balanceCents)}</span></div>
        <p>Escolha entre seis aeronaves do X-Plane. Cada modelo tem sua taxa inicial e seu valor por hora de missão, em moeda virtual.</p>
        {restriction&&<p className="warning" role="status">{restriction}</p>}
        <div className="category-list">{Object.entries(aircraftCatalog).map(([id,spec])=>{
            const locked=state.career.level<spec.level, insufficient=state.balanceCents<spec.rentalFeeCents;
            const hourlyCents=spec.rentalHourlyCents+spec.profile.hourlyCost*100;
            return <article className="category unlocked" key={id}><div className="section-head"><h3>{spec.name}</h3><span className="badge">NÍVEL {spec.level}</span></div>
                <p>{spec.profile.seats-1} passageiros + piloto · Carga até {spec.profile.maxCargoKg} kg, sujeita ao peso e combustível.</p>
                <dl className="rental-prices"><div><dt>Taxa inicial</dt><dd>{money(spec.rentalFeeCents)}</dd></div><div><dt>Aluguel por hora</dt><dd>{money(spec.rentalHourlyCents)}/h</dd></div></dl>
                <p>Operação: {money(spec.profile.hourlyCost*100)}/h. Total por hora: <strong>{money(hourlyCents)}/h</strong>.</p>
                <p className="muted">Primeira missão de 1 h: {money(spec.rentalFeeCents+hourlyCents)}, incluindo a taxa inicial. Estimativa sem manutenção ou multas.</p>
                {!rentalOnly&&<p>Compra: {money(spec.purchaseCents)}</p>}
                <div className="button-row"><button className="primary" aria-label={`Alugar ${spec.name} por ${money(spec.rentalFeeCents)} de taxa inicial`} disabled={busy||!!restriction||locked||insufficient} onClick={()=>void act('fleet',{action:'rent',model:id})}>Alugar · {money(spec.rentalFeeCents)}</button>
                    {!rentalOnly&&<button className="secondary" disabled={busy||!!restriction||locked||state.balanceCents<spec.purchaseCents} onClick={()=>void act('fleet',{action:'buy',model:id})}>Comprar</button>}</div>
                {locked?<p className="warning">Disponível a partir do nível {spec.level}.</p>:insufficient&&<p className="warning">Faltam {money(spec.rentalFeeCents-state.balanceCents)} para a taxa inicial.</p>}
            </article>;
        })}</div>
        <p className="muted">A taxa inicial é debitada ao alugar e não é reembolsável. O valor por hora fica fixado neste aluguel e é cobrado proporcionalmente ao tempo de voo observado ao concluir ou cancelar cada missão, inclusive reposicionamentos.</p>
        <p>Entrega em {state.career.locationAirportCode??'aeroporto a confirmar'}. Após alugar, use “Usar aeronave” na aba Frota e carregue o modelo correspondente no X-Plane. Para devolver, selecione outra aeronave no mesmo aeroporto. O plugin de passageiros 3D funciona apenas no C172 analógico compatível.</p>
    </section>;
}
export function DemandPanel({state}:{state:State}) {
    const demand=state.operations.demand;
    return <section className="card"><h2>Demanda regional</h2><p>Oportunidades e tarifas mudam a cada seis horas. Próxima mudança: {new Date(demand.endsAt).toLocaleString('pt-BR')}.</p><div className="table-wrap"><table><thead><tr><th>Aeroporto</th><th>Passageiros</th><th>Carga</th></tr></thead><tbody>{demand.airports.map(a=><tr key={a.airportCode}><td>{a.airportCode}</td><td className={a.passengers>1?'positive':''}>{a.passengers.toFixed(2)}×</td><td className={a.cargo>1?'positive':''}>{a.cargo.toFixed(2)}×</td></tr>)}</tbody></table></div><p className="muted">Simulação econômica local, sem dados comerciais reais. O fator do destino altera a tarifa das ofertas e influencia novas conexões. Tarifas de contratos aceitos e de todas as etapas de uma sequência ficam fixadas.</p></section>;
}
export function AchievementsPanel({state}:{state:State}) {
    return <section className="card"><h2>Objetivos e conquistas</h2><p>Seu histórico e as horas já observadas contam. Cada conquista é registrada uma vez e permanece liberada; não gera novos pagamentos.</p><div className="category-list">{state.operations.achievements.map(goal=><div key={goal.id} className={goal.unlockedAt?'category unlocked':'category'}><div className="section-head"><strong>{goal.title}</strong><span className="badge">{goal.unlockedAt?'CONQUISTADA':'OBJETIVO'}</span></div><p>{goal.description}</p><progress aria-label={goal.title} value={goal.unlockedAt?goal.target:Math.min(goal.target,goal.value)} max={goal.target}/><p>{Math.min(goal.target,goal.value).toLocaleString('pt-BR',{maximumFractionDigits:1})} / {goal.target.toLocaleString('pt-BR')}{goal.unlockedAt&&<small> · {new Date(goal.unlockedAt).toLocaleDateString('pt-BR')}</small>}</p></div>)}</div></section>;
}
export function EvaluationPanel({mission}:{mission:Mission}) {
    const rating=mission.evaluation;
    return <section className="card spaced"><div className="section-head"><h2>Avaliação do voo</h2><span className="badge">{rating?.score==null?'DADOS PARCIAIS OU AUSENTES':`${rating.score}/100`}</span></div><p>Pouso: {rating?.landingScore==null?'não medido':`${rating.landingScore}/100`} · Conforto: {rating?.comfortScore==null?'não medido':`${rating.comfortScore}/100`}</p>{rating&&<p>Cobertura de conforto: {Math.round(rating.comfortCoverage*100)}% do voo observado. {rating.landingSinkMps!==null&&<>Descida na última amostra antes do toque: {rating.landingSinkMps.toFixed(2)} m/s.</>}</p>}<p className="muted">Amostragem pelo backend, sem medição exata do impacto. Ausência de dados não recebe nota perfeita; o conforto exige cobertura de pelo menos 50%. Voos antigos não têm nota estimada.</p></section>;
}
