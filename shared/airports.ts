import type { Airport } from './model.js';

// Referências de aeródromo AISWEB/ROTAER, em graus decimais.
// Os três aeroportos originais foram consultados em 24/11/2026;
// a ampliação da malha foi conferida em 27/11/2026. Fontes em docs/sources.md.
export const airports: Airport[] = [
    { code: 'SBFZ', name: 'Pinto Martins', city: 'Fortaleza', lat: -(3 + 46 / 60 + 33 / 3600), lon: -(38 + 31 / 60 + 56 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBFZ' },
    { code: 'SBJU', name: 'Orlando Bezerra de Menezes', city: 'Juazeiro do Norte', lat: -(7 + 13 / 60 + 9 / 3600), lon: -(39 + 16 / 60 + 10 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBJU' },
    { code: 'SNIG', name: 'Iguatu', city: 'Iguatu', lat: -(6 + 20 / 60 + 48 / 3600), lon: -(39 + 17 / 60 + 40 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SNIG' },
    { code: 'SBAC', name: 'Aeroporto Regional de Canoa Quebrada Dragão do Mar', city: 'Aracati', lat: -(4 + 34 / 60 + 7 / 3600), lon: -(37 + 48 / 60 + 17 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBAC' },
    { code: 'SBJE', name: 'Comandante Ariston Pessoa', city: 'Cruz / Jericoacoara', lat: -(2 + 54 / 60 + 24 / 3600), lon: -(40 + 21 / 60 + 29 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBJE' },
    { code: 'SNWS', name: 'Crateús', city: 'Crateús', lat: -(5 + 12 / 60 + 40 / 3600), lon: -(40 + 42 / 60 + 15 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SNWS' },
    { code: 'SNWC', name: 'Aeroporto de Camocim', city: 'Camocim', lat: -(2 + 53 / 60 + 45 / 3600), lon: -(40 + 51 / 60 + 32 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SNWC' },
];
