// Superfície usada pelo aplicativo; React DOM 19.2.3.
declare module 'react-dom/client' {export function createRoot(element:Element):{render(children:import('react').ReactNode):void}}
declare module 'react-dom/server' {export function renderToStaticMarkup(children:import('react').ReactNode):string}
