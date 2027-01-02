// Recibe los registros de la aplicación y los guarda en la hoja "Pacientes".
const CAMPOS = ['CEDULA','FECHA_NACIMIENTO','EDAD','SEXO','PROCEDENCIA','ESTADO_CIVIL','NIVEL_ESTUDIO','OCUPACION',
  'DIAGNOSTICO_PRINCIPAL','NATURALEZA_ENFERMEDAD','DIAS_REPOSO','SISTEMA_ORGANICO','ESPECIALIDAD_TRATANTE','NUMERO_PATRONAL'];

function doPost(e) {
  const responder = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const candado = LockService.getScriptLock();
  candado.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents);
    const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave || d.clave !== clave) return responder({error: 'Clave incorrecta'});
    const libro = SpreadsheetApp.getActiveSpreadsheet();
    let hoja = libro.getSheetByName('Pacientes');
    if (!hoja) {
      hoja = libro.insertSheet('Pacientes');
      hoja.appendRow(CAMPOS.concat('ID'));
      hoja.setFrozenRows(1);
    }
    const col = CAMPOS.length + 1;
    if (d.action === 'delete') {
      const id = String(d.id || '');
      if (!id) return responder({error: 'Identificador requerido'});
      if (hoja.getLastRow() > 1) {
        const ids = hoja.getRange(2, col, hoja.getLastRow() - 1, 1).getValues();
        const index = ids.findIndex(fila => String(fila[0]) === id);
        if (index >= 0) hoja.deleteRow(index + 2);
      }
      return responder({ok: true});
    }
    const ids = hoja.getRange(1, col, hoja.getLastRow(), 1).getValues().map(f => String(f[0]));
    d.records.forEach(r => {
      const fila = CAMPOS.map(k => {
        let v = String(r[k] || '');
        if (k === 'EDAD' || k === 'DIAS_REPOSO') return v === '' ? '' : Number(v);
        if (k === 'FECHA_NACIMIENTO') v = v.split('-').reverse().join('/');
        return "'" + v; // guarda como texto: conserva ceros y evita fórmulas
      }).concat("'" + r._id);
      let n = ids.indexOf(String(r._id)) + 1;
      if (!n) { ids.push(String(r._id)); n = ids.length; }
      hoja.getRange(n, 1, 1, col).setValues([fila]);
    });
    return responder({ok: true});
  } catch (err) {
    return responder({error: String(err.message)});
  } finally {
    candado.releaseLock();
  }
}
