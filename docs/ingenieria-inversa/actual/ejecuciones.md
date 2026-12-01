# Comprobaciones aisladas de fase 01

Windows, PowerShell, Node.js v24.13.0; código de aplicación d9a0153786dec603f433ae0b0ced213d9f472ecb. Ejecutado desde la raíz en proceso efímero, con datos sintéticos, sin inicializar Express, Sequelize, cuentas ni red de proveedores. Código de salida 0. SQLite sólo ejerce la cardinalidad de estas consultas. HTML, descarga, PostgreSQL, navegador y persistencia integrada quedaron sin ejecutar.

<a id="caja"></a>
**Caja.** CP-EVI-01/02/03. Importación directa de ambos helpers. El fondo sintético de 100 no pasa por la apertura real.

<a id="barras"></a>
**Búsqueda de código.** CP-EVI-04. a = ausencia, f = excepción, h = coincidencia. La última columna cuenta las llamadas al doble.

<a id="gramatica"></a>
**Confirmaciones.** CP-EVI-05. Se ejecutó la plantilla extraída del archivo original para cada acción. Seis combinaciones observadas sin renderizar.

<a id="multilote"></a>
**Margen y bajas.** CP-EVI-06. Columnas: unidades vendidas, ingreso, costo, margen, número de bajas, unidades de baja, costo valorizado. Un detalle servido por dos lotes y una baja repartida en dos lotes.

<a id="qr"></a>
**Fecha y serie del comprobante.** CP-EVI-07. Funciones extraídas del módulo original; primer intento exploratorio con corte de función incompleto dio SyntaxError y no ejerció el caso. La versión reproducible usa líneas 5–140.

## Reproducción en PowerShell

Ejecutar desde la raíz en el SHA indicado. El bloque es el contenido exacto del programa usado; puede pasarse a Node por stdin. No requiere paquetes del proyecto.

```powershell
@'
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const local=f=>require(path.resolve(f));
(async()=>{
const {calcularEsperados:s}=local('server/services/caja.service.js'),{calcularMontosCaja:c}=local('client/src/utils/caja.js');
for(const metodo of ['Efectivo','Yape'])for(const anular of [false,true]){
 const mov=[{tipo:'Apertura',metodo:'Efectivo',monto:100},{tipo:'Venta',metodo,monto:7}];
 if(anular)mov.push({tipo:'Anulacion',metodo,monto:7});
 const u=c(mov),v=s(mov),d=[u.efectivo,u.yape],esp=[100+(!anular&&metodo==='Efectivo'?7:0),!anular&&metodo==='Yape'?7:0];
 assert.deepEqual(d,esp);assert.deepEqual(d,[v.monto_esperado_efectivo,v.monto_esperado_yape]);console.log('caja',metodo,anular,...d);
}
const {buscarEnApisExternas}=local('server/services/barcodeService.js');
for(const [serie,esperado,intentos] of [['aaa',false,3],['fff',false,3],['fah',true,3],['haa',true,1]]){
 let n=0;const oldFetch=global.fetch,oldLog=console.log,oldErr=console.error;
 try{
  global.fetch=async()=>{const v=serie[n++];if(v==='f')throw Error('doble');return {ok:true,status:200,json:async()=>v==='h'?{status:1,product:{product_name:'Ensayo'}}:{status:0}}};
  console.log=console.error=()=>{};const r=await buscarEnApisExternas('00000000');
  assert.equal(r.encontrado,esperado);assert.equal(n,intentos);oldLog('barras',serie,r.encontrado,n);
 }finally{global.fetch=oldFetch;console.log=oldLog;console.error=oldErr;}
}
for(const [mod,pag,entidad] of [['productos','Productos','Producto'],['proveedores','Proveedores','Proveedor'],['usuarios','Usuarios','Usuario']]){
 const texto=fs.readFileSync('client/src/modules/'+mod+'/'+pag+'Page.jsx','utf8');
 const linea=texto.split(/\r?\n/).find(x=>x.includes('mostrarExito(')&&x.includes('$'+'{accion}do'));assert.ok(linea);
 for(const accion of ['desactivar','reactivar']){
  const msg=vm.runInNewContext(linea.slice(linea.indexOf(String.fromCharCode(96)),linea.lastIndexOf(String.fromCharCode(96))+1),{accion});
  assert.equal(msg,entidad+' '+accion+'do correctamente');console.log('gramatica',msg);
 }
}
const db=new (require('node:sqlite').DatabaseSync)(':memory:');const p=local('server/presenters/reporte.presenter.js');
const src=fs.readFileSync('server/controllers/reporte.controller.js','utf8').split(/\r?\n/);const q=(i,f)=>src.slice(i-1,f).join('\n').replace('$'+'{condicionFecha}','');
db.exec('CREATE TABLE ventas(id,estado); CREATE TABLE detalle_ventas(id,venta_id,producto_id,cantidad,subtotal); CREATE TABLE productos(id,nombre,marca,categoria_id,costo_promedio); CREATE TABLE categorias(id,nombre); CREATE TABLE entradas_mercaderia(id,costo_unitario); CREATE TABLE bajas_inventario(id,producto_id,motivo,cantidad); CREATE TABLE consumos_lote(detalle_venta_id,baja_id,entrada_id,tipo,cantidad);');
db.exec("INSERT INTO ventas VALUES(1,'Completada'); INSERT INTO detalle_ventas VALUES(1,1,1,2,7); INSERT INTO productos VALUES(1,'Ensayo','Demo',NULL,2); INSERT INTO entradas_mercaderia VALUES(1,2),(2,2); INSERT INTO bajas_inventario VALUES(1,1,'Otro',2); INSERT INTO consumos_lote VALUES(1,NULL,1,'Venta',1),(1,NULL,2,'Venta',1),(NULL,1,1,'Baja',1),(NULL,1,2,'Baja',1);");
const m=p.presentarMargenProducto(db.prepare(q(240,258)).get()),b=p.presentarMerma(db.prepare(q(295,307)).get());
const tot=[m.total_vendido,m.ingreso_total,m.costo_total,m.margen,b.num_bajas,b.cantidad_total,b.costo_valorizado];assert.deepEqual(tot,[4,14,4,10,2,4,4]);console.log('multilote',...tot);db.close();
const code=fs.readFileSync('client/src/utils/comprobante.js','utf8').split(/\r?\n/).slice(4,140).join('\n').replace(/^export /gm,'');
const f=vm.runInNewContext(code+';({validarComprobante,construirNumeroComprobante,calcularDesglose,construirContenidoQR})');
const v={id:9,tipo_comprobante:'Boleta',monto_total:7,detalles:[{cantidad:2,precio:3.5}]},e={nombre:'Ensayo',ruc:'00000000000',direccion:'Local de ensayo',serieBoleta:'B001'};
const n=f.construirNumeroComprobante(v,e),d=f.calcularDesglose(v,.18);
assert.equal(f.validarComprobante(v,e),null);assert.equal(n,'B001-00000009');assert.equal(d.igv.toFixed(2),'1.07');assert.equal(f.calcularDesglose(v,0).inafecta,7);
const n2=f.construirNumeroComprobante(v,{...e,serieBoleta:'B009'});assert.equal(n2,'B009-00000009');
const fecha=new Date('2026-11-30T20:00:00-05:00'),qr=f.construirContenidoQR({venta:v,empresa:e,numero:n,desglose:d,fecha}).split('|')[6],localDate=fecha.toLocaleDateString('es-PE',{timeZone:'America/Lima'});assert.equal(qr,'2026-12-01');console.log('qr',n,n2,d.igv.toFixed(2),qr,localDate);
})().catch(e=>{console.error(e.message);process.exitCode=1});

'@ | node --disable-warning=ExperimentalWarning -
```

## Salida observada

```text
caja Efectivo false 107 0
caja Efectivo true 100 0
caja Yape false 100 7
caja Yape true 100 0
barras aaa false 3
barras fff false 3
barras fah true 3
barras haa true 1
gramatica Producto desactivardo correctamente
gramatica Producto reactivardo correctamente
gramatica Proveedor desactivardo correctamente
gramatica Proveedor reactivardo correctamente
gramatica Usuario desactivardo correctamente
gramatica Usuario reactivardo correctamente
multilote 4 14 4 10 2 4 4
qr B001-00000009 B009-00000009 1.07 2026-12-01 30/11/2026
```
