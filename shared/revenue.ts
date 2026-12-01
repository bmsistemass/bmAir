import { defaults, type Mission, type Settings } from './model.js';
import type { MissionPricing } from './career.js';

export function quotePricing(m: Mission, settings: Settings, multiplier: number): MissionPricing {
    const mode = m.type === 'reposition' ? 'reposition' : m.passengers > 0 ? 'passengers'
        : settings.noPassengerBilling === 'hourly' ? 'hourly' : 'cargo';
    const baggageKg = mode === 'passengers' ? m.passengers * settings.baggageKg : 0;
    return { mode, passengerCents: mode === 'passengers' ? m.passengers * settings.perPassenger * 100 : 0,
        baggageCents: baggageKg * (settings.perBaggageKg ?? defaults.perBaggageKg) * 100, baggageKg,
        fixedCents: mode === 'cargo' ? settings.fixedPay * 100 : 0,
        distanceCents: mode === 'cargo' ? m.distanceKm * settings.perKm * 100 : 0,
        cargoCents: mode === 'cargo' ? m.cargoKg * settings.perCargoKg * 100 : 0,
        hourlyRateCents: mode === 'hourly' ? (settings.hourlyPay ?? defaults.hourlyPay) * 100 : 0,
        estimatedFlightSeconds: Math.ceil(m.distanceKm / (settings.seats > 4 ? 280 : 180) * 3600), multiplier };
}

export function pricingBasePay(pricing: MissionPricing, airSeconds = pricing.estimatedFlightSeconds) {
    const cents = pricing.mode === 'hourly' ? pricing.hourlyRateCents * airSeconds / 3600
        : pricing.passengerCents + pricing.baggageCents + pricing.fixedCents + pricing.distanceCents + pricing.cargoCents;
    return Math.round(cents * pricing.multiplier);
}

export function observedHourlyPay(m: Mission) {
    const pricing = m.terms?.pricing;
    if (pricing?.mode !== 'hourly') return null;
    const basePayCents = pricingBasePay(pricing, m.runtime.airSeconds);
    const bonusPayCents = m.terms!.category === 'express_cargo' ? Math.round(basePayCents * 0.25) : 0;
    return { basePayCents, bonusPayCents };
}

export function estimatedMissionRevenue(m: Mission, late = false): number {
    if (m.status === 'cancelled' || m.type === 'reposition') return 0;
    if (m.status === 'completed') return m.payCents;
    const actual = m.runtime.started ? observedHourlyPay(m) : null;
    if (actual) return actual.basePayCents + (late ? 0 : actual.bonusPayCents);
    return late ? m.terms?.basePayCents ?? m.payCents : m.payCents;
}
