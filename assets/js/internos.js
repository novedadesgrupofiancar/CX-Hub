/* =========================================================
   INTERNOS — Sección
   ---------------------------------------------------------
   Equipo: ve todo, con buscador y una pestaña por sucursal.
   Admin:  botón "Ingresar como admin" y editar en la misma pantalla.
           Se guarda en la planilla del backend (hoja "Internos"); antes de
           cada cambio queda una copia en "Internos (historial)".
           Sigue las reglas comunes de edición de hub.js: datos frescos,
           "base" para no pisar cambios ajenos y nada se redibuja mientras se edita.

   No hace falta tocar este archivo: los datos se cargan desde la pantalla.
   ========================================================= */

/* Pestañas que muestran la columna "Días en Car One" */
const IN_CON_CAR_ONE = ['chevrolet', 'carone'];

const IN_DIAS  = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const IN_USOS  = {
  cliente:   '🟢 Se puede dar al cliente',
  interno:   '🟡 Solo uso interno',
  noderivar: '🔴 No derivar'
};
const IN_AREAS = ['Recepción', 'Ventas', 'Taller', 'Gestoría', 'Caja', 'Repuestos', 'Administración', 'RRHH',
                  'IT', 'Comercio exterior', 'Asistencia técnica', 'Comercial', 'Marketing', 'Gerencia', 'Contact Center'];
const IN_CACHE = 'cxhub-internos';

let sucursalesIN = [];      // datos del servidor
let actualIN = '';          // id de la pestaña elegida
let textoIN = '';
let edicionIN = null;       // borrador (admin): la sucursal que se está editando. Cada cambio se anota acá
let baseIN = null;          // cómo estaba esa sucursal al empezar a editar (se manda al guardar)
let sinGuardarIN = false;


/* ========== Utilidades ========== */

function normalIN(t){ return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function hoyLetraIN(){ return ['D', 'L', 'M', 'X', 'J', 'V', 'S'][new Date().getDay()]; }
function tieneDia(lista, d){ return String(lista || '').split(' ').indexOf(d) >= 0; }
function sucursalIN(id){ return sucursalesIN.find(s => s.id === id); }

function avisoIN(tipo, html){
  const c = document.getElementById('inAviso');
  c.className = 'cr-aviso ' + tipo;
  c.innerHTML = html;
  c.hidden = false;
  if (tipo === 'ok') setTimeout(() => { c.hidden = true; }, 3500);
}


/* ========== Carga ==========
   Equipo: primero la copia del navegador (rápido) y después la del servidor.
   Admin: la copia del navegador solo se MUESTRA; para editar se espera la del servidor (leerAdmin). */

async function cargarIN(){
  try {
    const copia = JSON.parse(localStorage.getItem(IN_CACHE) || 'null');
    if (copia && !sucursalesIN.length){ sucursalesIN = copia; elegirInicialIN(); renderIN(); }
  } catch(e){}
  try {
    const res = claveAdmin
      ? await leerAdmin('internos')
      : await (await fetch(HUB.api + '?action=internos&t=' + Date.now())).json();
    if (!res.ok) throw new Error(res.error || 'error');
    ponerDatosIN(res.datos.sucursales);
  } catch(e){
    if (!sucursalesIN.length) document.getElementById('inLista').innerHTML = '<div class="in-vacio">No se pudo cargar. Probá recargar la página.</div>';
    if (claveAdmin) avisoIN('mal', '⚠️ No se pudieron traer los datos actualizados, así que no se puede editar. Recargá la página.');
  }
}

/* Datos que vienen del servidor (al cargar o después de guardar): reemplazan todo y el borrador se descarta */
function ponerDatosIN(sucursales){
  sucursalesIN = sucursales || [];
  try { localStorage.setItem(IN_CACHE, JSON.stringify(sucursalesIN)); } catch(e){}
  edicionIN = null;
  baseIN = null;
  sinGuardarIN = false;
  if (claveAdmin) datosAdminListos(true);
  elegirInicialIN();
  renderIN();
}

/* Pestaña inicial: la de ?sucursal=Nombre (desde Sucursales) o la primera */
function elegirInicialIN(){
  if (actualIN && sucursalIN(actualIN)) return;
  const pedida = normalIN(new URLSearchParams(location.search).get('sucursal'));
  const s = sucursalesIN.find(x => pedida && normalIN(x.nombre) === pedida) || sucursalesIN[0];
  actualIN = s ? s.id : '';
}


/* ========== Vista del equipo ========== */

function renderIN(){
  renderChipsIN();
  if (puedeEditar()) return renderEdicionIN();
  const cont = document.getElementById('inLista');
  if (!sucursalesIN.length){ cont.innerHTML = '<div class="in-vacio">Todavía no hay internos cargados.</div>'; return; }

  if (textoIN){
    const q = normalIN(textoIN);
    const bloques = sucursalesIN.map(s => {
      const hallados = s.personas.filter(p =>
        normalIN([p.nombre, p.cargo, p.area, p.interno, p.cel, p.nota, s.nombre].join(' ')).indexOf(q) >= 0);
      return hallados.length ? `<div class="in-suc-res">${escaparHTML(s.nombre)}</div>` + hallados.map(p => filaIN(p, s)).join('') : '';
    }).join('');
    cont.innerHTML = bloques || '<div class="in-vacio">No encontré a nadie con esa búsqueda.</div>';
    return;
  }

  const s = sucursalIN(actualIN);
  let html = `<div class="in-suc-head"><h2>${escaparHTML(s.nombre)}</h2>
    ${s.tel ? `<div class="in-central">Teléfono central <b>${escaparHTML(s.tel)}</b></div>` : ''}</div>`;
  if (!s.personas.length) html += '<div class="in-vacio">Sin internos cargados en esta sucursal.</div>';
  let area = null;
  s.personas.forEach(p => {
    if (p.area !== area){ area = p.area; html += `<div class="in-area">${escaparHTML(area || 'Otros')}</div>`; }
    html += filaIN(p, s);
  });
  cont.innerHTML = html;
}

function renderChipsIN(){
  document.getElementById('inChips').innerHTML = sucursalesIN.map(s =>
    `<button type="button" class="ts-chip ${!textoIN && s.id === actualIN ? 'on' : ''}" onclick="irIN('${s.id}')">${escaparHTML(s.nombre)}</button>`).join('');
}

function filaIN(p, s){
  const hoy = hoyLetraIN();
  const noEstaHoy = p.dias && !tieneDia(p.dias, hoy);
  const dias = p.dias || p.carone
    ? `<div class="in-dias" title="Días que trabaja">${IN_DIAS.map(d => {
        const cls = tieneDia(p.carone, d) ? 'c' : tieneDia(p.dias, d) ? 't' : '';
        return `<span class="${cls} ${d === hoy ? 'hoy' : ''}">${d}</span>`;
      }).join('')}</div>`
    : '';
  const uso = p.cel && IN_USOS[p.uso] ? `<span class="in-uso ${p.uso}">${IN_USOS[p.uso]}</span>` : '';
  return `
    <div class="in-fila ${noEstaHoy ? 'in-hoy-no' : ''}">
      <div class="in-persona">
        <b>${escaparHTML(p.nombre)}${noEstaHoy ? '<span class="in-tag-no">Hoy no está</span>' : ''}</b>
        <span>${escaparHTML(p.cargo)}</span>
        ${p.nota ? `<span class="in-nota">${escaparHTML(p.nota)}</span>` : ''}
      </div>
      <div class="in-int ${p.interno ? '' : 'vacio'}">${p.interno ? escaparHTML(p.interno) : 'sin interno'}</div>
      <div class="in-cel">${p.cel ? `<b>📱 ${escaparHTML(p.cel)}</b>${uso}` : ''}
        ${p.mail ? `<b style="font-weight:600;font-size:12px">✉️ ${escaparHTML(p.mail)}</b>` : ''}</div>
      <div class="in-dias-col">${dias}</div>
      <div class="in-horario">${escaparHTML(p.horario)}</div>
    </div>`;
}

function irIN(id){
  if (sinGuardarIN && !confirmarDescarteIN()) return;
  actualIN = id;
  textoIN = '';
  const b = document.getElementById('inBuscar'); if (b) b.value = '';
  edicionIN = null;
  sinGuardarIN = false;
  renderIN();
}

function buscarIN(t){ textoIN = t.trim(); renderIN(); }


/* ========== Edición (admin) ========== */

async function iniciarAdminIN(clave){
  claveAdmin = clave;
  const res = await llamarAdmin('verificarClave').catch(() => ({ ok: false, error: 'Sin conexión' }));
  if (!res.ok){
    claveAdmin = '';
    datosAdminListos(false);
    try { sessionStorage.removeItem(CLAVE_SESION); } catch(e){}
    avisoIN('mal', '🔐 No se pudo entrar en modo admin: ' + escaparHTML(String(res.error || 'clave incorrecta').replace(/\.$/, '')) + '.');
    return;
  }
  document.body.classList.add('in-modo-admin');
}

/* Dibuja la tabla de edición. Se llama SOLO al entrar a una sucursal, al descartar y cuando
   llegan datos del servidor. Mientras se edita no se vuelve a llamar (regla 3 de hub.js). */
function renderEdicionIN(){
  const s = sucursalIN(actualIN);
  const cont = document.getElementById('inLista');
  if (!s){ cont.innerHTML = '<div class="in-vacio">Todavía no hay sucursales cargadas.</div>'; return; }
  if (!edicionIN || edicionIN.id !== s.id){ edicionIN = copiaDe(s); baseIN = copiaDe(s); }
  const e = edicionIN;
  const conCarOne = conCarOneIN();

  cont.innerHTML = `
    <div class="in-suc-head"><h2>${escaparHTML(e.nombre)}</h2>
      <label class="in-central">Teléfono central <input class="in-tel" value="${escaparHTML(e.tel)}" oninput="editarTelIN(this.value)"></label></div>
    <div class="in-tabla-wrap"><table class="in-tabla">
      <thead><tr><th>Área</th><th>Nombre</th><th>Cargo</th><th>Interno</th><th>Celular</th><th>¿Se da el celular?</th>
        <th>Días que trabaja</th>${conCarOne ? '<th>Días en Car One</th>' : ''}<th>Horario</th><th>Mail</th><th>Nota</th><th></th></tr></thead>
      <tbody id="inFilas" oninput="cambioIN(event)" onchange="cambioIN(event)" onclick="clicIN(event)">${e.personas.map(filaEdicionIN).join('')}</tbody>
    </table></div>
    <datalist id="inAreas">${IN_AREAS.map(a => `<option value="${a}">`).join('')}</datalist>
    <div class="in-acciones">
      <button type="button" class="cr-btn-sec" onclick="agregarIN()">＋ Agregar persona</button>
      <button type="button" class="cr-btn" id="inGuardar" onclick="guardarIN()">Guardar cambios</button>
      <button type="button" class="cr-btn-sec" id="inDescartar" onclick="descartarIN()" ${sinGuardarIN ? '' : 'hidden'}>Descartar cambios</button>
      <span class="in-sin-guardar" id="inSinGuardar">${sinGuardarIN ? '● Hay cambios sin guardar' : ''}</span>
    </div>`;
}

function conCarOneIN(){ return !!edicionIN && IN_CON_CAR_ONE.indexOf(edicionIN.id) >= 0; }

/* Una fila de la tabla. Cada campo lleva data-c con el nombre del dato que cambia. */
function filaEdicionIN(p){
  const usos = [['', '— elegir —']].concat(Object.keys(IN_USOS).map(k => [k, IN_USOS[k]]));
  const txt = (c, ancho, extra) => `<td><input data-c="${c}" value="${escaparHTML(p[c])}" style="${ancho}" ${extra || ''}></td>`;
  const dias = (c, clase) => `<td><div class="in-ed-dias ${clase}" data-c="${c}">${IN_DIAS.map(d =>
    `<button type="button" data-dia="${d}" class="${tieneDia(p[c], d) ? 'on' : ''}">${d}</button>`).join('')}</div></td>`;
  return `<tr>
      ${txt('area', 'width:120px', 'list="inAreas"')}
      ${txt('nombre', 'width:160px')}
      ${txt('cargo', 'width:160px')}
      ${txt('interno', 'width:66px')}
      ${txt('cel', 'width:110px')}
      <td><select data-c="uso" style="width:150px">${usos.map(u =>
        `<option value="${u[0]}" ${u[0] === p.uso ? 'selected' : ''}>${u[1]}</option>`).join('')}</select></td>
      ${dias('dias', '')}
      ${conCarOneIN() ? dias('carone', 'c') : ''}
      ${txt('horario', 'width:110px', 'placeholder="ej: 9 a 18hs"')}
      ${txt('mail', 'width:150px')}
      ${txt('nota', 'min-width:150px')}
      <td><button type="button" class="in-x" data-quitar title="Quitar">✕</button></td>
    </tr>`;
}

/* Número de persona de un elemento de la tabla: la posición de su fila en ese momento */
function personaDeIN(el){
  const tr = el.closest('tr');
  return Array.prototype.indexOf.call(tr.parentNode.children, tr);
}

/* Avisa que hay cambios sin guardar, sin redibujar nada */
function marcarCambioIN(){
  sinGuardarIN = true;
  document.getElementById('inDescartar').hidden = false;
  document.getElementById('inSinGuardar').textContent = '● Hay cambios sin guardar';
}

/* Texto y "¿Se da el celular?": se anota el dato y listo (el casillero ya muestra lo escrito) */
function cambioIN(ev){
  const c = ev.target.dataset.c;
  if (!c || !edicionIN || !/^(INPUT|SELECT)$/.test(ev.target.tagName)) return;   // sin borrador: eventos que llegan tarde
  edicionIN.personas[personaDeIN(ev.target)][c] = ev.target.value;
  marcarCambioIN();
}

/* Días y quitar: se anota el dato y se cambia solo el botón o la fila tocada */
function clicIN(ev){
  const b = ev.target.closest('button');
  if (!b || !edicionIN) return;
  const i = personaDeIN(b);
  if (b.dataset.dia){
    const campo = b.parentNode.dataset.c;
    const p = edicionIN.personas[i];
    const set = new Set(String(p[campo] || '').split(' ').filter(Boolean));
    set.has(b.dataset.dia) ? set.delete(b.dataset.dia) : set.add(b.dataset.dia);
    p[campo] = IN_DIAS.filter(x => set.has(x)).join(' ');
    b.classList.toggle('on', set.has(b.dataset.dia));
    marcarCambioIN();
  } else if (b.hasAttribute('data-quitar')){
    edicionIN.personas.splice(i, 1);
    b.closest('tr').remove();
    marcarCambioIN();
  }
}

function editarTelIN(valor){ edicionIN.tel = valor; marcarCambioIN(); }

/* Agregar: se suma la persona al borrador y se agrega SOLO su fila al final */
function agregarIN(){
  const ultima = edicionIN.personas[edicionIN.personas.length - 1];
  const p = { area: ultima ? ultima.area : '', nombre: '', cargo: '', interno: '', cel: '', uso: '',
    dias: 'L M X J V', carone: '', horario: ultima ? ultima.horario : '', mail: '', nota: '' };
  edicionIN.personas.push(p);
  const filas = document.getElementById('inFilas');
  filas.insertAdjacentHTML('beforeend', filaEdicionIN(p));
  filas.lastElementChild.querySelector('[data-c="nombre"]').focus();
  marcarCambioIN();
}

function descartarIN(){ edicionIN = null; baseIN = null; sinGuardarIN = false; renderIN(); }
function confirmarDescarteIN(){ return confirm('Hay cambios sin guardar en ' + edicionIN.nombre + '. ¿Descartarlos?'); }

/* Guardar: se manda el borrador + la base. El servidor devuelve la sección recién leída y se rearma con eso. */
async function guardarIN(){
  const b = document.getElementById('inGuardar');
  b.disabled = true; b.textContent = 'Guardando…';
  const res = await llamarAdmin('guardarInternos', Object.assign({}, edicionIN, { base: baseIN }))
    .catch(() => ({ ok: false, error: 'Sin conexión' }));
  if (!res.ok){
    b.disabled = false; b.textContent = 'Guardar cambios';
    avisoIN('mal', errorAdmin(res));
    return;
  }
  ponerDatosIN(res.datos.fresco.sucursales);
  avisoIN('ok', res.datos.ensayo ? '✓ Ensayo: todo bien (no se guardó nada).' : '✓ Guardado. Ya lo ve todo el equipo.');
}

window.addEventListener('beforeunload', e => { if (sinGuardarIN){ e.preventDefault(); e.returnValue = ''; } });


/* ========== Arranque ========== */

document.addEventListener('DOMContentLoaded', async () => {
  const clave = tomarClaveDeURL();
  if (clave){ datosAdminListos(false); await iniciarAdminIN(clave); }
  cargarIN();
});
