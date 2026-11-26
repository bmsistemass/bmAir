import type { Airport } from '../shared/model.js';
// Referência AISWEB/ROTAER, consultada em 24/11/2026. DMS convertidas para graus decimais.
export const airports: Airport[] = [
    { code: 'SBFZ', name: 'Pinto Martins', city: 'Fortaleza', lat: -(3 + 46 / 60 + 33 / 3600), lon: -(38 + 31 / 60 + 56 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBFZ' },
    { code: 'SBJU', name: 'Orlando Bezerra de Menezes', city: 'Juazeiro do Norte', lat: -(7 + 13 / 60 + 9 / 3600), lon: -(39 + 16 / 60 + 10 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBJU' },
    { code: 'SNIG', name: 'Iguatu', city: 'Iguatu', lat: -(6 + 20 / 60 + 48 / 3600), lon: -(39 + 17 / 60 + 40 / 3600), source: 'https://aisweb.decea.mil.br/?i=aerodromos&codigo=SNIG' },
];
