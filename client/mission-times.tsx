import React, { useState } from 'react';
import { money, type Mission, type State, type TimeBasis } from '../shared/model.js';
import { punctualityTime } from '../shared/sim-time.js';
import { airportDelayReasons, airportPhase, assessPunctuality, type AirportDelayReason, type MissionSchedule } from '../shared/schedule.js';

export function FlightTimestamp({at,empty='Não registrado',basis='system'}:{at:number|null|undefined;empty?:string;basis?:TimeBasis}) {
    if(at==null) return <span className="muted">{empty}</span>;
    const date=new Date(at);
    if (basis === 'simulator') return <time dateTime={date.toISOString().slice(11,19)}>{date.toLocaleTimeString('pt-BR',{timeZone:'UTC'})}<small>{date.toLocaleDateString('pt-BR',{timeZone:'UTC',day:'2-digit',month:'2-digit'})} · X-Plane</small></time>;
    return <time dateTime={date.toISOString()}>{date.toLocaleTimeString('pt-BR')}<small>{date.toLocaleDateString('pt-BR')}{basis==='demo'?' · Demo':''}</small></time>;
}
export function PlannedTimes({mission}:{mission:Mission}) {
    return <Timetable schedule={mission.schedule}/>;
}
export function Timetable({schedule}:{schedule?:Pick<MissionSchedule,'departureAt'|'arrivalAt'|'timeBasis'>}) {
    if(!schedule) return null;
    return <div className="flight-metrics flight-times planned-times"><div><small>Saída prevista</small><strong><FlightTimestamp at={schedule.departureAt} basis={schedule.timeBasis}/></strong></div><div><small>Chegada prevista</small><strong><FlightTimestamp at={schedule.arrivalAt} basis={schedule.timeBasis}/></strong></div></div>;
}
export function FlightTimes({m}:{m:Mission}) {
    const ended=m.status==='completed'||m.status==='cancelled';
    return <><PlannedTimes mission={m}/><div className="flight-metrics flight-times"><div><small>Saída real · origem validada</small><strong><FlightTimestamp at={m.departureAt} basis={m.timeBasis} empty={m.runtime.started||ended?'Não registrada':'Aguardando início'}/></strong></div><div><small>Chegada real · estacionamento validado</small><strong><FlightTimestamp at={m.arrivalAt} basis={m.timeBasis} empty={m.status==='cancelled'?'Missão cancelada':ended?'Não registrada':'Aguardando chegada'}/></strong></div></div><p className="muted flight-times-note">{m.timeBasis==='simulator'?'Horários locais do X-Plane.':m.timeBasis==='demo'?'Horários do relógio virtual da demonstração.':'Registro anterior: horários no fuso local deste dispositivo.'} Embarque antecipado permitido.</p></>;
}
const duration=(seconds:number)=>`${Math.floor(seconds/60)} min ${Math.floor(seconds%60)} s`;
export function PunctualityPanel({mission,state,busy,act}:{mission:Mission;state:State;busy:boolean;act:(action:string,data?:unknown)=>Promise<boolean>}) {
    const [reason,setReason]=useState<AirportDelayReason>('atc');
    const schedule=mission.schedule;
    if(!schedule) return null;
    const settled=mission.status==='completed'||mission.status==='cancelled';
    const result=mission.punctuality??assessPunctuality(mission,punctualityTime(mission,state),state.career?.xp??0)!;
    const wait=mission.airportWait;
    const fresh=state.connection.connected&&!state.connection.stale&&state.telemetry?.paused===false&&state.telemetry.replay!==true;
    const canWait=fresh&&state.telemetry&&airportPhase(mission,state.telemetry)&&!mission.runtime.needsResume;
    const originCredit=mission.departureAt===null?(wait?.originSeconds??0):(wait?.departureOriginSeconds??0);
    const arrivalCredit=(wait?.originSeconds??0)+(wait?.destinationSeconds??0);
    return <section className="card spaced punctuality-panel"><div className="section-head"><h2>Horários e pontualidade</h2><span className={`badge ${result.late?'amber':''}`}>{result.late?'ATRASO ALÉM DA TOLERÂNCIA':'DENTRO DA TOLERÂNCIA'}</span></div>
        <p>Tolerância: <strong>{Math.round(schedule.graceSeconds/60)} minutos</strong>, além da espera aeroportuária observada.</p>
        {mission.timeBasis==='simulator'&&<p className="muted">Programação e atrasos seguem a hora local do X-Plane.{state.simulatorNow==null?' Relógio indisponível: estimativa mantida na última hora conhecida do jogo.':''}</p>}
        <div className="flight-metrics flight-times"><div><small>Limite de saída com tolerância e espera</small><strong><FlightTimestamp basis={schedule.timeBasis} at={schedule.departureAt+(schedule.graceSeconds+schedule.carriedAirportSeconds+originCredit)*1000}/></strong></div><div><small>Limite de chegada com tolerância e espera</small><strong><FlightTimestamp basis={schedule.timeBasis} at={schedule.arrivalAt+(schedule.graceSeconds+schedule.carriedAirportSeconds+arrivalCredit)*1000}/></strong></div></div>
        <p>Espera tolerada: {duration(result.airportSeconds)} · Atraso penalizável: {duration(result.chargeableSeconds)}</p>
        {result.late&&<div className="notice"><p>{settled?'Perdas aplicadas':'Perdas estimadas no atraso atual'}: <strong>{money(result.fineCents)}</strong> e <strong>{result.xpPenalty} XP</strong>. O atraso penalizável não concede XP de conclusão.</p></div>}
        <p className="muted">Cada bloco iniciado de {schedule.penaltyBlockSeconds/60} minutos além da tolerância custa {schedule.moneyPercentPerBlock}% da tarifa base e {schedule.xpPerBlock} XP acumulados, com limites de {schedule.maxMoneyPercent}% e {schedule.maxXpPenalty} XP. O saldo de XP não fica negativo. As perdas são lançadas uma vez ao concluir ou cancelar.</p>
        {!settled&&<><div className="button-row"><label>Motivo aeroportuário<select value={wait?.active?wait.reason:reason} disabled={busy||wait?.active} onChange={e=>setReason(e.target.value as AirportDelayReason)}>{Object.entries(airportDelayReasons).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button className="secondary" disabled={busy||(!wait?.active&&!canWait)} onClick={()=>void act('airport-wait',{missionId:mission.id,enabled:!wait?.active,reason})}>{wait?.active?'Encerrar espera aeroportuária':'Registrar espera do aeroporto'}</button></div>
            <p className="muted">Registre a espera parado no solo da origem ou do destino, abaixo de dois nós. Apenas amostras válidas contam; pausa, replay, desconexão e tempo com o aplicativo desligado não geram crédito de espera. Ao movimentar a aeronave, a espera termina automaticamente.</p>
            {wait?.active&&<p className="warning">Espera ativa: {airportDelayReasons[wait.reason]}. No destino, encerre a espera para começar a validação dos 15 segundos de estacionamento.</p>}
        </>}
    </section>;
}
