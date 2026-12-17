/* =========================================================
   PRUEBA AUTOMÁTICA DEL MODO ADMIN — correr ANTES de publicar
   ---------------------------------------------------------
   Uso (desde la carpeta del sitio):
     node pruebas/probar-admin.mjs "<ruta a CLAVE.txt>"
   (la clave de admin está en la 2.ª línea de ese archivo; nunca se muestra)

   NO escribe nada en la planilla: todo va en modo "ensayo" (el servidor
   hace todos los controles y no guarda). Prueba las 4 reglas de hub.js /
   Edicion.js en las 5 secciones que se editan:
     Internos, Tareas, Recalls, Procedimientos y Cambios recientes.

   1) Servidor: lectura fresca; guardar con la base correcta pasa; con una
      base distinta da CONFLICTO; sin base pide recargar; borrar con base pasa.
   2) Vista del equipo (sin admin): cada página carga sus datos y la consola
      queda sin errores.
   3) Pantalla admin (Edge sin ventana): con una copia VIEJA en el navegador,
      no se puede editar hasta que llegan los datos del servidor y se ven
      esos; se tipea letra por letra y el cursor no se sale ni se redibuja
      nada; al guardar se manda la base; consola sin errores.

   Si algo falla, termina con código 1 y NO hay que publicar.
   ========================================================= */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
import { fileURLToPath } from 'url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const archivoClave = process.argv[2];
if (!archivoClave || !fs.existsSync(archivoClave)){ console.log('Uso: node pruebas/probar-admin.mjs "<ruta a CLAVE.txt>"'); process.exit(2); }
const CLAVE = fs.readFileSync(archivoClave, 'utf8').split(/\r?\n/)[1].trim();
const API = /api:\s*'([^']+)'/.exec(fs.readFileSync(path.join(RAIZ, 'assets/js/hub.js'), 'utf8'))[1];

const PUERTO = 8900 + Math.floor(Math.random() * 90);
const PUERTO_CDP = 9500 + Math.floor(Math.random() * 90);
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const PERFIL = fs.mkdtempSync(path.join(os.tmpdir(), 'cxhub-prueba-'));

let fallas = 0;
const ok = (cond, texto, detalle) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + texto + (cond || detalle === undefined ? '' : '  →  ' + detalle));
  if (!cond) fallas++;
};
const esperar = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 1) Servidor ---------- */

async function admin(action, datos){
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, clave: CLAVE, datos }) });
  return r.json();
}
const copia = o => JSON.parse(JSON.stringify(o));

async function probarServidor(){
  console.log('\n1) SERVIDOR (ensayo: no se escribe nada)');
  const secciones = {
    internos: { lista: d => d.sucursales, guardar: 'guardarInternos', campo: 'nombre',
                tocarBase: b => { b.personas[0].nombre += ' (otro)'; }, armar: x => x },
    tareas:   { lista: d => d.tareas, guardar: 'guardarTarea', borrar: 'borrarTarea', campo: 'titulo',
                tocarBase: b => { b.titulo += ' (otro)'; }, armar: x => x },
    recalls:  { lista: d => d.recalls, guardar: 'guardarRecall', borrar: 'borrarRecall',
                tocarBase: b => { b.titulo += ' (otro)'; }, armar: x => x },
    procedimientos: { lista: d => d.fichas, guardar: 'guardarProcedimiento', borrar: 'borrarProcedimiento',
                tocarBase: b => { b.titulo += ' (otro)'; }, armar: x => x },
    contenidos: { lista: d => d.cambios, guardar: 'guardar', borrar: 'borrar',
                tocarBase: b => { b.titulo += ' (otro)'; }, armar: x => Object.assign({ contenido: 'cambio' }, x) }
  };
  for (const [que, s] of Object.entries(secciones)){
    const leido = await admin('leerAdmin', { que });
    ok(leido.ok, `${que}: lectura fresca (leerAdmin)`, leido.error);
    if (!leido.ok) continue;
    const item = (s.lista(leido.datos) || [])[0];
    if (!item){ console.log(`  · ${que}: no hay datos cargados, se saltea`); continue; }

    let r = await admin(s.guardar, Object.assign(s.armar(copia(item)), { base: copia(item), ensayo: true }));
    ok(r.ok && r.datos && r.datos.ensayo && r.datos.fresco, `${que}: guardar con la base correcta pasa`, r.error);

    const otra = copia(item); s.tocarBase(otra);
    r = await admin(s.guardar, Object.assign(s.armar(copia(item)), { base: otra, ensayo: true }));
    ok(!r.ok && r.codigo === 'CONFLICTO', `${que}: base distinta → CONFLICTO (no pisa)`, JSON.stringify(r).slice(0, 160));

    r = await admin(s.guardar, Object.assign(s.armar(copia(item)), { ensayo: true }));
    ok(!r.ok && r.codigo === 'PAGINA_VIEJA', `${que}: sin base → pide recargar la página`, JSON.stringify(r).slice(0, 160));

    if (s.borrar){
      r = await admin(s.borrar, Object.assign(s.armar({ id: item.id }), { base: copia(item), ensayo: true }));
      ok(r.ok && r.datos && r.datos.ensayo, `${que}: borrar con la base correcta pasa (ensayo)`, r.error);
      r = await admin(s.borrar, Object.assign(s.armar({ id: item.id }), { base: otra, ensayo: true }));
      ok(!r.ok && r.codigo === 'CONFLICTO', `${que}: borrar con base distinta → CONFLICTO`, JSON.stringify(r).slice(0, 160));
    }
  }
}

/* ---------- 2) Pantalla ---------- */

let ws, idMsg = 0;
const pendientes = {}, errores = [];
const send = (method, params = {}) => new Promise(r => { const i = ++idMsg; pendientes[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => {
  const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('Error en la página: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
};
const ir = async pagina => { await send('Page.navigate', { url: `http://localhost:${PUERTO}/${pagina}` }); await esperar(1200); };
const hasta = async (cond, ms = 25000) => { const fin = Date.now() + ms; while (Date.now() < fin){ if (await ev(cond)) return true; await esperar(250); } return false; };
async function tipear(texto){
  for (const ch of texto){
    await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
    await esperar(25);
  }
}

/* Para cada sección: cómo arruinar la copia del navegador, cómo abrir la edición,
   qué campo tipear y dónde queda anotado en el borrador */
const PANTALLAS = [
  { nombre: 'Internos', pagina: 'internos.html', cache: 'cxhub-internos',
    viejo: `c => { c[0].personas[0].nombre = 'COPIA VIEJA'; return c; }`,
    servidor: `sucursalesIN[0].personas[0].nombre`,
    abrir: `irIN(sucursalesIN[0].id)`,
    campo: `document.querySelector('#inFilas tr [data-c="nombre"]')`,
    borrador: `edicionIN.personas[0].nombre`,
    extra: async () => {
      // días, agregar y quitar: tampoco redibujan la tabla
      await ev(`window.__tabla = document.querySelector('.in-tabla'); document.querySelector('#inFilas tr [data-dia="D"]').click()`);
      const antes = await ev(`edicionIN.personas.length`);
      await ev(`agregarIN()`);
      await ev(`document.querySelector('#inFilas tr:last-child [data-quitar]').click()`);
      ok(await ev(`window.__tabla === document.querySelector('.in-tabla') && window.__tabla.isConnected`), 'Internos: días, agregar y quitar no redibujan la tabla');
      ok(await ev(`edicionIN.personas.length`) === antes, 'Internos: agregar + quitar deja la misma cantidad de personas');
    },
    guardar: `guardarIN()`, accion: 'guardarInternos' },
  { nombre: 'Tareas', pagina: 'tareas.html', cache: 'cxhub-tareas',
    viejo: `c => { c[0].titulo = 'COPIA VIEJA'; return c; }`,
    servidor: `tareasTR[0].titulo`,
    abrir: `editarTR(tareasTR[0].id)`,
    campo: `document.getElementById('trTitulo')`,
    borrador: `editandoTR.titulo`,
    guardar: `guardarTR()`, accion: 'guardarTarea' },
  { nombre: 'Recalls', pagina: 'recalls.html', cache: 'cxhub-recalls',
    viejo: `c => { if (c[0]) c[0].titulo = 'COPIA VIEJA'; return c; }`,
    servidor: `recallsRC[0] && recallsRC[0].titulo`,
    abrir: `editarRC(recallsRC[0].id)`,
    campo: `document.querySelector('#rcEdicion [data-c="titulo"]')`,
    borrador: `editandoRC.titulo`,
    guardar: `guardarRC()`, accion: 'guardarRecall' },
  { nombre: 'Procedimientos', pagina: 'procedimientos.html', cache: 'cxhub-procedimientos',
    viejo: `c => { c[0].titulo = 'COPIA VIEJA'; return c; }`,
    servidor: `fichasPR.filter(f => f.bloque !== 'coordinacion')[0].titulo`,
    abrir: `(() => { const f = fichasPR[0]; abrirPR(f.id); editarPR(f.id); })()`,
    campo: `document.querySelector('#prFicha [data-c="titulo"]')`,
    borrador: `editandoPR.titulo`,
    guardar: `guardarPR()`, accion: 'guardarProcedimiento' },
  { nombre: 'Cambios recientes', pagina: 'cambios-recientes.html', cache: null,
    servidor: `datosCR.cambios[0].titulo`,
    abrir: `editarItem('cambio', datosCR.cambios[0].id)`,
    campo: `document.getElementById('crForm').elements.titulo`,
    borrador: `document.getElementById('crForm').elements.titulo.value`,
    guardar: `document.getElementById('crForm').requestSubmit()`, accion: 'guardar' }
];

async function probarPantalla(){
  const lista = await (await fetch(`http://127.0.0.1:${PUERTO_CDP}/json`)).json();
  ws = new WebSocket(lista.find(t => t.type === 'page').webSocketDebuggerUrl);
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (pendientes[m.id]){ pendientes[m.id](m.result || {}); delete pendientes[m.id]; }
    if (m.method === 'Runtime.exceptionThrown') errores.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errores.push(JSON.stringify(m.params.args).slice(0, 300));
  };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  // Que cada página arranque con el modo ensayo prendido (nada se escribe en la planilla)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.HUB_ENSAYO = true;' });

  console.log('\n2) VISTA DEL EQUIPO (sin admin)');
  const EQUIPO = [
    ['index.html', `document.querySelectorAll('#homeTareas .tr-home-item, #homeTareas .tr-vacio').length > 0`],
    ['internos.html', `document.querySelectorAll('.in-fila').length > 0`],
    ['tareas.html', `document.querySelectorAll('.tr-card').length > 0`],
    ['recalls.html', `document.querySelectorAll('.recall-item, .rc-vacio').length > 0`],
    ['procedimientos.html', `document.querySelectorAll('.pr-card').length > 0`],
    ['cambios-recientes.html', `document.querySelectorAll('.cr-item, .ts-vacio').length > 0`]
  ];
  await ir('index.html');
  await ev(`sessionStorage.removeItem('cxhub-admin'); localStorage.clear()`);
  for (const [pagina, cond] of EQUIPO){
    const antes = errores.length;
    await ir(pagina);
    ok(await hasta(cond), `${pagina}: carga los datos`);
    ok(await ev(`!document.body.classList.contains('admin-cargando') && !document.querySelector('.in-tabla')`), `${pagina}: no muestra nada de admin`);
    ok(errores.length === antes, `${pagina}: consola sin errores`, errores.slice(antes).join(' | '));
  }

  console.log('\n3) PANTALLA ADMIN (ensayo: no se escribe nada)');
  for (const p of PANTALLAS){
    console.log(`  — ${p.nombre}`);
    const erroresAntes = errores.length;
    // Primero como equipo, para que quede la copia del navegador; después se arruina a propósito
    await ir('index.html');
    await ev(`sessionStorage.removeItem('cxhub-admin')`);
    if (p.cache){
      await ir(p.pagina);
      await hasta(`!!localStorage.getItem('${p.cache}')`);
      await ev(`localStorage.setItem('${p.cache}', JSON.stringify((${p.viejo})(JSON.parse(localStorage.getItem('${p.cache}')))))`);
    }
    await ev(`sessionStorage.setItem('cxhub-admin', ${JSON.stringify(CLAVE)})`);
    await ir(p.pagina);

    const bloqueado = await ev(`document.body.classList.contains('admin-cargando') && !puedeEditar()`);
    const listo = await hasta(`puedeEditar()`);
    ok(listo, `${p.nombre}: llegan los datos del servidor y se habilita la edición`);
    if (!listo) continue;
    if (p.cache) ok(bloqueado, `${p.nombre}: antes de que lleguen, editar está bloqueado`);
    const delServidor = await ev(p.servidor);
    if (delServidor === undefined || delServidor === null || delServidor === false){ console.log(`  · ${p.nombre}: sin datos para editar, se saltea`); continue; }
    if (p.cache) ok(delServidor !== 'COPIA VIEJA', `${p.nombre}: se ve lo del servidor, no la copia vieja del navegador`, delServidor);

    await ev(`window.__envios = []; window.__llamar = llamarAdmin;
      llamarAdmin = async (a, d) => { window.__envios.push({ a, d: JSON.parse(JSON.stringify(d || {})) }); return window.__llamar(a, d); }`);
    await ev(p.abrir);
    await ev(`window.__campo = ${p.campo}; window.__campo.focus(); window.__campo.select();`);
    const TEXTO = 'Prueba de tipeo 123';
    await tipear(TEXTO);
    await esperar(200);
    ok(await ev(`window.__campo.isConnected && document.activeElement === window.__campo`), `${p.nombre}: al tipear el cursor no se sale del campo (nada se redibuja)`);
    const anotado = await ev(p.borrador);
    ok(anotado === TEXTO, `${p.nombre}: lo tipeado queda entero en el borrador`, anotado);
    if (p.extra) await p.extra();

    await ev(p.guardar);
    await hasta(`window.__envios.some(e => e.a === '${p.accion}')`);
    await esperar(300);
    const envio = await ev(`JSON.stringify(window.__envios.find(e => e.a === '${p.accion}') || null)`);
    const d = envio ? JSON.parse(envio).d : {};
    ok(!!d.base, `${p.nombre}: al guardar se manda la base`);
    ok(JSON.stringify(d).includes(TEXTO), `${p.nombre}: al guardar se manda lo tipeado`);
    const respuesta = await hasta(`/Ensayo: todo bien/.test(document.body.innerText)`, 30000);
    ok(respuesta, `${p.nombre}: el servidor acepta el guardado (ensayo) y la página se rearma`);
    ok(errores.length === erroresAntes, `${p.nombre}: consola sin errores`, errores.slice(erroresAntes).join(' | '));
  }
  await ev(`sessionStorage.removeItem('cxhub-admin')`);
  ws.close();
}

/* ---------- Arranque y limpieza (solo se cierran los procesos que abrió esta prueba) ---------- */

const servidor = spawn('python', ['-m', 'http.server', String(PUERTO)], { cwd: RAIZ, stdio: 'ignore' });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PUERTO_CDP}`, `--user-data-dir=${PERFIL}`, 'about:blank'], { stdio: 'ignore' });
const cerrar = () => {
  for (const p of [edge, servidor]){ try { execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' }); } catch(e){} }
  try { fs.rmSync(PERFIL, { recursive: true, force: true }); } catch(e){}
};
try {
  await esperar(3500);
  await probarServidor();
  await probarPantalla();
} catch(e){
  ok(false, 'La prueba se cortó', e.message);
} finally {
  cerrar();
}
console.log(fallas ? `\n✗ ${fallas} control(es) fallaron. NO publicar.` : '\n✓ Todo bien. Se puede publicar.');
process.exit(fallas ? 1 : 0);
