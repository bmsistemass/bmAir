import { z } from 'zod';
import { defaults } from '../shared/model.js';
const amount = z.number().finite().min(0).max(1000000);
export const settingsSchema = z.object({
    host: z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.:_-]+$/, 'Use hostname ou IP, sem protocolo ou caminho.'), port: z.number().int().min(1).max(65535),
    initialBalance: amount, fixedPay: amount, perKm: amount, perPassenger: amount, perCargoKg: amount, hourlyCost: amount,
    perBaggageKg: amount.default(defaults.perBaggageKg), noPassengerBilling: z.enum(['cargo','hourly']).default(defaults.noPassengerBilling), hourlyPay: amount.default(defaults.hourlyPay),
    proximityKm: z.number().min(0.1).max(10), staleMs: z.number().int().min(1000).max(5000), maxSpeedMps: z.number().min(50).max(500),
    pilotKg: z.number().min(30).max(200), passengerKg: z.number().min(20).max(200), baggageKg: z.number().min(0).max(50),
    seats: z.number().int().min(1).max(7), emptyKg: z.number().min(50).max(1000000), maxTakeoffKg: z.number().min(100).max(1000000), plannedFuelKg: z.number().min(0).max(1000000), maxFuelKg: z.number().min(0).max(1000000), maxCargoKg: z.number().min(0).max(1000000)
}).strict().refine(s => s.plannedFuelKg <= s.maxFuelKg, 'Combustível planejado acima da capacidade do perfil.').refine(s => s.emptyKg + s.pilotKg + s.plannedFuelKg <= s.maxTakeoffKg, 'Perfil excede peso máximo antes do transporte.');
