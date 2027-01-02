'use strict';
// [campo, etiqueta, tipo]
const F = [
 ['CEDULA','Cédula','text'],['FECHA_NACIMIENTO','Fecha de nacimiento','date'],
 ['EDAD','Edad (automática)','age'],['SEXO','Sexo','list'],['PROCEDENCIA','Procedencia','list'],
 ['ESTADO_CIVIL','Estado civil','list'],['NIVEL_ESTUDIO','Nivel de estudio','list'],
 ['OCUPACION','Ocupación','list'],['DIAGNOSTICO_PRINCIPAL','Diagnóstico principal','list'],
 ['NATURALEZA_ENFERMEDAD','Naturaleza de la enfermedad','list'],['DIAS_REPOSO','Días de reposo','number'],
 ['SISTEMA_ORGANICO','Sistema orgánico','list'],['ESPECIALIDAD_TRATANTE','Especialidad tratante','list'],
 ['NUMERO_PATRONAL','Número patronal','text']];

const load = (k, d) => JSON.parse(localStorage.getItem(k)) || d;
let records = load('records', []), lists = load('lists', {}), draft = load('draft', {}), view = 'form';
const main = document.querySelector('main');

// Ventanas propias de la aplicación.
function dialog(text, buttons) {
  return new Promise(done => {
    const d = el('dialog', {}, el('p', {textContent: text}));
    const close = v => { d.close(); d.remove(); done(v); };
    d.append(el('div', {className: 'row'}, ...buttons.map(([t, v, cls]) => button(t, () => close(v), cls))));
    d.oncancel = e => { e.preventDefault(); close(false); };
    document.body.append(d);
    d.showModal();
  });
}
const msg = text => dialog(text, [['Aceptar', true]]);
const ask = text => dialog(text, [['Cancelar', false, 'sec'], ['Aceptar', true]]);

const SERVIDOR = 'https://ivss-consulta.cavivas.workers.dev';
const ivss = () => { const c = load('ivss', {}); return {url: c.url || SERVIDOR, clave: c.clave || '', hoja: c.hoja || ''}; };

function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { msg('No se guardó. Libere espacio en el teléfono.'); return false; }
}
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
const button = (text, onclick, cls = '') => el('button', {type: 'button', className: 'btn ' + cls, textContent: text, onclick});

function age(birth, ref) {
  if (!birth) return '';
  const b = new Date(birth + 'T00:00'), r = new Date(ref || Date.now());
  let a = r.getFullYear() - b.getFullYear();
  if (r < new Date(r.getFullYear(), b.getMonth(), b.getDate())) a--;
  return b > r ? '' : String(a);
}

function show(v) {
  view = v;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  main.replaceChildren();
  ({form: showForm, list: showList, conf: showConf})[v]();
  scrollTo(0, 0);
}

function showForm() {
  const form = el('form'), inputs = {};
  // Orden en pantalla. El CSV mantiene el orden de la tabla original.
  const patient = ['CEDULA','FECHA_NACIMIENTO','EDAD','SEXO','PROCEDENCIA','ESTADO_CIVIL','NIVEL_ESTUDIO','OCUPACION','NUMERO_PATRONAL'];
  const group = (title, cls) => el('fieldset', {className: cls}, el('legend', {textContent: title}));
  const pac = group('Datos del paciente', ''), dx = group('Datos del diagnóstico', 'dx');
  form.append(pac, dx);
  const ordered = [...patient.map(k => F.find(f => f[0] === k)), ...F.filter(f => !patient.includes(f[0]))];
  for (const [k, label, type] of ordered) {
    let i;
    const opts = lists[k] || [];
    if (type === 'list' && opts.length) {
      const all = draft[k] && !opts.includes(draft[k]) ? [...opts, draft[k]] : opts;
      i = el('select', {}, el('option', {value: '', textContent: 'Seleccione'}), ...all.map(o => el('option', {value: o, textContent: o})));
    } else {
      i = el('input', {type: type === 'date' || type === 'number' ? type : 'text', autocomplete: 'off'});
      if (type === 'number') Object.assign(i, {min: 0, step: 1, inputMode: 'numeric'});
      if (type === 'age') i.readOnly = true;
    }
    i.required = type !== 'age' && k !== 'NUMERO_PATRONAL';
    i.value = draft[k] || '';
    inputs[k] = i;
    (patient.includes(k) ? pac : dx).append(el('label', {}, label.replace(' (automática)', ''), i));
  }
  const update = () => {
    inputs.EDAD.value = age(inputs.FECHA_NACIMIENTO.value, draft._creado);
    for (const [k] of F) draft[k] = inputs[k].value;
    save('draft', draft);
  };
  form.oninput = update;

  // Consulta del número patronal mediante el servidor configurado.
  const estado = el('p', {});
  async function buscar(manual) {
    const conf = ivss(), num = inputs.NUMERO_PATRONAL;
    const c = /^([VE])?[-\s]?(\d{4,10})$/.exec(inputs.CEDULA.value.replace(/\./g, '').trim().toUpperCase());
    const fecha = inputs.FECHA_NACIMIENTO.value;
    const decir = t => { estado.textContent = t; };
    if (!c || fecha < '1900') return manual && decir('Escriba la cédula y la fecha de nacimiento.');
    if (!conf.url || !conf.clave) return manual && decir('Falta el servidor o la clave en Configurar.');
    if (num.value && !manual) return;
    if (!navigator.onLine) return decir('Sin internet. Deje el número vacío.');
    const cedula = inputs.CEDULA.value;
    const vigente = () => form.isConnected && inputs.CEDULA.value === cedula && inputs.FECHA_NACIMIENTO.value === fecha;
    decir('Buscando en el IVSS…');
    try {
      const r = await fetch(conf.url, {method: 'POST', headers: {'content-type': 'application/json', 'x-clave': conf.clave},
        body: JSON.stringify({nacionalidad: c[1] || 'V', cedula: c[2], fecha}), signal: AbortSignal.timeout(30000)});
      const d = await r.json();
      if (!vigente()) return;
      if (d.numero) { num.value = d.numero; update(); decir('Número encontrado.'); }
      else decir(d.error || 'El IVSS no devolvió un número.');
    } catch { if (vigente()) decir('No se pudo conectar con el servidor.'); }
  }
  inputs.CEDULA.onchange = inputs.FECHA_NACIMIENTO.onchange = () => {
    inputs.NUMERO_PATRONAL.value = ''; update(); estado.textContent = ''; buscar(false);
  };
  pac.append(estado, button('Buscar número patronal', () => buscar(true), 'sec'));
  form.onsubmit = async e => {
    e.preventDefault();
    update();
    if (F.some(([k]) => k !== 'NUMERO_PATRONAL' && !draft[k].trim())) return msg('Complete todos los campos. Revise la fecha de nacimiento.');
    draft.CEDULA = draft.CEDULA.trim().toUpperCase();
    const id = draft._id || Date.now() + '-' + Math.random().toString(36).slice(2);
    if (records.some(r => r._id !== id && r.CEDULA === draft.CEDULA) && !await ask('Esta cédula ya existe. ¿Guardar otro registro?')) return;
    const previo = records.find(r => r._id === id);
    const rec = {...draft, _id: id, _creado: draft._creado || new Date().toISOString(), sent: previo?.sent || previo?.env === true};
    delete rec.env;
    const next = records.some(r => r._id === id) ? records.map(r => r._id === id ? rec : r) : [...records, rec];
    if (!save('records', next)) return;
    records = next; draft = {}; save('draft', draft);
    msg('Registro guardado.');
    enviar(false);
    show('form');
  };
  form.append(el('button', {className: 'btn', textContent: 'Guardar registro'}),
    button('Borrar formulario', async () => { if (await ask('¿Borrar el formulario?')) { draft = {}; save('draft', draft); show('form'); } }, 'sec'));
  main.append(form);
  inputs.EDAD.value = age(draft.FECHA_NACIMIENTO, draft._creado);
}

async function download(name, text, type) {
  // Si el navegador lo permite, pregunta dónde guardar.
  if (window.showSaveFilePicker) {
    const ext = name.slice(name.lastIndexOf('.'));
    try {
      const h = await showSaveFilePicker({suggestedName: name, types: [{accept: {[type.split(';')[0]]: [ext]}}]});
      const w = await h.createWritable();
      await w.write(new Blob([text], {type}));
      await w.close();
      msg('Archivo guardado.');
    } catch (e) {
      if (e.name !== 'AbortError') msg('No se guardó el archivo. Intente otra vez.');
    }
    return;
  }
  const a = el('a', {href: URL.createObjectURL(new Blob([text], {type})), download: name});
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const today = () => new Date().toLocaleDateString('sv');

function cell(v) {
  v = String(v ?? '');
  if (/^[=+\-@]/.test(v)) v = "'" + v; // evita fórmulas en Excel
  return '"' + v.replace(/"/g, '""') + '"';
}
function exportCSV() {
  const rows = records.map(r => F.map(([k, , t]) => cell(t === 'date' ? r[k].split('-').reverse().join('/') : r[k])).join(';'));
  download(`pacientes_${today()}.csv`, '\ufeff' + [F.map(f => f[0]).join(';'), ...rows].join('\r\n'), 'text/csv;charset=utf-8');
}

function showList() {
  main.append(el('p', {textContent: `Registros: ${records.length}`}));
  if (records.length) main.append(
    el('p', {textContent: `Sin enviar a Google Sheets: ${records.filter(r => !r.env).length}`}),
    button('Enviar a Google Sheets', () => enviar(true)), button('Exportar a Excel (CSV)', exportCSV, 'sec'));
  for (const [idx, r] of [...records.entries()].reverse()) {
    main.append(el('div', {className: 'card item'},
      el('span', {textContent: `${idx + 1}. ${r.CEDULA}: ${r.DIAGNOSTICO_PRINCIPAL}`}),
        button('Editar', async () => {
          if (draft.CEDULA && !await ask('Hay un formulario sin guardar. ¿Reemplazarlo?')) return;
          draft = {...r}; save('draft', draft); show('form');
        }, 'sec'),
        button('Eliminar', async () => {
          if (!await ask('¿Eliminar el registro? Se borrará en el teléfono y en la hoja.')) return;
          if (enviando) {
            await msg('Espere. Hay un envío en curso.');
            return;
          }
          if (r.sent || r.env) {
            const conf = ivss();
            if (!navigator.onLine || !conf.hoja || !conf.clave) {
              await msg('No se pudo eliminar. El registro se conservó.');
              return;
            }
            enviando = true;
            try {
              const response = await fetch(conf.hoja, {method: 'POST',
                body: JSON.stringify({clave: conf.clave, action: 'delete', id: r._id}),
                signal: AbortSignal.timeout(60000)});
              const data = await response.json();
              if (!data.ok) throw new Error();
            } catch {
              await msg('No se pudo eliminar. El registro se conservó.');
              return;
            } finally {
              enviando = false;
            }
          }
          const next = records.filter(x => x._id !== r._id);
          if (!save('records', next)) return;
          records = next;
          show('list');
        }, 'del')));
  }
}

// Lee un .xlsx sin librerías externas (un .xlsx es un ZIP con XML).
async function unzip(buf) {
  const v = new DataView(buf), dec = new TextDecoder(), files = {};
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('zip');
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true), name = dec.decode(new Uint8Array(buf, p + 46, len));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    files[name] = async () => {
      const data = new Blob([new Uint8Array(buf, start, size)]);
      return method ? new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : data.text();
    };
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

async function readExcel(buf) {
  const files = await unzip(buf);
  const tags = (node, t) => Array.from(node.getElementsByTagName(t));
  const xml = async n => new DOMParser().parseFromString(await files[n](), 'application/xml');
  const text = node => tags(node, 't').map(t => t.textContent).join('');
  const shared = files['xl/sharedStrings.xml'] ? tags(await xml('xl/sharedStrings.xml'), 'si').map(text) : [];
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ').trim().toLowerCase();
  const found = {};
  for (const name of Object.keys(files).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n))) {
    const header = {};
    for (const row of tags(await xml(name), 'row')) {
      for (const c of tags(row, 'c')) {
        const col = c.getAttribute('r').replace(/\d/g, ''), type = c.getAttribute('t');
        const raw = tags(c, 'v')[0]?.textContent ?? '';
        const value = (type === 's' ? shared[raw] : type === 'inlineStr' ? text(c) : raw).trim();
        if (!value) continue;
        if (row.getAttribute('r') === '1') {
          const f = F.find(f => f[2] === 'list' && (norm(f[1]) === norm(value) || norm(f[0]) === norm(value)));
          if (f) header[col] = f[0];
        } else if (header[col]) (found[header[col]] ||= new Set()).add(value);
      }
    }
  }
  return found;
}

// Listas desde la hoja de Google publicada (solo listas, nunca pacientes).
const HOJA = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTEw0UpxPueUTaiEMFlbu0T7R3n-W109SCAaqEZfHBpzhS9IVmxKqzv08KII7x4gGpTaLlG9ok68Qxq/pub?gid=333355105&single=true&output=csv';

function leerCSV(texto) {
  const filas = [[]];
  let valor = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c !== '"') valor += c;
      else if (texto[i + 1] === '"') { valor += '"'; i++; }
      else comillas = false;
    } else if (c === '"') comillas = true;
    else if (c === ',' || c === '\n') {
      filas.at(-1).push(valor.trim()); valor = '';
      if (c === '\n') filas.push([]);
    } else valor += c;
  }
  filas.at(-1).push(valor.trim());
  return filas;
}

function listasDeHoja(texto) {
  const [titulos, ...filas] = leerCSV(texto), found = {};
  titulos.forEach((t, col) => {
    const f = F.find(f => f[2] === 'list' && f[1].toLowerCase() === t.toLowerCase());
    const opciones = [...new Set(filas.map(r => r[col]).filter(Boolean))];
    if (f && opciones.length) found[f[0]] = opciones;
  });
  return found;
}

async function actualizarListas(manual) {
  try {
    const r = await fetch(HOJA + '&t=' + Date.now(), {cache: 'no-store', signal: AbortSignal.timeout(20000)});
    if (!r.ok) throw new Error();
    const found = listasDeHoja(await r.text());
    if (!Object.keys(found).length) throw new Error();
    const next = {...lists, ...found};
    const cambio = JSON.stringify(next) !== JSON.stringify(lists);
    if (cambio && !save('lists', next)) return;
    lists = next;
    if (manual) { await msg('Listas actualizadas.'); show('conf'); }
    else if (cambio && view !== 'list' && !document.activeElement?.matches('input, select, textarea')) show(view);
  } catch { if (manual) msg('No se cargaron las listas. Revise su internet.'); }
}

// Envía a la hoja privada los registros nuevos o editados.
let enviando = false;
async function enviar(manual) {
  const conf = ivss(), pendientes = records.filter(r => !r.env);
  const decir = t => { if (manual) return msg(t); };
  if (enviando) return;
  if (!conf.hoja || !conf.clave) return decir('Falta el enlace de la hoja o la clave en Configurar.');
  if (!pendientes.length) return decir('No hay registros pendientes.');
  enviando = true;
  try {
    if (navigator.onLine) {
      pendientes.forEach(r => { r.sent = true; });
      if (!save('records', records)) return;
    }
    const r = await fetch(conf.hoja, {method: 'POST', body: JSON.stringify({clave: conf.clave, records: pendientes}),
      signal: AbortSignal.timeout(60000)});
    const d = await r.json();
    if (!d.ok) await decir(d.error || 'La hoja no aceptó los datos.');
    else {
      // No marca un registro que cambió durante el envío.
      records = records.map(x => pendientes.includes(x) ? {...x, env: true, sent: true} : x);
      save('records', records);
      await decir(`Registros enviados: ${pendientes.length}`);
      if (view === 'list') show('list');
    }
  } catch { decir('No se pudo enviar. Los registros siguen en el teléfono.'); }
  finally { enviando = false; }
}

function showConf() {
  const excel = el('input', {type: 'file', accept: '.xlsx'});
  excel.onchange = async () => {
    try {
      const found = await readExcel(await excel.files[0].arrayBuffer()), keys = Object.keys(found);
      if (!keys.length) return msg('No encontré opciones. Use los títulos de la plantilla.');
      if (!await ask(`Se reemplazarán ${keys.length} listas. ¿Continuar?`)) return;
      const next = {...lists};
      for (const k of keys) next[k] = [...found[k]];
      if (!save('lists', next)) return;
      lists = next;
      msg('Listas cargadas.');
      show('conf');
    } catch { msg('No pude leer el archivo. Use un archivo .xlsx.'); }
  };
  main.append(button('Actualizar listas desde Google', () => actualizarListas(true)),
    el('label', {}, 'Cargar listas desde Excel', excel));
  const conf = ivss();
  for (const [k, label, type] of [['url', 'Servidor IVSS', 'url'], ['clave', 'Clave del servidor', 'password'], ['hoja', 'Enlace de hoja de pacientes', 'url']]) {
    const i = el('input', {type, value: conf[k] || '', autocomplete: 'off'});
    i.oninput = () => { conf[k] = i.value.trim(); save('ivss', conf); };
    main.append(el('label', {}, label, i));
  }
  main.append(el('p', {textContent: 'Escriba una opción por línea. Si una lista está vacía, el campo acepta texto libre.'}));
  for (const [k, label, type] of F) {
    if (type !== 'list') continue;
    const t = el('textarea', {rows: 3, value: (lists[k] || []).join('\n')});
    t.oninput = () => {
      lists[k] = [...new Set(t.value.split('\n').map(s => s.trim()).filter(Boolean))];
      save('lists', lists);
    };
    main.append(el('label', {}, label, t));
  }
  const file = el('input', {type: 'file', accept: '.json,application/json'});
  file.onchange = async () => {
    try {
      const d = JSON.parse(await file.files[0].text());
      if (!Array.isArray(d.records) || !d.lists) throw 0;
      // une sin borrar: agrega solo registros y opciones nuevas
      const ids = new Set(records.map(r => r._id));
      records = [...records, ...d.records.filter(r => !ids.has(r._id))];
      for (const k in d.lists) lists[k] = [...new Set([...(lists[k] || []), ...d.lists[k]])];
      save('records', records); save('lists', lists);
      // Solo acepta servidores de Cloudflare.
      if (d.ivss?.hoja && !d.ivss.hoja.startsWith('https://script.google.com/')) delete d.ivss.hoja;
      if (d.ivss?.clave && /^https:\/\/[a-z0-9.-]+\.workers\.dev\/?$/.test(d.ivss.url)) save('ivss', d.ivss);
      msg('Respaldo importado.');
      show('list');
    } catch { msg('El archivo no es un respaldo válido.'); }
  };
  main.append(button('Guardar respaldo', () => download(`respaldo_${today()}.json`, JSON.stringify({records, lists, ivss: ivss()}), 'application/json')),
    el('label', {}, 'Importar respaldo', file));
}

document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.v));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
show('form');
actualizarListas(false);
addEventListener('online', () => { actualizarListas(false); enviar(false); });
enviar(false);
