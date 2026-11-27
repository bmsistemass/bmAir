import React from 'react';
import { airports } from '../shared/airports.js';
import type { Mission } from '../shared/model.js';

export function RouteMap({ mission }: { mission?: Mission }) {
    const points = new Map(airports.map(airport => [airport.code, airport]));
    if (mission) {
        points.set(mission.origin.code, mission.origin);
        points.set(mission.destination.code, mission.destination);
    }
    const catalog = [...points.values()];
    const west = Math.min(...catalog.map(p => p.lon)), east = Math.max(...catalog.map(p => p.lon));
    const south = Math.min(...catalog.map(p => p.lat)), north = Math.max(...catalog.map(p => p.lat));
    const list = catalog.map(p => ({ ...p, x: 42 + (p.lon - west) / (east - west || 1) * 285, y: 48 + (north - p.lat) / (north - south || 1) * 215 }));
    const origin = list.find(p => p.code === mission?.origin.code), destination = list.find(p => p.code === mission?.destination.code);
    return <svg className="route-map" viewBox="0 0 400 310" role="img" aria-label={mission ? `Malha do Ceará: ${mission.origin.code} para ${mission.destination.code}` : 'Malha regional do Ceará'}>
        <defs><pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M 30 0 L 0 0 0 30" fill="none" stroke="#20394a" strokeWidth=".7" /></pattern></defs>
        <rect width="400" height="310" fill="url(#grid)" />
        {origin && destination && <line x1={origin.x} y1={origin.y} x2={destination.x} y2={destination.y} stroke="#59dbc4" strokeWidth="2" />}
        {list.map(p => <g key={p.code}>
            <title>{`${p.name} · ${p.city}`}</title>
            <circle cx={p.x} cy={p.y} r="9" fill="#58d9c41a" /><circle cx={p.x} cy={p.y} r="4" fill="#59dbc4" />
            <text x={p.x + 12} y={p.y + (p.code === 'SBJE' ? 23 : -12)} fill="#dce8ec" fontSize="12">{p.code}</text>
        </g>)}
        <text x="25" y="295" fill="#879ba9" fontSize="12">CEARÁ / NE</text>
    </svg>;
}
