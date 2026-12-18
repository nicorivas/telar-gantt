// La página del Gantt con datos inventados, en happy-dom: con y sin los componentes de telar, y en el teléfono. Con
// ellos, el zoom como pestañas (con hoy, abrir y plegar todos al otro extremo) y el buscador con los filtros: el tipo y el
// área plegados y «con cronograma»; sin ellos, la cabecera de antes. Con un `window.lienzo` de mentira.
//
//   TELAR_PAGINA=<telar>/pagina node pruebas/plantilla.mjs
//
// happy-dom y los componentes (src/telar/web/lienzo-componentes.js) salen de esa copia de telar: este módulo no tiene
// node_modules propios.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const pagina = process.env.TELAR_PAGINA;
if (!pagina) {
  console.error('falta TELAR_PAGINA: la carpeta pagina/ de una copia de telar, con sus node_modules');
  process.exit(2);
}
const { Window } = createRequire(path.join(pagina, 'package.json'))('happy-dom');
const kitJs = path.join(pagina, '..', 'src', 'telar', 'web', 'lienzo-componentes.js');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// lo que daría `bin/gantt.py datos`: tres proyectos de dos áreas y dos tipos; uno con cronograma
const act = (id, titulo, inicio, fin, estado) => ({ id, titulo, inicio, fin, estado, clase: 'actividad', depende: [], fuente: 'cronograma.md', responsable: '' });
const proyecto = (ruta, titulo, area, tipo, inicio, fin, actividades = []) => ({ ruta, titulo, cliente: '', area, estado: 'en ejecución', inicio, fin, tipo,
  barra: actividades.length ? 'actividades' : 'plazo', plazo: { titulo, inicio, fin, estado: 'pendiente' }, actividades, hitos: [], tareas: [] });
const DATOS = {
  hoy: '2026-11-28', areas: ['norte', 'sur'], sin_fechas: [], saltadas: 0, fallas: [],
  proyectos: [
    proyecto('casa/uno', 'Proyecto uno', 'norte', 'proyecto', '2026-10-01', '2027-01-15',
      [act('a1', 'diagnóstico', '2026-10-01', '2026-11-10', 'hecho'), act('a2', 'piloto', '2026-11-11', '2027-01-15', 'en-curso')]),
    proyecto('casa/dos', 'Proyecto dos', 'sur', 'proyecto', '2026-11-01', '2027-03-01'),
    proyecto('casa/tres', 'Trato tres', 'norte', 'deal', '2026-12-01', '2027-02-01'),
  ],
};
const html = readFileSync(path.join(aqui, '..', 'plantilla.html'), 'utf8').replace('/*DATOS*/null', JSON.stringify(DATOS).replace(/<\//g, '<\\/'));

async function correr(conKit, { memoria = null, angosto = false } = {}) {
  const w = new Window({ url: 'http://localhost/', width: angosto ? 390 : 1400, height: 900, settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  const guardado = [];
  w.lienzo = { params: {}, memoria, guardar(d) { guardado.push(JSON.parse(JSON.stringify(d))); }, pedir: async () => null };
  const kit = conKit ? '<script>' + readFileSync(kitJs, 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>' : '';
  // en el teléfono, telar le pone `angosto` al <html> del lienzo antes de sus scripts
  const previo = angosto ? '<script>document.documentElement.classList.add("angosto")</script>' : '';
  w.document.write(previo + kit + html.replace('<script>', '<script>try{').replace(/<\/script>\s*<\/body>/, '}catch(e){window.__error=String(e.stack||e)}</script></body>'));
  await dormir(50);
  assert.equal(w.__error, undefined, w.__error);
  return { w, d: w.document, guardado };
}
const proys = (d) => [...d.querySelectorAll('#rejilla .fila.proy')].map((f) => f.dataset.ruta);
const clic = async (el) => { assert.ok(el, 'hay algo que apretar'); el.click(); await dormir(5); };
const op = (d, id) => d.querySelector(`#filtros-g .filtros-op[data-id="${id}"]`);

// sin los componentes: la cabecera de antes, en una fila, y los filtros de siempre
{
  const { d } = await correr(false);
  assert.ok(!d.querySelector('header.filas') && d.querySelector('header #areas a[data-area="norte"]'), 'la cabecera de antes');
  assert.deepEqual(proys(d), ['casa/uno', 'casa/dos'], 'de fábrica, el primer tipo');
  await clic(d.querySelector('#areas a[data-area="sur"]'));
  assert.deepEqual(proys(d), ['casa/dos']);
  assert.ok(d.getElementById('cuenta').textContent.includes('1/3'));
  console.log('sin componentes: la cabecera de antes');
}

// con los componentes: el zoom como pestañas y el buscador con los filtros
{
  const { d, guardado } = await correr(true);
  assert.ok(d.querySelector('header.filas #fila-zoom nav.pestanas'), 'primera fila: las pestañas');
  assert.deepEqual([...d.querySelectorAll('#fila-zoom .pestana[data-valor]')].map((p) => p.dataset.valor), ['dia', 'semana', 'mes']);
  assert.ok(d.querySelector('#fila-zoom .pestana.si[data-valor="semana"]'), 'de fábrica, semanas');
  assert.ok(d.querySelector('header.filas .buscador-barra #filtro'), 'segunda fila: el buscador');
  const grupos = [...d.querySelectorAll('#filtros-g .filtros-grupo')];
  assert.deepEqual(grupos.map((g) => g.dataset.grupo), ['tipo', 'area', 'ver']);
  assert.deepEqual(grupos.map((g) => g.classList.contains('plegado')), [true, true, false], 'el tipo y el área, plegados');
  assert.equal(d.getElementById('cuenta').textContent, '2 de 3');
  assert.ok(d.querySelector('#rejilla .esquina').textContent.includes('2'), 'la esquina cuenta los proyectos');
  // el zoom
  await clic(d.querySelector('#fila-zoom .pestana[data-valor="mes"]'));
  assert.equal(guardado.at(-1).zoom, 'mes');
  assert.ok(d.querySelector('#fila-zoom .pestana.si[data-valor="mes"]'));
  // el área: una deja solo esa; otra vez, todas
  await clic(op(d, 'area:sur'));
  assert.deepEqual(proys(d), ['casa/dos']);
  assert.equal(d.getElementById('cuenta').textContent, '1 de 3');
  await clic(op(d, 'area:sur'));
  assert.deepEqual(proys(d), ['casa/uno', 'casa/dos']);
  // el tipo: todos, agrupados; el que rige otra vez vuelve al primero
  await clic(op(d, 'tipo:todos'));
  assert.deepEqual(proys(d), ['casa/uno', 'casa/dos', 'casa/tres']);
  assert.equal(d.querySelectorAll('#rejilla .grupo-tipo').length, 2, 'agrupados por tipo');
  await clic(op(d, 'tipo:todos'));
  assert.deepEqual(proys(d), ['casa/uno', 'casa/dos']);
  // con cronograma
  await clic(op(d, 'ver:solo'));
  assert.deepEqual(proys(d), ['casa/uno']);
  assert.ok(op(d, 'ver:solo').classList.contains('si'));
  await clic(op(d, 'ver:solo'));
  // abrir y plegar todos, al otro extremo de las pestañas
  await clic(d.querySelector('.pestanas-fin [data-accion="abrir-todos"]'));
  assert.equal(d.querySelectorAll('#rejilla .fila.act').length, 2, 'las actividades del que tiene cronograma');
  await clic(d.querySelector('.pestanas-fin [data-accion="plegar-todos"]'));
  assert.equal(d.querySelectorAll('#rejilla .fila.act').length, 0);
  // lo escrito
  const campo = d.getElementById('filtro');
  campo.value = 'dos'; campo.dispatchEvent(new d.defaultView.Event('input', { bubbles: true }));
  await dormir(5);
  assert.deepEqual(proys(d), ['casa/dos']);
  assert.equal(guardado.at(-1).filtro, 'dos');
  console.log('con componentes: el zoom como pestañas, el buscador y los filtros');
}

// lo recordado: el zoom y el área vuelven puestos
{
  const { d } = await correr(true, { memoria: { zoom: 'dia', area: 'norte' } });
  assert.ok(d.querySelector('#fila-zoom .pestana.si[data-valor="dia"]'));
  assert.ok(op(d, 'area:norte').classList.contains('si'));
  assert.deepEqual(proys(d), ['casa/uno']);
  console.log('lo recordado vuelve');
}

// en el teléfono: lo mismo, sin la leyenda a la vista
{
  const { d } = await correr(true, { angosto: true });
  assert.ok(d.querySelector('header.filas #fila-zoom nav.pestanas') && d.querySelector('#filtros-g .filtros-grupo.plegado[data-grupo="area"]'));
  assert.deepEqual(proys(d), ['casa/uno', 'casa/dos']);
  console.log('en el teléfono: las mismas dos filas');
}
