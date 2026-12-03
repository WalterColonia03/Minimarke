#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';

const verbs = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);
const planFile = 'docs/PLANIFICACION_VIVA.md';
const testRoots = ['tests/unit', 'tests/integration', 'tests/e2e'];
const unique = (items) => [...new Set(items)].sort();
const key = (verb, url) => verb.toUpperCase() + ' ' + url;
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
function files(root, folder, accept) {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => {
    const name = folder + '/' + entry.name;
    return entry.isDirectory() ? files(root, name, accept) : accept.test(name) ? [name] : [];
  }).sort();
}
function walk(node, visit, parents = []) {
  if (!node || typeof node.type !== 'string') return;
  visit(node, parents);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit, [...parents, node]));
    else if (value?.type) walk(value, visit, [...parents, node]);
  }
}
const ast = (root, file) => parse(read(root, file), { sourceType: 'unambiguous', plugins: ['jsx'] }).program;
const member = (node, name) => node?.type === 'MemberExpression' && node.object.name === name;
const endpointPath = (prefix, sub) => prefix + (sub === '/' ? '' : sub);

function apiInventory(root) {
  const endpoints = new Map();
  const imports = new Map();
  function add(endpoint, source) {
    if (endpoints.has(endpoint)) throw Error('Endpoint duplicado ' + endpoint);
    endpoints.set(endpoint, source);
  }
  walk(ast(root, 'server/app.js'), node => {
    if (node.type === 'VariableDeclarator' && node.init?.callee?.name === 'require') {
      const relative = node.init.arguments[0]?.value;
      if (relative?.startsWith('./routes/')) imports.set(node.id.name, 'server/' + relative.slice(2).replace(/(?:\.js)?$/, '.js'));
    }
    if (node.type !== 'CallExpression' || !member(node.callee, 'app')) return;
    const [url, handler] = node.arguments;
    if (!url?.value?.startsWith?.('/api/')) return;
    const verb = node.callee.property.name;
    if (verbs.has(verb)) add(key(verb, url.value), 'server/app.js');
    if (verb !== 'use') return;
    const file = imports.get(handler?.name);
    if (!file) throw Error('Montaje API no resuelto ' + url.value);
    walk(ast(root, file), call => {
      if (call.type !== 'CallExpression' || !member(call.callee, 'router')) return;
      const method = call.callee.property.name;
      if (method === 'use') return;
      if (!verbs.has(method) || call.arguments[0]?.type !== 'StringLiteral') throw Error('Declaración de router no resuelta en ' + file);
      add(key(method, endpointPath(url.value, call.arguments[0].value)), file);
    });
  });
  return endpoints;
}
function routeInventory(root) {
  const routes = new Map();
  walk(ast(root, 'client/src/App.jsx'), node => {
    if (node.type !== 'JSXOpeningElement' || node.name.name !== 'Route') return;
    const attrs = Object.fromEntries(node.attributes.map(a => [a.name.name, a.value]));
    if (!('path' in attrs) && !('index' in attrs)) return;
    if (attrs.path && attrs.path.type !== 'StringLiteral') throw Error('Ruta React dinámica sin resolver');
    const raw = attrs.path?.value || '/';
    const url = raw === '*' || raw.startsWith('/') ? raw : '/' + raw;
    let component;
    walk(attrs.element, el => {
      if (el.type === 'JSXOpeningElement' && el.name.name !== 'PrivateRoute') component = el.name.name;
    });
    if (!component || routes.has(url)) throw Error('Ruta React ambigua o duplicada ' + url);
    routes.set(url, component);
  });
  return routes;
}

// Solo un parámetro de Express puede casar con un segmento dinámico del cliente.
// Las alternativas literales (p. ej., desactivar/reactivar) se resuelven por separado.
function urlPatterns(node, bindings) {
  if (node.type === 'StringLiteral') return [node.value];
  if (node.type !== 'TemplateLiteral') throw Error('URL de cliente sin resolver en línea ' + node.loc.start.line);
  let result = [node.quasis[0].value.cooked];
  node.expressions.forEach((expr, i) => {
    const value = expr.type === 'Identifier' ? bindings.get(expr.name) : expr;
    const options = value?.type === 'ConditionalExpression' &&
      [value.consequent, value.alternate].every(n => n.type === 'StringLiteral')
      ? [value.consequent.value, value.alternate.value] : [':param'];
    result = result.flatMap(start => options.map(option => start + option + node.quasis[i + 1].value.cooked));
  });
  return result;
}
function clientInventory(root, api) {
  const controls = new Map();
  const patterns = new Map([...api.keys()].map(endpoint => [endpoint.replace(/:\w+/g, ':param'), endpoint]));
  for (const file of files(root, 'client/src', /\.jsx?$/)) {
    const program = ast(root, file);
    const clients = new Set();
    const bindings = new Map();
    walk(program, node => {
      if (node.type === 'ImportDeclaration' && node.source.value.endsWith('/utils/axios')) {
        node.specifiers.filter(s => s.type === 'ImportDefaultSpecifier').forEach(s => clients.add(s.local.name));
      }
      if (node.type === 'VariableDeclarator' && node.id.name) bindings.set(node.id.name, node.init);
      if (node.type === 'AssignmentPattern' && clients.has(node.right?.name)) clients.add(node.left.name);
    });
    walk(program, (node, parents) => {
      if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || !clients.has(node.callee.object.name)) return;
      const method = node.callee.property.name;
      if (!verbs.has(method)) throw Error('Cliente HTTP sin resolver en ' + file + ':' + node.loc.start.line);
      const names = parents.filter(parent => parent.type === 'FunctionDeclaration' || parent.type === 'VariableDeclarator' &&
        ['ArrowFunctionExpression', 'FunctionExpression', 'CallExpression'].includes(parent.init?.type) &&
        !parent.init?.callee?.object).map(parent => parent.id?.name).filter(Boolean);
      const control = file.slice('client/src/'.length) + '#' + names.join('.');
      for (const pattern of urlPatterns(node.arguments[0], bindings)) {
        const call = key(method, '/api' + pattern.split('?')[0]);
        const endpoint = patterns.get(call);
        if (!endpoint) throw Error('Control sin endpoint ' + control + ' → ' + call);
        if (!controls.has(control)) controls.set(control, new Set());
        controls.get(control).add(endpoint);
      }
    });
  }
  return controls;
}
export function collectInventory(root) {
  const api = apiInventory(root);
  const tables = new Set();
  for (const file of files(root, 'scripts/db/migrations', /(?<!\.down)\.sql$/)) {
    const sql = read(root, file).replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const create of sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/gi)) tables.add(create[1]);
    for (const drop of sql.matchAll(/\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?"?(\w+)"?/gi)) tables.delete(drop[1]);
  }
  return {
    api, ui: routeInventory(root), controls: clientInventory(root, api), tables,
    tests: new Set(testRoots.flatMap(dir => files(root, dir, /\.(test|spec)\.m?js$/))),
  };
}

function section(plan, name) {
  const start = plan.indexOf('\n### ' + name + ' ');
  if (start < 0) throw Error('Falta la sección ' + name);
  return plan.slice(start + 1).split(/\n#{2,3} /)[0];
}
const cells = line => line.slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replaceAll('`', ''));
const rows = (plan, name) => section(plan, name).split(/\r?\n/).filter(l => l.startsWith('|')).slice(2).map(cells);
const list = s => s.split(',').map(v => v.trim()).filter(Boolean);

export function verifyPlan(inventory, plan) {
  const errors = [];
  function same(label, expected, actual) {
    for (const value of expected) if (!actual.has(value)) errors.push(label + ' sin vínculo: ' + value);
    for (const value of actual) if (!expected.has(value)) errors.push(label + ' desconocido: ' + value);
  }
  const apiById = new Map();
  const docsApi = new Set();
  for (const [id, endpoint, source] of rows(plan, '5.3')) {
    if (!/^\d+$/.test(id) || apiById.has(id) || docsApi.has(endpoint)) errors.push('API duplicada o ID inválido: ' + id);
    apiById.set(id, endpoint);
    docsApi.add(endpoint);
    const file = inventory.api.get(endpoint);
    if (file && source !== file && source !== path.posix.basename(file)) errors.push('Archivo de ruta erróneo: ' + endpoint);
  }
  same('API', new Set(inventory.api.keys()), docsApi);
  const ui = new Set();
  for (const [, route, component] of rows(plan, '5.2')) {
    if (ui.has(route) || component?.split(/\s+/)[0] !== inventory.ui.get(route)) errors.push('Componente/ruta UI incorrecto: ' + route);
    ui.add(route);
  }
  same('UI', new Set(inventory.ui.keys()), ui);

  const actualEdges = new Set();
  for (const [control, endpoints] of inventory.controls) for (const endpoint of endpoints) actualEdges.add(control + ' → ' + endpoint);
  const docEdges = new Set();
  for (const [control, ids] of rows(plan, '5.4')) {
    for (const id of list(ids)) docEdges.add(control + ' → ' + (apiById.get(id) || '#' + id));
  }
  same('Control/API', actualEdges, docEdges);

  const rules = new Set([
    ...[...plan.matchAll(/^\| \*\*`(INV-\d+)`\*\*/gm)].map(m => m[1]),
    ...[...plan.matchAll(/^- \*\*(4\.\d+) /gm)].map(m => m[1]),
    ...[...plan.matchAll(/^- \*\*\[(NOR-[A-Z]+)\] /gm)].map(m => m[1]),
  ]);
  const linked = { api: new Set(), rules: new Set(), tables: new Set(), tests: new Set() };
  const forward = new Set();
  const reverse = new Set();
  const operations = new Set();
  function connect(edges, operation, type, reference) {
    const edge = operation + ' → ' + type + ' ' + reference;
    if (edges.has(edge)) errors.push('Vínculo duplicado: ' + edge);
    edges.add(edge);
  }
  for (const [name, ids, ruleIds, tables, tests] of rows(plan, '5.5')) {
    if (![name, ids, ruleIds, tables, tests].every(v => v?.trim())) {
      errors.push('Fila de relaciones incompleta: ' + name);
      continue;
    }
    const operation = name.split(' · ')[0];
    if (operations.has(operation)) errors.push('Operación duplicada: ' + operation);
    operations.add(operation);
    for (const [type, values] of Object.entries({ API: ids, Regla: ruleIds, Tabla: tables, Suite: tests })) {
      for (const value of list(values)) connect(forward, operation, type, value);
    }
    for (const id of list(ids)) linked.api.add(apiById.get(id) || '#' + id);
    for (const rule of list(ruleIds)) linked.rules.add(rule);
    for (const table of list(tables)) linked.tables.add(table);
    for (const file of list(tests)) linked.tests.add('tests/' + file);
  }
  for (const [type, refs, names] of rows(plan, '5.6')) {
    for (const name of list(names)) {
      for (const ref of list(refs)) connect(reverse, name, type, ref);
    }
  }
  same('Enlace de operación', forward, reverse);
  same('API/reglas', docsApi, linked.api);
  same('Regla', rules, linked.rules);
  same('Tabla SQL', inventory.tables, linked.tables);
  same('Suite', inventory.tests, linked.tests);

  // Las referencias concretas fuera de las matrices también son promesas comprobables.
  // Las abreviaturas de familia con * o llaves quedan solo en el texto descriptivo.
  for (const match of plan.matchAll(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\/api\/[\w/.:*{},-]+)/g)) {
    const url = match[2].split('?')[0];
    if (!/[*{]/.test(url) && !inventory.api.has(key(match[1], url))) errors.push('Referencia API inexistente: ' + match[0]);
  }
  const historical = 'tests/historias/HU-VEN-03.test.mjs';
  for (const match of plan.matchAll(/(?:^|[^\w/])(?:\.\.\/)?(tests\/[\w./-]+\.(?:test|spec)\.m?js)\b/gm)) {
    if (match[1] !== historical && !inventory.tests.has(match[1])) errors.push('Referencia a prueba inexistente: ' + match[1]);
  }
  return {
    totalApiEndpoints: inventory.api.size, totalUiRoutes: inventory.ui.size, controlApiEdges: actualEdges.size,
    rules: rules.size, tables: inventory.tables.size, suites: inventory.tests.size, operationEdges: forward.size,
    orphanCount: unique(errors).length,
    errors: unique(errors),
  };
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const root = process.cwd();
    const result = verifyPlan(collectInventory(root), read(root, planFile));
    console.log(JSON.stringify(result, null, 2));
    if (result.orphanCount) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
