import { ENDPOINT, ADMIN_CLIENT_ID } from "../config.js";
import { demoApi } from "./demo.js";

const DEMO = new URLSearchParams(location.search).get("demo") === "1";
const TZ = "America/Asuncion";
const CLAVE_SESION = "provepar-admin-sesion";

// ------------------------------------------------------------------ utilidades DOM

const $ = (s) => document.querySelector(s);

/** Crea un elemento. props: class, text, html (solo svg propio), on*, y atributos. Hijos: nodos, textos, arrays o null. */
function h(tag, props, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "svg") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  agregar(el, hijos);
  return el;
}
function agregar(el, hijos) {
  for (const c of hijos.flat(9)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const ICONOS = {
  mas: '<path d="M12 5v14M5 12h14"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  mapa: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  foto: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
  quitar: '<path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  volver: '<path d="M15 5l-7 7 7 7"/>',
  descargar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  imprimir: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  gps: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
};
const ic = (n) => h("span", { svg: `<svg class="ic" viewBox="0 0 24 24">${ICONOS[n]}</svg>`, style: "display:contents" });

function aviso(texto, error = false) {
  const t = h("div", { class: "toast" + (error ? " error" : ""), role: error ? "alert" : "status", text: texto });
  $("#avisos").append(t);
  setTimeout(() => t.remove(), error ? 6000 : 3500);
}

function iniciales(nombre) {
  const p = String(nombre || "?").trim().split(/\s+/);
  return ((p[0] || "")[0] + ((p[1] || "")[0] || "")).toUpperCase();
}

// ------------------------------------------------------------------ fechas

const hoyIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const sumarDias = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (iso) => new Date(iso + "T12:00:00Z").getUTCDay() || 7; // 1 lunes ... 7 domingo
const DIAS_CORTOS = ["", "lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const fmtFecha = (iso) => iso ? `${DIAS_CORTOS[diaSemana(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
const fmtFechaLarga = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-PY", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
function fmtHoras(h) {
  const min = Math.round((Number(h) || 0) * 60);
  if (!min) return "0 h";
  const hh = Math.floor(min / 60), mm = min % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, "0")}` : `${hh} h`;
}

// ------------------------------------------------------------------ sesión y API

let sesion = null; // { token, exp, usuario }

function leerSesion() {
  try {
    const s = JSON.parse(sessionStorage.getItem(CLAVE_SESION) || "null");
    if (s && s.token && s.exp * 1000 > Date.now() + 60000) return s;
  } catch { /* nada */ }
  return null;
}
function guardarSesion(s) {
  sesion = s;
  try { s ? sessionStorage.setItem(CLAVE_SESION, JSON.stringify(s)) : sessionStorage.removeItem(CLAVE_SESION); } catch { /* nada */ }
}

class ErrorSesion extends Error {}

// Lo último que se vio de cada pantalla, para mostrarlo al instante mientras llega lo nuevo.
// Se guarda en este navegador (por cuenta) y se borra al cerrar sesión o al hacer un cambio.
const CLAVE_GUARDADOS = "provepar-admin-guardados";
const LECTURAS = new Set(["inicio", "personas", "persona", "lugares"]);
const MAX_GUARDADOS = 25;
let guardados = {};      // clave -> { t, r }
let usarGuardados = false; // true mientras se arma una pantalla por primera vez
let usados = [];         // claves que se sirvieron desde lo guardado en esa pasada
let pedirFresco = false; // botón Actualizar: el servidor vuelve a leer la planilla

function cargarGuardados() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_GUARDADOS) || "null");
    guardados = g && g.email && g.email === sesion?.usuario?.email ? g.datos || {} : {};
  } catch { guardados = {}; }
}
function persistirGuardados() {
  const claves = Object.keys(guardados).sort((a, b) => guardados[b].t - guardados[a].t);
  claves.slice(MAX_GUARDADOS).forEach((k) => delete guardados[k]);
  try { localStorage.setItem(CLAVE_GUARDADOS, JSON.stringify({ email: sesion?.usuario?.email || "", datos: guardados })); }
  catch { /* sin lugar: se sigue sin guardar */ }
}
function olvidarGuardados() {
  guardados = {};
  try { localStorage.removeItem(CLAVE_GUARDADOS); } catch { /* nada */ }
}

async function api(op, datos = {}) {
  if (!DEMO && (!sesion || sesion.exp * 1000 < Date.now() + 30000)) {
    cerrarSesion("Tu sesión venció. Volvé a ingresar.");
    throw new ErrorSesion("Sesión vencida.");
  }
  const clave = LECTURAS.has(op) ? op + JSON.stringify(datos) : null;
  if (clave && usarGuardados && guardados[clave]) {
    usados.push(clave);
    return structuredClone(guardados[clave].r);
  }
  const r = await pedir(op, { ...datos, ...(clave && pedirFresco ? { fresco: true } : {}) });
  if (clave) { guardados[clave] = { t: Date.now(), r }; persistirGuardados(); }
  else if (!["sesion", "foto", "reporte", "mapa"].includes(op)) olvidarGuardados(); // hubo un cambio
  return structuredClone(r);
}

async function pedir(op, datos) {
  if (DEMO) {
    const demora = Number(new URLSearchParams(location.search).get("demora")) || 0; // para probar la espera
    if (demora) await new Promise((r) => setTimeout(r, demora));
    return demoApi(op, datos);
  }
  let resp;
  try {
    resp = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      credentials: "omit",
      body: JSON.stringify({ accion: "admin", op, token: sesion.token, ...datos }),
    });
  } catch {
    throw new Error("Sin conexión. Revisá internet y volvé a intentar.");
  }
  if (!resp.ok) throw new Error("El servicio no responde. Probá en un momento.");
  const r = await resp.json().catch(() => { throw new Error("El servicio no responde."); });
  if (!r.ok) {
    if (r.sesion) { cerrarSesion(r.error); throw new ErrorSesion(r.error); }
    throw new Error(r.error || "No se pudo completar la operación.");
  }
  return r;
}

function decodificarJwt(token) {
  const base = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(decodeURIComponent(escape(atob(base))));
}

function esperarGoogle() {
  return new Promise((resolver, rechazar) => {
    let n = 0;
    const t = setInterval(() => {
      if (window.google?.accounts?.id) { clearInterval(t); resolver(); }
      else if (++n > 100) { clearInterval(t); rechazar(new Error("No cargó el ingreso de Google. Revisá la conexión y recargá.")); }
    }, 100);
  });
}

let googleListo = false;
async function mostrarIngreso(mensaje = "") {
  $("#sistema").hidden = true;
  $("#ingreso").hidden = false;
  $("#ingreso-error").textContent = mensaje;
  if (!ADMIN_CLIENT_ID) {
    $("#ingreso-error").textContent = "Falta configurar el acceso con Google (ADMIN_CLIENT_ID en config.js).";
    return;
  }
  try {
    await esperarGoogle();
  } catch (e) { $("#ingreso-error").textContent = e.message; return; }
  if (!googleListo) {
    google.accounts.id.initialize({ client_id: ADMIN_CLIENT_ID, callback: alIngresar, auto_select: true, cancel_on_tap_outside: false });
    googleListo = true;
  }
  $("#boton-google").replaceChildren();
  google.accounts.id.renderButton($("#boton-google"), { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", locale: "es", width: 280 });
  if (!mensaje) google.accounts.id.prompt();
}

async function alIngresar(respuesta) {
  $("#ingreso-error").textContent = "Verificando…";
  try {
    const datos = decodificarJwt(respuesta.credential);
    guardarSesion({ token: respuesta.credential, exp: datos.exp, usuario: null });
    const r = await api("sesion");
    sesion.usuario = r.usuario;
    guardarSesion(sesion);
    entrarAlSistema();
  } catch (e) {
    if (!(e instanceof ErrorSesion)) $("#ingreso-error").textContent = e.message;
  }
}

// Al vencer la sesión se conserva lo guardado (es de esta cuenta); al tocar Salir se borra.
function cerrarSesion(mensaje = "", borrarDatos = false) {
  guardarSesion(null);
  if (borrarDatos) olvidarGuardados();
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  mostrarIngreso(mensaje);
}

function entrarAlSistema() {
  $("#ingreso").hidden = true;
  $("#sistema").hidden = false;
  $("#demo-aviso").hidden = !DEMO;
  cargarGuardados();
  const u = sesion.usuario || {};
  $("#u-nombre").textContent = u.nombre || u.email || "";
  $("#u-email").textContent = u.email || "";
  const av = $("#u-avatar");
  av.replaceChildren(u.foto ? h("img", { src: u.foto, alt: "", referrerpolicy: "no-referrer" }) : iniciales(u.nombre || u.email));
  if (!location.hash) location.hash = "#/inicio";
  else enrutar();
}

// ------------------------------------------------------------------ enrutador

let turno = 0; // descarta respuestas de una pantalla que ya se dejó
const mapas = [];

function limpiarMapas() { while (mapas.length) mapas.pop().remove(); }

function titulo(t, sub = "") {
  $("#titulo").textContent = t;
  $("#subtitulo").textContent = sub;
  document.title = `${t} | Provepar`;
}

/**
 * Muestra la pantalla de la ruta. Si hay datos guardados de la última vez, la arma al instante con ellos
 * y en seguida la vuelve a pedir al servidor: si cambió algo y no se empezó a usar, la reemplaza.
 */
async function enrutar(opciones = {}) {
  if ($("#sistema").hidden) return;
  const partes = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const ruta = partes[0] || "inicio";
  document.querySelectorAll("#menu a").forEach((a) => a.classList.toggle("activo", a.dataset.ruta === ruta));
  const mio = ++turno;
  limpiarMapas();
  const vista = $("#vista");
  vista.replaceChildren(h("div", { class: "cargando", text: "Cargando…" }));
  const vistas = { inicio: vistaInicio, personas: partes[1] ? () => vistaFicha(partes[1]) : vistaPersonas, lugares: vistaLugares,
    marcaciones: vistaMarcaciones, reportes: vistaReportes };
  const armar = async (conGuardados) => {
    usarGuardados = conGuardados; usados = []; pedirFresco = !!opciones.fresco;
    try {
      const nodo = await (vistas[ruta] || vistaInicio)();
      return { nodo, usados: usados.slice(), pendientes: despuesDeMostrar.splice(0) };
    } finally { usarGuardados = false; pedirFresco = false; }
  };
  const mostrar = ({ nodo, pendientes }, arriba) => {
    limpiarMapas();
    const y = window.scrollY;
    vista.replaceChildren(nodo);
    window.scrollTo(0, arriba ? 0 : y);
    pendientes.forEach((f) => f());
  };
  try {
    const primera = await armar(!opciones.fresco);
    if (mio !== turno) return;
    mostrar(primera, true);
    if (primera.usados.length) await refrescar(mio, primera.usados, armar, mostrar);
  } catch (e) {
    if (mio !== turno || e instanceof ErrorSesion) return;
    vista.replaceChildren(h("div", { class: "tarjeta" }, h("div", { class: "vacio" }, e.message,
      h("div", { style: "margin-top:12px" }, h("button", { class: "btn sec", onclick: () => enrutar(), text: "Reintentar" })))));
  }
}
const despuesDeMostrar = [];

/** Vuelve a armar la pantalla con datos nuevos; solo la reemplaza si cambiaron y la persona no empezó a usarla. */
async function refrescar(mio, claves, armar, mostrar) {
  const vista = $("#vista"), boton = $("#actualizar"), sub = $("#subtitulo");
  const antes = claves.map((k) => JSON.stringify(guardados[k]?.r ?? null));
  let tocada = false;
  const marcar = () => { tocada = true; };
  ["pointerdown", "keydown", "input"].forEach((ev) => vista.addEventListener(ev, marcar, { once: true, capture: true }));
  boton.classList.add("girando");
  const subOriginal = sub.textContent;
  sub.textContent = (subOriginal ? subOriginal + " · " : "") + "actualizando…";
  try {
    const nueva = await armar(false);
    if (mio !== turno) return;
    const cambio = claves.some((k, i) => JSON.stringify(guardados[k]?.r ?? null) !== antes[i]);
    if (cambio && !tocada) mostrar(nueva, false);
    else if (cambio) aviso("Hay datos nuevos: tocá Actualizar para verlos.");
  } catch (e) {
    if (mio === turno && !(e instanceof ErrorSesion)) aviso("No se pudo actualizar: se muestran los últimos datos.", true);
  } finally {
    ["pointerdown", "keydown", "input"].forEach((ev) => vista.removeEventListener(ev, marcar, { capture: true }));
    if (mio === turno) {
      boton.classList.remove("girando");
      if (sub.textContent.endsWith("actualizando…")) sub.textContent = sub.textContent.replace(/( · )?actualizando…$/, "");
    }
  }
}

// ------------------------------------------------------------------ piezas comunes

function chipEstado(estado) {
  const e = String(estado || "");
  let c = "";
  if (e === "En turno") c = "verde";
  else if (e === "No marcó") c = "rojo";
  else if (e === "Sin marcar") c = "ambar";
  else if (["Sin sitio asignado", "Libre hoy", "Según turno", "Inactivo", ""].includes(e)) c = "gris";
  const texto = e === "Sin sitio asignado" ? "Sin lugar asignado" : (e || "—");
  return h("span", { class: "chip " + c, text: texto });
}
const chipTarde = (min) => min !== "" && min != null && Number(min) > 0 ? h("span", { class: "chip ambar", text: `Tarde ${min} min` }) : null;
const chipEnLugar = (v) => v === "SI" ? h("span", { class: "chip verde", text: "En su lugar" }) : v === "NO" ? h("span", { class: "chip rojo", text: "Fuera" }) : h("span", { class: "muted", text: "—" });

/** Tarjeta con un número. Con alTocar es un botón que abre la lista de esas personas. */
function kpi(etiqueta, valor, color = "", nota = "", alTocar = null) {
  return h(alTocar ? "button" : "div", { class: `kpi ${color}${alTocar ? " tocable" : ""}`, type: alTocar ? "button" : null, onclick: alTocar || (() => {}) },
    h("span", { text: etiqueta }), h("b", { text: String(valor) }), nota ? h("small", { text: nota }) : null,
    alTocar ? h("em", { text: "Ver quiénes" }) : null);
}

function tarjeta(tituloTxt, extra, ...cuerpo) {
  return h("section", { class: "tarjeta" }, h("div", { class: "cab" }, h("h2", { text: tituloTxt }), extra), ...cuerpo);
}

function tabla(columnas, filas, opciones = {}) {
  if (!filas.length) return h("div", { class: "vacio", text: opciones.vacio || "No hay datos." });
  const thead = h("thead", {}, h("tr", {}, columnas.map((c) => h("th", { class: c.num ? "num" : null, text: c.t }))));
  const tbody = h("tbody", {}, filas.map((f) => {
    const tr = h("tr", { class: [opciones.clic ? "clic" : "", opciones.claseFila ? opciones.claseFila(f) : ""].join(" ").trim() || null },
      columnas.map((c) => h("td", { class: c.num ? "num" : null }, c.v(f))));
    if (opciones.clic) tr.addEventListener("click", (ev) => { if (!ev.target.closest("button,a")) opciones.clic(f); });
    return tr;
  }));
  const pie = opciones.pie ? h("tfoot", {}, h("tr", {}, columnas.map((c, i) => h("td", { class: c.num ? "num" : null }, opciones.pie[i] ?? "")))) : null;
  return h("div", { class: "tabla-caja" }, h("table", {}, thead, tbody, pie));
}

function personaCelda(nombre, sub) {
  return h("div", { class: "persona-celda" }, h("span", { class: "avatar", text: iniciales(nombre) }),
    h("div", {}, h("b", { text: nombre }), sub ? h("small", { text: sub }) : null));
}

// Mapa Leaflet
function crearMapa(contenedor, opciones = {}) {
  const mapa = L.map(contenedor, { scrollWheelZoom: opciones.rueda ?? true }).setView([-25.29, -57.55], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
  mapas.push(mapa);
  return mapa;
}
function popup(titulo, lineas) {
  return h("div", { class: "pop" }, h("b", { text: titulo }), lineas.filter((l) => l && l[1] !== "" && l[1] != null)
    .map(([k, v]) => h("div", {}, k ? `${k}: ` : "", v instanceof Node ? v : String(v))));
}
function dibujarMapa(mapa, datos, opciones = {}) {
  const capa = L.layerGroup().addTo(mapa);
  const pts = [];
  (datos.sitios || []).forEach((s) => {
    if (s.lat == null || s.lng == null) return;
    const c = L.circle([s.lat, s.lng], { radius: s.radio, color: "#3F4093", weight: 2, fillOpacity: .12 }).addTo(capa);
    c.bindTooltip(s.nombre, { permanent: true, direction: "top", className: "etq-mapa" });
    c.bindPopup(popup(s.nombre, [["Cliente", s.cliente], ["Radio", `${s.radio} m`]]));
    if (opciones.alClicSitio) c.on("click", () => opciones.alClicSitio(s));
    pts.push([s.lat, s.lng]);
  });
  (datos.marcas || []).forEach((m) => {
    if (m.lat == null) return;
    const col = m.enSitio === "SI" ? "#1E8E4E" : m.enSitio === "NO" ? "#CA3338" : "#8A8890";
    const k = L.circleMarker([m.lat, m.lng], { radius: m.tipo === "Entrada" ? 8 : 6, color: "#fff", weight: 2, fillColor: col, fillOpacity: .95 }).addTo(capa);
    const fotoBtn = m.fotoUrl || m.foto ? h("a", { href: "#", text: "Ver foto", onclick: (e) => { e.preventDefault(); verFoto(m.fotoUrl || m.foto, m.nombre); } }) : null;
    k.bindPopup(popup(m.nombre, [[m.tipo, m.cuando || `${fmtFecha(m.fecha)} ${m.hora}`], ["Lugar", m.sitio], ["Distancia", m.distancia != null ? `${m.distancia} m` : ""],
      ["Precisión GPS", m.precision != null ? `${Math.round(m.precision)} m` : ""], ["Obs.", m.obs], ["", fotoBtn]]));
    pts.push([m.lat, m.lng]);
  });
  if (pts.length === 1) mapa.setView(pts[0], 16);
  else if (pts.length) mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  return capa;
}
function enCuantoSeVea(div, crear) {
  despuesDeMostrar.push(() => { const m = crear(div); setTimeout(() => m.invalidateSize(), 50); });
}

// Modal
function abrirModal(tituloTxt, cuerpo, botones = [], opciones = {}) {
  const d = $("#modal");
  d.style.width = opciones.ancho || "";
  const cerrar = () => { d.close(); };
  d.replaceChildren(
    h("div", { class: "modal-cab" }, h("h2", { text: tituloTxt }), h("button", { class: "btn-icono", "aria-label": "Cerrar", onclick: cerrar }, ic("cerrar"))),
    h("div", { class: "modal-cuerpo" }, cuerpo),
    botones.length ? h("div", { class: "modal-pie" }, botones) : null);
  if (!d.open) d.showModal();
  return { cerrar, dialogo: d };
}
$("#modal").addEventListener("close", () => { const m = $("#modal")._mapa; if (m) { m.remove(); $("#modal")._mapa = null; } });

async function conEspera(boton, fn) {
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = "Guardando…";
  try { return await fn(); } catch (e) { if (!(e instanceof ErrorSesion)) aviso(e.message, true); return null; } finally { boton.disabled = false; boton.textContent = texto; }
}

async function verFoto(url, nombre) {
  const caja = h("div", { class: "cargando", text: "Cargando foto…" });
  abrirModal(`Foto · ${nombre}`, caja, [], { ancho: "min(520px, calc(100vw - 24px))" });
  try {
    const r = await api("foto", { url });
    caja.replaceWith(h("img", { class: "foto-grande", src: r.foto, alt: `Foto de ${nombre}` }));
  } catch (e) { caja.textContent = e.message; }
}

function campo(etiqueta, control, ayuda = "", clase = "") {
  return h("div", { class: "campo " + clase }, h("label", { text: etiqueta }), control, ayuda ? h("small", { text: ayuda }) : null);
}

// ------------------------------------------------------------------ Inicio

async function vistaInicio() {
  const r = await api("inicio");
  titulo("Inicio", fmtFechaLarga(r.hoy));
  const k = r.kpis;
  let filtro = "atencion", seg = null, cajaEstado = null;
  const cajaTabla = h("div");
  const atencion = (e) => ["No marcó", "Sin marcar"].includes(e.estado) || (e.tarde !== "" && e.tarde != null) || e.enSitio === "NO";
  // Igual que el indicador: cuenta cualquier marca de hoy fuera de su lugar, no solo la última.
  const ciFuera = new Set();
  const anotarFuera = (marcas) => (marcas || []).forEach((m) => { if (m.fecha === r.hoy && m.enSitio === "NO") ciFuera.add(String(m.ci)); });
  anotarFuera(r.marcas);
  const grupos = {
    atencion: ["Estado de hoy", atencion],
    turno: ["Estado de hoy", (e) => e.estado === "En turno"],
    todos: ["Estado de hoy", () => true],
    noMarco: ["No marcaron", (e) => e.estado === "No marcó"],
    tarde: ["Llegadas tarde", (e) => e.tarde !== "" && e.tarde != null],
    fuera: ["Fuera de su lugar", (e) => e.enSitio === "NO" || ciFuera.has(String(e.ci))],
  };
  const pintar = () => {
    const filas = r.estado.filter(grupos[filtro][1]);
    const tit = cajaEstado?.querySelector("h2");
    if (tit) tit.textContent = grupos[filtro][0] + (["noMarco", "tarde", "fuera"].includes(filtro) ? ` (${filas.length})` : "");
    seg?.querySelectorAll("button").forEach((b) => b.classList.toggle("activo", b.dataset.f === filtro));
    cajaTabla.replaceChildren(tabla([
      { t: "Persona", v: (e) => personaCelda(e.nombre, `CI ${e.ci}`) },
      { t: "Lugar", v: (e) => e.sitios || h("span", { class: "muted", text: "—" }) },
      { t: "Horario", v: (e) => e.horario && e.horario !== e.estado ? e.horario : "—" },
      { t: "Estado", v: (e) => h("div", { class: "etiquetas" }, chipEstado(e.estado), chipTarde(e.tarde), e.enSitio === "NO" ? h("span", { class: "chip rojo", text: "Fuera de lugar" }) : null) },
      { t: "Entrada", v: (e) => e.entrada || "—" },
      { t: "Salida", v: (e) => e.salida || "—" },
    ], filas, { clic: (e) => (location.hash = `#/personas/${encodeURIComponent(e.ci)}`), vacio: filtro === "atencion" ? "Nada que revisar por ahora." : "Nadie en este grupo." }));
  };
  seg = h("div", { class: "segmento" }, [["atencion", "Requiere atención"], ["turno", "En turno"], ["todos", "Todos"]].map(([v, t]) =>
    h("button", { "data-f": v, text: t, onclick: () => { filtro = v; pintar(); } })));
  cajaEstado = tarjeta("Estado de hoy", seg, cajaTabla);
  pintar();
  const abrir = (grupo, cantidad) => cantidad ? () => {
    filtro = grupo;
    pintar();
    cajaEstado.scrollIntoView({ behavior: "smooth", block: "start" });
    // Inicio trae solo las últimas marcas: si hoy hubo más, se piden todas para que la lista coincida con el número.
    if (grupo === "fuera" && k.marcaciones > r.marcas.length) {
      api("reporte", { desde: r.hoy, hasta: r.hoy }).then((d) => { anotarFuera(d.fuera); if (filtro === "fuera") pintar(); })
        .catch(() => aviso("No se pudo completar la lista. Probá de nuevo.", true));
    }
  } : null;

  const divMapa = h("div", { class: "mapa" });
  enCuantoSeVea(divMapa, (div) => {
    const m = crearMapa(div, { rueda: false });
    api("mapa", { dias: 1 }).then((d) => dibujarMapa(m, d)).catch(() => {});
    return m;
  });

  const ultimas = r.marcas.length ? h("div", { class: "lista-atencion" }, r.marcas.slice(0, 8).map((m) =>
    h("div", { class: "item-at", onclick: () => (location.hash = `#/personas/${encodeURIComponent(m.ci)}`) },
      h("span", { class: "avatar", text: iniciales(m.nombre) }),
      h("div", {}, h("b", { text: m.nombre }), h("small", { text: `${m.tipo} · ${m.hora}${m.sitio ? " · " + m.sitio : ""}` })),
      chipEnLugar(m.enSitio)))) : h("div", { class: "vacio", text: "Todavía no hay marcaciones hoy." });

  return h("div", { style: "display:contents" },
    h("div", { class: "kpis" },
      kpi("En turno ahora", k.enTurno, "verde", `de ${k.personas} personas`, abrir("turno", k.enTurno)),
      kpi("No marcaron", k.noMarco, k.noMarco ? "rojo" : "gris", "pasada su hora de entrada", abrir("noMarco", k.noMarco)),
      kpi("Llegadas tarde", k.tarde, k.tarde ? "ambar" : "gris", "más de 10 min", abrir("tarde", k.tarde)),
      kpi("Fuera de su lugar", k.fuera, k.fuera ? "rojo" : "gris", "marcaron lejos", abrir("fuera", k.fuera)),
      kpi("Marcaciones hoy", k.marcaciones, ""),
    ),
    cajaEstado,
    h("div", { class: "dos-col iguales" },
      tarjeta("Mapa de hoy", h("span", { class: "nota", text: "Verde: en su lugar · Rojo: fuera" }), divMapa),
      tarjeta("Últimas marcaciones", null, ultimas)));
}

// ------------------------------------------------------------------ Personas

let cachePersonas = null;
let lugarPersonas = ""; // filtro por lugar de Personas ("" todos, "-" sin lugar)

async function vistaPersonas() {
  titulo("Personas", "Funcionarios, sus lugares de trabajo y su estado de hoy");
  const r = await api("personas");
  cachePersonas = r;
  let texto = "", grupo = "activos";
  const caja = h("div");
  const selLugar = h("select", { class: "sel-lugar", onchange: (e) => { lugarPersonas = e.target.value; pintar(); } },
    h("option", { value: "", text: "Todos los lugares" }),
    r.lugares.map((l) => h("option", { value: l.nombre, text: l.nombre, selected: l.nombre === lugarPersonas })),
    h("option", { value: "-", text: "Sin lugar asignado", selected: lugarPersonas === "-" }));
  if (lugarPersonas && lugarPersonas !== "-" && !r.lugares.some((l) => l.nombre === lugarPersonas)) lugarPersonas = "";
  let visibles = [];
  const pintar = () => {
    const q = texto.trim().toLowerCase();
    const filas = visibles = r.personas.filter((p) => (grupo === "todos" || (grupo === "activos") === p.activo) &&
      (!lugarPersonas || (lugarPersonas === "-" ? !p.lugares.length : p.lugares.includes(lugarPersonas))) &&
      (!q || p.nombre.toLowerCase().includes(q) || String(p.ci).includes(q.replace(/\./g, "")) || p.lugares.some((l) => l.toLowerCase().includes(q))));
    caja.replaceChildren(tabla([
      { t: "Persona", v: (p) => personaCelda(p.nombre, `CI ${p.ci}`) },
      { t: "Cargo", v: (p) => p.cargo || h("span", { class: "muted", text: "—" }) },
      { t: "Teléfono", v: (p) => p.telefono || h("span", { class: "muted", text: "—" }) },
      { t: "Lugares", v: (p) => p.lugares.length ? h("div", { class: "etiquetas" }, p.lugares.map((l) => h("span", { class: "etiqueta", text: l }))) : h("span", { class: "chip gris", text: "Sin lugar" }) },
      { t: "Hoy", v: (p) => h("div", { class: "etiquetas" }, chipEstado(p.activo ? p.estado : "Inactivo"), chipTarde(p.tarde)) },
    ], filas, { clic: (p) => (location.hash = `#/personas/${encodeURIComponent(p.ci)}`), vacio: "No se encontraron personas." }));
    cuenta.textContent = `${filas.length} ${filas.length === 1 ? "persona" : "personas"}`;
  };
  const cuenta = h("span", { class: "nota" });
  const seg = h("div", { class: "segmento" }, [["activos", "Activos"], ["inactivos", "De baja"], ["todos", "Todos"]].map(([v, t]) =>
    h("button", { class: v === grupo ? "activo" : null, text: t, onclick: (ev) => { grupo = v; seg.querySelectorAll("button").forEach((b) => b.classList.toggle("activo", b === ev.currentTarget)); pintar(); } })));
  const buscar = h("div", { class: "buscar" }, ic("buscar"), h("input", { type: "search", placeholder: "Buscar por nombre, CI o lugar", oninput: (e) => { texto = e.target.value; pintar(); } }));
  pintar();
  return h("div", { style: "display:contents" },
    h("div", { class: "barra-herr" }, buscar, selLugar, seg, h("span", { style: "flex:1" }),
      h("button", { class: "btn prim", onclick: () => formPersona(null, r.lugares) }, ic("mas"), "Nueva persona")),
    tarjeta("Listado", h("div", { class: "etiquetas" }, cuenta,
      h("button", { class: "btn prim chico", onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        try { await excelPersonas(visibles, lugarPersonas === "-" ? "Sin lugar" : lugarPersonas); } catch (e) { aviso(e.message, true); } finally { b.disabled = false; }
      } }, ic("descargar"), "Descargar Excel")), caja));
}

/** Lista de personas que se ve en pantalla, con sus lugares y horarios. */
async function excelPersonas(lista, lugar) {
  if (!lista.length) throw new Error("No hay personas para descargar.");
  if (!window.XLSX) await cargarScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
  const X = window.XLSX;
  const enc = ["CI", "Nombre", "Lugares", "Cargo", "Teléfono", "Activo", "Hoy"];
  const filas = lista.map((p) => [p.ci, p.nombre, p.lugares.join(", "), p.cargo || "", p.telefono || "", p.activo ? "SI" : "NO", p.activo ? (p.estado || "") : "De baja"]
    .map((v) => ({ t: "s", v: String(v ?? "") })));
  const ws = X.utils.aoa_to_sheet([enc, ...filas]);
  ws["!cols"] = [12, 34, 34, 18, 16, 8, 18].map((w) => ({ wch: w }));
  ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: enc.length - 1 } }) };
  const libro = X.utils.book_new();
  X.utils.book_append_sheet(libro, ws, "Personas");
  const limpio = (t) => String(t).replace(/[\\/:*?"<>|]+/g, " ").trim();
  X.writeFile(libro, `Personas${lugar ? " - " + limpio(lugar) : ""} - ${hoyIso()}.xlsx`, { compression: true });
}

async function vistaFicha(ci) {
  const r = await api("persona", { ci });
  const p = r.persona;
  titulo(p.nombre, `CI ${p.ci}${p.cargo ? " · " + p.cargo : ""}`);

  const lugaresAsig = tabla([
    { t: "Lugar", v: (a) => h("b", { text: a.sitio }) },
    { t: "Cliente", v: (a) => a.cliente || "—" },
    { t: "Días", v: (a) => a.dias || "—" },
    { t: "Horario", v: (a) => a.entrada ? `${a.entrada}${a.salida ? " a " + a.salida : ""}` : "—" },
    { t: "", v: (a) => h("div", { class: "etiquetas" }, h("button", { class: "btn chico sec", onclick: () => formAsignacion(p, a) }, ic("editar"), "Horario"), h("button", { class: "btn chico peligro", onclick: async (ev) => {
      if (!confirm(`¿Quitar ${a.sitio} de ${p.nombre}?`)) return;
      const ok = await conEspera(ev.currentTarget, () => api("quitarAsignacion", { fila: a.fila, ci: p.ci, sitio: a.sitio }));
      if (ok) { aviso("Lugar quitado."); enrutar(); }
    } }, ic("quitar"), "Quitar")) },
  ], r.asignaciones, { vacio: "Todavía no tiene lugares asignados." });

  const selLugar = h("select", {}, h("option", { value: "", text: "Elegí un lugar…" }), r.lugares.map((l) => h("option", { value: l.nombre, text: l.cliente ? `${l.nombre} (${l.cliente})` : l.nombre })));
  const selDias = selectDias();
  const entrada = h("input", { type: "time", value: "07:00" });
  const salida = h("input", { type: "time", value: "16:00" });
  // Si ya tiene un lugar, se propone el mismo para sumar otro horario (ej. el sábado).
  if (r.asignaciones.length) selLugar.value = r.asignaciones[0].sitio;
  if (r.asignaciones.length) selDias.value = "Sábado";
  const btnAsig = h("button", { class: "btn prim", onclick: async (ev) => {
    if (!selLugar.value) return aviso("Elegí un lugar.", true);
    const ok = await conEspera(ev.currentTarget, () => api("asignar", { asignacion: { ci: p.ci, sitio: selLugar.value, dias: selDias.value, entrada: entrada.value, salida: salida.value } }));
    if (ok) { aviso(`Horario agregado: ${selLugar.value} · ${selDias.value}.`); enrutar(); }
  } }, ic("mas"), "Agregar");
  const formAsig = p.activo ? h("div", {},
    h("div", { class: "form-linea" }, campo("Lugar", selLugar), campo("Días", selDias), campo("Entrada", entrada), campo("Salida", salida), btnAsig),
    h("p", { class: "nota", style: "padding:0 18px 14px;margin:0", text: AYUDA_DIAS })) : null;

  const marcas = tabla([
    { t: "Fecha", v: (m) => fmtFecha(m.fecha) },
    { t: "Hora", v: (m) => m.hora },
    { t: "Tipo", v: (m) => h("b", { text: m.tipo }) },
    { t: "Lugar", v: (m) => m.sitio || "—" },
    { t: "Ubicación", v: (m) => h("div", { class: "etiquetas" }, chipEnLugar(m.enSitio), m.distancia != null && m.enSitio === "NO" ? h("small", { class: "muted", text: `${m.distancia} m` }) : null) },
    { t: "Obs.", v: (m) => m.obs ? h("small", { class: "muted", text: m.obs }) : "" },
    { t: "", v: (m) => h("div", { class: "etiquetas" },
      m.foto ? h("button", { class: "btn chico sec", onclick: () => verFoto(m.fotoUrl, p.nombre) }, ic("foto"), "Foto") : null,
      m.lat != null ? h("a", { class: "btn chico sec", href: `https://maps.google.com/?q=${m.lat},${m.lng}`, target: "_blank", rel: "noopener" }, ic("mapa"), "Mapa") : null) },
  ], r.marcas, { vacio: "Sin marcaciones en los últimos 45 días." });

  const dato = (k, v) => h("div", {}, h("span", { text: k }), h("b", { text: v || "—" }));
  const hoy = r.hoy;

  return h("div", { style: "display:contents" },
    h("a", { class: "volver", href: "#/personas" }, ic("volver"), "Volver a Personas"),
    h("section", { class: "tarjeta" }, h("div", { class: "ficha-cab" },
      h("span", { class: "avatar", text: iniciales(p.nombre) }),
      h("div", { class: "datos" },
        h("h1", {}, p.nombre, p.activo ? null : h("span", { class: "chip gris", text: "De baja" })),
        h("p", { text: [`CI ${p.ci}`, p.cargo, p.telefono].filter(Boolean).join(" · ") })),
      h("div", { class: "acciones" },
        h("button", { class: "btn sec", onclick: () => verMapaPersona(p) }, ic("mapa"), "Ver en mapa"),
        h("button", { class: "btn sec", onclick: () => formPin(p) }, ic("llave"), "Cambiar PIN"),
        h("button", { class: "btn prim", onclick: () => formPersona(p) }, ic("editar"), "Editar")))),
    h("div", { class: "kpis" },
      h("div", { class: "kpi " + (hoy?.estado === "En turno" ? "verde" : hoy?.estado === "No marcó" ? "rojo" : "gris") },
        h("span", { text: "Hoy" }), h("div", { class: "etiquetas", style: "margin-top:6px" }, chipEstado(hoy ? hoy.estado : (p.activo ? "" : "Inactivo")), chipTarde(hoy?.tarde)),
        h("small", { text: hoy?.entrada ? `Entró ${hoy.entrada}${hoy.salida ? " · salió " + hoy.salida : ""}` : (hoy?.horario || "") })),
      kpi("Horas este mes", fmtHoras(r.mes.horas), ""),
      kpi("Días trabajados (mes)", r.mes.dias, ""),
      kpi("Marcas fuera de lugar (mes)", r.mes.fuera, r.mes.fuera ? "rojo" : "gris")),
    tarjeta("Lugares y horarios", h("span", { class: "nota", text: "Puede tener varios horarios en el mismo lugar" }), lugaresAsig, formAsig),
    tarjeta("Marcaciones", h("span", { class: "nota", text: "Últimos 45 días" }), marcas),
    tarjeta("Datos personales", h("button", { class: "btn chico sec", onclick: () => formPersona(p) }, ic("editar"), "Editar"),
      h("div", { class: "cuerpo" }, h("div", { class: "datos-lista" },
        dato("Cédula", p.ci), dato("Nombre", p.nombre), dato("Cargo", p.cargo), dato("Teléfono", p.telefono),
        dato("Fecha de ingreso", p.ingreso ? p.ingreso.split("-").reverse().join("/") : ""), dato("Dirección", p.direccion),
        dato("Contacto de emergencia", p.contacto), dato("Observación", p.observacion)))));
}

async function verMapaPersona(p) {
  const div = h("div", { class: "mapa form", style: "height:420px" });
  const sel = h("select", { style: "max-width:200px" }, [[1, "Hoy"], [7, "Últimos 7 días"], [30, "Últimos 30 días"]].map(([v, t]) => h("option", { value: v, text: t, selected: v === 7 })));
  abrirModal(`Mapa · ${p.nombre}`, [sel, div], [], { ancho: "min(900px, calc(100vw - 24px))" });
  const mapa = L.map(div).setView([-25.29, -57.55], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
  $("#modal")._mapa = mapa;
  let capa = null;
  const cargar = async () => {
    try {
      const d = await api("mapa", { dias: Number(sel.value), ci: p.ci });
      if (capa) capa.remove();
      capa = dibujarMapa(mapa, d);
    } catch (e) { if (!(e instanceof ErrorSesion)) aviso(e.message, true); }
  };
  sel.onchange = cargar;
  setTimeout(() => { mapa.invalidateSize(); cargar(); }, 80);
}

const DIAS_GRUPOS = [
  ["Semana", ["Lun a Vie", "Lun a Sáb", "Lun a Dom", "Sáb y Dom"]],
  ["Un solo día", ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]],
  ["Feriados y turnos", ["Dom y feriados", "Feriados", "Según turno"]],
];
const selectDias = (valor = "Lun a Sáb") => h("select", {}, DIAS_GRUPOS.map(([g, lista]) =>
  h("optgroup", { label: g }, lista.map((d) => h("option", { value: d, text: d, selected: d === valor })))));
const AYUDA_DIAS = "Para otro horario el sábado, agregá otra línea con el mismo lugar. \"Según turno\": si ese día marca se controla la hora, pero si no viene no cuenta como falta.";

function formPersona(p, lugares = []) {
  const nuevo = !p;
  p = p || { activo: true };
  const f = {
    ci: h("input", { value: p.ci || "", inputmode: "numeric", placeholder: "Ej. 4567890", disabled: !nuevo }),
    nombre: h("input", { value: p.nombre || "", placeholder: "Nombre y apellido" }),
    cargo: h("input", { value: p.cargo || "", placeholder: "Ej. Limpiadora" }),
    telefono: h("input", { value: p.telefono || "", type: "tel", placeholder: "09xx xxx xxx" }),
    ingreso: h("input", { value: p.ingreso || (nuevo ? hoyIso() : ""), type: "date" }),
    direccion: h("input", { value: p.direccion || "" }),
    contacto: h("input", { value: p.contacto || "", placeholder: "Nombre y teléfono" }),
    observacion: h("textarea", { value: p.observacion || "" }),
    pin: h("input", { inputmode: "numeric", maxlength: 8, placeholder: "La cédula" }),
    activo:h("input", { type: "checkbox", checked: p.activo !== false }),
    sitio: h("select", {}, h("option", { value: "", text: "Sin lugar por ahora" }), lugares.map((l) => h("option", { value: l.nombre, text: l.cliente ? `${l.nombre} (${l.cliente})` : l.nombre }))),
    dias: selectDias(),
    entrada: h("input", { type: "time", value: "07:00" }),
    salida: h("input", { type: "time", value: "16:00" }),
  };
  // El PIN es la cedula: se completa solo mientras no lo cambien a mano.
  let pinTocado = false;
  f.pin.addEventListener("input", () => { pinTocado = true; });
  f.ci.addEventListener("input", () => { if (!pinTocado) f.pin.value = f.ci.value.replace(/\D/g, "").slice(0, 8); });
  const seccion = (t, primera) => h("h3", { class: "ancho", style: primera ? "" : "margin-top:6px;padding-top:12px;border-top:1px solid var(--borde)", text: t });
  const cuerpo = h("div", { class: "grilla" },
    nuevo ? seccion("Datos personales", true) : null,
    campo("Cédula de identidad", f.ci, nuevo ? "Con o sin puntos." : "La cédula no se puede cambiar."),
    campo("Nombre completo", f.nombre),
    campo("Cargo", f.cargo), campo("Teléfono", f.telefono),
    campo("Fecha de ingreso", f.ingreso, "Las ausencias se cuentan desde esta fecha."), campo("Dirección", f.direccion),
    campo("Contacto de emergencia", f.contacto, "", "ancho"),
    campo("Observación", f.observacion, "", "ancho"),
    nuevo ? seccion("Lugar de trabajo y horario") : null,
    nuevo ? campo("Lugar", f.sitio, lugares.length ? "Después se pueden agregar más lugares desde su ficha." : "Todavía no hay lugares: crealos en Lugares.", "ancho") : null,
    nuevo ? campo("Días", f.dias) : null,
    nuevo ? h("div", { class: "grilla", style: "gap:10px" }, campo("Entrada", f.entrada), campo("Salida", f.salida)) : null,
    nuevo ? seccion("Acceso para marcar") : null,
    nuevo ? campo("PIN para marcar", f.pin, "Es la cédula, salvo que escribas otro (de 4 a 8 números).") : null,
    !nuevo ? h("label", { class: "interruptor ancho" }, f.activo, "Activo (si lo desmarcás, queda de baja y no puede marcar)") : null);
  const guardar = h("button", { class: "btn prim", text: nuevo ? "Crear persona" : "Guardar cambios", onclick: async (ev) => {
    const datos = { ci: f.ci.value, nombre: f.nombre.value, cargo: f.cargo.value, telefono: f.telefono.value, ingreso: f.ingreso.value,
      direccion: f.direccion.value, contacto: f.contacto.value, observacion: f.observacion.value, activo: f.activo.checked, pin: f.pin.value,
      sitio: f.sitio.value, dias: f.dias.value, entrada: f.sitio.value ? f.entrada.value : "", salida: f.sitio.value ? f.salida.value : "" };
    const r = await conEspera(ev.currentTarget, () => api("guardarPersona", { nuevo, persona: datos }));
    if (!r) return;
    if (r.pin) mostrarPin(datos.nombre, r.ci, r.pin, () => { location.hash = `#/personas/${encodeURIComponent(r.ci)}`; enrutar(); });
    else { $("#modal").close(); aviso("Cambios guardados."); enrutar(); }
  } });
  abrirModal(nuevo ? "Nueva persona" : `Editar · ${p.nombre}`, cuerpo, [h("button", { class: "btn sec", text: "Cancelar", onclick: () => $("#modal").close() }), guardar]);
}

function formAsignacion(p, a) {
  const dias = selectDias(a.dias || "Lun a Sáb");
  const entrada = h("input", { type: "time", value: a.entrada || "" });
  const salida = h("input", { type: "time", value: a.salida || "" });
  const guardar = h("button", { class: "btn prim", text: "Guardar horario", onclick: async (ev) => {
    const r = await conEspera(ev.currentTarget, () => api("editarAsignacion", { asignacion: { fila: a.fila, ci: p.ci, sitio: a.sitio, dias: dias.value, entrada: entrada.value, salida: salida.value } }));
    if (r) { $("#modal").close(); aviso("Horario actualizado."); enrutar(); }
  } });
  abrirModal(`Horario · ${a.sitio}`, h("div", { class: "grilla" }, campo("Días", dias, AYUDA_DIAS, "ancho"), campo("Entrada", entrada), campo("Salida", salida)),
    [h("button", { class: "btn sec", text: "Cancelar", onclick: () => $("#modal").close() }), guardar]);
}

function formPin(p) {
  const pin = h("input", { inputmode: "numeric", maxlength: 8, value: String(p.ci).replace(/\D/g, "").slice(0, 8), placeholder: "Vacío = se genera uno" });
  const guardar = h("button", { class: "btn prim", text: "Cambiar PIN", onclick: async (ev) => {
    const r = await conEspera(ev.currentTarget, () => api("guardarPersona", { nuevo: false, persona: { ...p, cambiarPin: true, pin: pin.value } }));
    if (r) mostrarPin(p.nombre, p.ci, r.pin);
  } });
  abrirModal(`Cambiar PIN · ${p.nombre}`, [h("p", { class: "muted", style: "margin:0", text: "El PIN anterior deja de funcionar. Viene cargada la cédula; podés escribir otro." }), campo("PIN nuevo", pin)],
    [h("button", { class: "btn sec", text: "Cancelar", onclick: () => $("#modal").close() }), guardar]);
}

function mostrarPin(nombre, ci, pin, despues) {
  abrirModal("PIN para marcar", [
    h("div", { class: "pin-mostrado" }, h("small", { text: `${nombre} · CI ${ci}` }), h("b", { text: pin })),
    h("p", { class: "muted", style: "margin:0", text: "Pasáselo a la persona. Por seguridad no se vuelve a mostrar: si se olvida, se genera otro." }),
  ], [h("button", { class: "btn prim", text: "Listo", onclick: () => { $("#modal").close(); if (despues) despues(); } })]);
}

// ------------------------------------------------------------------ Lugares

async function vistaLugares() {
  titulo("Lugares", "Clientes y puntos donde se marca la asistencia");
  const r = await api("lugares");
  let texto = "", seleccionado = null;
  const lista = h("div", { class: "lista-lugares" });
  const divMapa = h("div", { class: "mapa alto" });
  let mapa = null;
  const pintar = () => {
    const q = texto.trim().toLowerCase();
    const filas = r.lugares.filter((l) => !q || l.nombre.toLowerCase().includes(q) || l.cliente.toLowerCase().includes(q));
    lista.replaceChildren(...(filas.length ? filas.map((l) => h("button", { class: "lugar" + (seleccionado === l.nombre ? " activo" : ""), onclick: () => {
      seleccionado = l.nombre; pintar();
      if (mapa && l.lat != null) mapa.flyTo([l.lat, l.lng], 16, { duration: .6 });
      formLugar(l);
    } },
      h("div", { class: "fila" }, h("b", { text: l.nombre }), l.activo ? null : h("span", { class: "chip gris", text: "Inactivo" })),
      h("small", { text: [l.cliente, l.direccion].filter(Boolean).join(" · ") || "Sin cliente cargado" }),
      h("div", { class: "fila" }, h("span", { class: "etiqueta", text: `Radio ${l.radio} m` }),
        h("span", { class: "etiqueta enlace", title: "Ver las personas de este lugar", text: `${l.personas.length} ${l.personas.length === 1 ? "persona" : "personas"} →`,
          onclick: (ev) => { ev.stopPropagation(); lugarPersonas = l.nombre; location.hash = "#/personas"; } }))))
      : [h("div", { class: "vacio tarjeta", text: r.lugares.length ? "Ningún lugar coincide." : "Todavía no hay lugares. Creá el primero." })]));
  };
  pintar();
  enCuantoSeVea(divMapa, (div) => {
    mapa = crearMapa(div);
    dibujarMapa(mapa, { sitios: r.lugares.filter((l) => l.activo) }, { alClicSitio: (s) => formLugar(r.lugares.find((l) => l.nombre === s.nombre)) });
    return mapa;
  });
  return h("div", { style: "display:contents" },
    h("div", { class: "barra-herr" },
      h("div", { class: "buscar" }, ic("buscar"), h("input", { type: "search", placeholder: "Buscar lugar o cliente", oninput: (e) => { texto = e.target.value; pintar(); } })),
      h("span", { style: "flex:1" }),
      h("button", { class: "btn prim", onclick: () => formLugar(null) }, ic("mas"), "Nuevo lugar")),
    h("div", { class: "lugares" }, lista, divMapa));
}

function parsearUbicacion(texto) {
  const t = String(texto || "").trim();
  if (/goo\.gl|maps\.app/i.test(t)) throw new Error("Los links cortos de Maps no traen coordenadas. Abrí el link y copiá el de la barra, o mantené apretado el lugar y copiá los números.");
  const patrones = [/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i, /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/];
  for (const p of patrones) {
    const m = t.match(p);
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return { lat: +(+m[1]).toFixed(6), lng: +(+m[2]).toFixed(6) };
  }
  throw new Error("No entendí la ubicación. Pegá las coordenadas así: -25.26372, -57.49125");
}

function formLugar(l) {
  const nuevo = !l;
  l = l || { radio: 150, activo: true, personas: [] };
  let pos = l.lat != null ? { lat: l.lat, lng: l.lng } : null;
  const f = {
    nombre: h("input", { value: l.nombre || "", placeholder: "Ej. Shopping Luque" }),
    cliente: h("input", { value: l.cliente || "", placeholder: "Empresa cliente" }),
    direccion: h("input", { value: l.direccion || "" }),
    contacto: h("input", { value: l.contacto || "", placeholder: "Encargado del cliente y teléfono" }),
    radio: h("input", { type: "number", min: 20, max: 5000, step: 10, value: l.radio || 150 }),
    pegar: h("input", { placeholder: "Pegá coordenadas o un link largo de Google Maps" }),
    activo: h("input", { type: "checkbox", checked: l.activo !== false }),
  };
  const coords = h("small", { class: "muted" });
  const divMapa = h("div", { class: "mapa form" });
  let marcador = null, circulo = null, mapa = null;
  const ubicar = (p, centrar = true) => {
    pos = { lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) };
    coords.textContent = `Ubicación: ${pos.lat}, ${pos.lng}`;
    if (!mapa) return;
    if (!marcador) {
      marcador = L.marker([pos.lat, pos.lng], { draggable: true }).addTo(mapa);
      marcador.on("dragend", () => ubicar(marcador.getLatLng(), false));
      circulo = L.circle([pos.lat, pos.lng], { radius: +f.radio.value || 150, color: "#3F4093", weight: 2, fillOpacity: .12 }).addTo(mapa);
    }
    marcador.setLatLng([pos.lat, pos.lng]);
    circulo.setLatLng([pos.lat, pos.lng]);
    if (centrar) mapa.setView([pos.lat, pos.lng], 17);
  };
  f.radio.oninput = () => circulo && circulo.setRadius(+f.radio.value || 150);
  f.pegar.onchange = () => { try { ubicar(parsearUbicacion(f.pegar.value)); } catch (e) { aviso(e.message, true); } };
  const gps = h("button", { class: "btn sec", type: "button", onclick: () => {
    if (!navigator.geolocation) return aviso("Este navegador no da la ubicación.", true);
    aviso("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition((p) => ubicar({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => aviso("No se pudo obtener la ubicación. Revisá el permiso del navegador.", true), { enableHighAccuracy: true, timeout: 15000 });
  } }, ic("gps"), "Usar mi ubicación");
  coords.textContent = pos ? `Ubicación: ${pos.lat}, ${pos.lng}` : "Tocá el mapa para marcar el lugar, o usá tu ubicación.";

  const personas = !nuevo ? h("div", { class: "campo ancho" }, h("label", { text: `Personas asignadas (${l.personas.length})` }),
    l.personas.length ? h("div", { class: "etiquetas" }, l.personas.map((p) => h("a", { class: "etiqueta", href: `#/personas/${encodeURIComponent(p.ci)}`, onclick: () => $("#modal").close(),
      text: `${p.nombre}${p.entrada ? " · " + p.entrada : ""}` }))) : h("small", { class: "muted", text: "Nadie todavía. Se asigna desde la ficha de cada persona." })) : null;

  const cuerpo = h("div", { class: "grilla" },
    campo("Nombre del lugar", f.nombre), campo("Cliente", f.cliente),
    h("div", { class: "campo ancho" }, h("label", { text: "Ubicación" }), divMapa, coords,
      h("div", { class: "barra-herr" }, h("div", { style: "flex:1;min-width:200px" }, f.pegar), gps)),
    campo("Radio permitido (metros)", f.radio, "Distancia máxima para que la marca cuente como “en su lugar”. 150 m va bien en la mayoría."),
    campo("Dirección", f.direccion), campo("Contacto en el lugar", f.contacto, "", "ancho"),
    !nuevo ? h("label", { class: "interruptor ancho" }, f.activo, "Activo (si lo desmarcás, deja de usarse para comparar marcaciones)") : null,
    personas);
  const guardar = h("button", { class: "btn prim", text: nuevo ? "Crear lugar" : "Guardar cambios", onclick: async (ev) => {
    if (!pos) return aviso("Marcá la ubicación en el mapa.", true);
    const datos = { original: l.nombre, nombre: f.nombre.value, cliente: f.cliente.value, direccion: f.direccion.value, contacto: f.contacto.value,
      radio: +f.radio.value, lat: pos.lat, lng: pos.lng, activo: f.activo.checked };
    const r = await conEspera(ev.currentTarget, () => api("guardarLugar", { nuevo, lugar: datos }));
    if (r) { $("#modal").close(); aviso(nuevo ? "Lugar creado." : "Cambios guardados."); enrutar(); }
  } });
  abrirModal(nuevo ? "Nuevo lugar" : l.nombre, cuerpo, [h("button", { class: "btn sec", text: "Cancelar", onclick: () => $("#modal").close() }), guardar],
    { ancho: "min(760px, calc(100vw - 24px))" });
  mapa = L.map(divMapa).setView(pos ? [pos.lat, pos.lng] : [-25.29, -57.55], pos ? 17 : 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
  $("#modal")._mapa = mapa;
  mapa.on("click", (e) => ubicar(e.latlng, false));
  setTimeout(() => { mapa.invalidateSize(); if (pos) ubicar(pos); }, 80);
}

// ------------------------------------------------------------------ Marcaciones

const PERIODOS_MARC = [["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Esta semana"], ["7", "Últimos 7 días"], ["mes", "Este mes"], ["libre", "Elegir fechas"]];
function rangoMarc(p) {
  if (p === "7") { const hoy = hoyIso(); return [sumarDias(hoy, -6), hoy]; }
  return rangoPeriodo(p);
}
let ultimaMarc = { periodo: "hoy", ci: "", lugar: "", tipo: "todas" };

async function vistaMarcaciones() {
  titulo("Marcaciones", "Todas las entradas y salidas, con su ubicación y foto");
  const base = cachePersonas || await api("personas");
  cachePersonas = base;
  const [d0, d1] = rangoMarc(ultimaMarc.periodo === "libre" ? "hoy" : ultimaMarc.periodo);
  const f = {
    periodo: h("select", {}, PERIODOS_MARC.map(([v, t]) => h("option", { value: v, text: t, selected: v === ultimaMarc.periodo }))),
    desde: h("input", { type: "date", value: ultimaMarc.desde || d0 }),
    hasta: h("input", { type: "date", value: ultimaMarc.hasta || d1 }),
    lugar: h("select", {}, h("option", { value: "", text: "Todos los lugares" }), base.lugares.map((l) => h("option", { value: l.nombre, text: l.nombre, selected: l.nombre === ultimaMarc.lugar }))),
    ci: h("select", {}, h("option", { value: "", text: "Todas las personas" }), base.personas.filter((p) => p.activo || p.ci === ultimaMarc.ci)
      .map((p) => h("option", { value: p.ci, text: p.nombre, selected: p.ci === ultimaMarc.ci }))),
  };
  f.periodo.onchange = () => { const r = rangoMarc(f.periodo.value); if (r) { f.desde.value = r[0]; f.hasta.value = r[1]; } generar(); };
  [f.desde, f.hasta].forEach((i) => i.addEventListener("change", () => { f.periodo.value = "libre"; }));
  [f.lugar, f.ci].forEach((s) => s.addEventListener("change", () => generar()));

  const resultado = h("div", { style: "display:contents" }, h("div", { class: "tarjeta" }, h("div", { class: "cargando", text: "Cargando marcaciones…" })));
  let datos = null, texto = "";

  const generar = async () => {
    ultimaMarc = { ...ultimaMarc, periodo: f.periodo.value, desde: f.desde.value, hasta: f.hasta.value, ci: f.ci.value, lugar: f.lugar.value };
    resultado.replaceChildren(h("div", { class: "tarjeta" }, h("div", { class: "cargando", text: "Cargando marcaciones…" })));
    try {
      datos = await api("reporte", { desde: f.desde.value, hasta: f.hasta.value, ci: f.ci.value, lugar: f.lugar.value });
      // Minutos tarde de la entrada de cada dia (sale del detalle del reporte).
      const tarde = {};
      datos.detalle.forEach((d) => { if (d.tarde && d.entrada) tarde[`${d.fecha}|${d.ci}|${d.entrada}`] = d.tarde; });
      datos.marcaciones.forEach((m) => { m.tarde = m.tipo === "Entrada" ? tarde[`${m.fecha}|${m.ci}|${m.hora}`] || 0 : 0; });
      pintar();
    } catch (e) { if (!(e instanceof ErrorSesion)) resultado.replaceChildren(h("div", { class: "tarjeta" }, h("div", { class: "vacio", text: e.message }))); }
  };

  const filtradas = () => {
    const q = texto.trim().toLowerCase().replace(/\./g, "");
    const t = ultimaMarc.tipo;
    return datos.marcaciones.filter((m) =>
      (t === "todas" || (t === "fuera" ? m.enSitio === "NO" : t === "tarde" ? m.tarde > 0 : m.tipo === t)) &&
      (!q || m.nombre.toLowerCase().includes(q) || String(m.ci).includes(q) || String(m.sitio || "").toLowerCase().includes(q)));
  };

  const cajaTabla = h("div");
  const cuenta = h("span", { class: "nota" });
  const pintarTabla = () => {
    const lista = filtradas();
    const variosDias = datos.desde !== datos.hasta;
    cuenta.textContent = `${lista.length} ${lista.length === 1 ? "marcación" : "marcaciones"}`;
    cajaTabla.replaceChildren(tabla([
      variosDias ? { t: "Fecha", v: (m) => fmtFecha(m.fecha) } : null,
      { t: "Hora", v: (m) => h("b", { text: m.hora }) },
      { t: "Persona", v: (m) => personaCelda(m.nombre, `CI ${m.ci}`) },
      { t: "Tipo", v: (m) => h("span", { class: "chip " + (m.tipo === "Entrada" ? "azul" : "gris"), text: m.tipo }) },
      { t: "Lugar", v: (m) => m.sitio || h("span", { class: "muted", text: "—" }) },
      { t: "Ubicación", v: (m) => h("div", { class: "etiquetas" }, chipEnLugar(m.enSitio), m.distancia != null && m.enSitio === "NO" ? h("small", { class: "muted", text: `a ${m.distancia} m` }) : null, chipTarde(m.tarde)) },
      { t: "GPS", num: 1, v: (m) => m.precision != null ? h("small", { class: "muted", style: "white-space:nowrap", text: `±${Math.round(m.precision)} m` }) : "—" },
      { t: "", v: (m) => h("div", { class: "etiquetas" },
        m.foto ? h("button", { class: "btn chico sec", onclick: () => verFoto(m.fotoUrl, m.nombre) }, ic("foto"), "Foto") : null,
        m.lat != null ? h("a", { class: "btn chico sec", href: `https://maps.google.com/?q=${m.lat},${m.lng}`, target: "_blank", rel: "noopener" }, ic("mapa"), "Mapa") : null) },
    ].filter(Boolean), lista.slice(0, 1000), { clic: (m) => (location.hash = `#/personas/${encodeURIComponent(m.ci)}`),
      claseFila: (m) => m.enSitio === "NO" ? "fuera" : "",
      vacio: datos.marcaciones.length ? "Ninguna marcación coincide con el filtro." : "No hay marcaciones en este período." }));
  };

  const pintar = () => {
    const ms = datos.marcaciones;
    const cuantas = (fn) => ms.filter(fn).length;
    const personas = new Set(ms.map((m) => String(m.ci))).size;
    const seg = h("div", { class: "segmento" }, [["todas", "Todas"], ["Entrada", "Entradas"], ["Salida", "Salidas"], ["tarde", "Tarde"], ["fuera", "Fuera de lugar"]].map(([v, t]) =>
      h("button", { class: v === ultimaMarc.tipo ? "activo" : null, text: t, onclick: (ev) => {
        ultimaMarc.tipo = v; seg.querySelectorAll("button").forEach((b) => b.classList.toggle("activo", b === ev.currentTarget)); pintarTabla();
      } })));
    const buscar = h("div", { class: "buscar" }, ic("buscar"), h("input", { type: "search", value: texto, placeholder: "Buscar persona, CI o lugar", oninput: (e) => { texto = e.target.value; pintarTabla(); } }));
    const rango = datos.desde === datos.hasta ? fmtFechaLarga(datos.desde) : `${fmtFecha(datos.desde)} al ${fmtFecha(datos.hasta)}`;
    pintarTabla();
    resultado.replaceChildren(
      h("div", { class: "kpis" },
        kpi("Marcaciones", ms.length, "", rango),
        kpi("Personas que marcaron", personas, ""),
        kpi("Entradas / salidas", `${cuantas((m) => m.tipo === "Entrada")} / ${cuantas((m) => m.tipo === "Salida")}`, "verde"),
        kpi("Llegadas tarde", cuantas((m) => m.tarde > 0), cuantas((m) => m.tarde > 0) ? "ambar" : "gris", "más de 10 min"),
        kpi("Fuera de lugar", cuantas((m) => m.enSitio === "NO"), cuantas((m) => m.enSitio === "NO") ? "rojo" : "gris")),
      h("section", { class: "tarjeta" },
        h("div", { class: "cab" }, h("h2", { text: "Marcaciones" }), cuenta,
          h("button", { class: "btn prim chico", onclick: async (ev) => {
            const b = ev.currentTarget; b.disabled = true;
            try { await excelMarcaciones(filtradas(), datos); } catch (e) { aviso(e.message, true); } finally { b.disabled = false; }
          } }, ic("descargar"), "Descargar Excel")),
        h("div", { class: "barra-herr", style: "padding:12px 18px 0" }, buscar, seg),
        cajaTabla));
  };

  const btn = h("button", { class: "btn prim", text: "Ver", onclick: () => generar() });
  despuesDeMostrar.push(() => generar());
  return h("div", { style: "display:contents" },
    h("section", { class: "tarjeta" }, h("div", { class: "filtros" },
      campo("Período", f.periodo), campo("Desde", f.desde), campo("Hasta", f.hasta), campo("Lugar", f.lugar), campo("Persona", f.ci), btn)),
    resultado);
}

// ------------------------------------------------------------------ Reportes

const PERIODOS = [
  ["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Esta semana"], ["semana-ant", "Semana pasada"],
  ["mes", "Este mes"], ["mes-ant", "Mes pasado"], ["libre", "Elegir fechas"],
];
function rangoPeriodo(p) {
  const hoy = hoyIso();
  const lunes = sumarDias(hoy, 1 - diaSemana(hoy));
  const primero = hoy.slice(0, 8) + "01";
  const finMesAnt = sumarDias(primero, -1);
  return {
    hoy: [hoy, hoy], ayer: [sumarDias(hoy, -1), sumarDias(hoy, -1)], semana: [lunes, hoy],
    "semana-ant": [sumarDias(lunes, -7), sumarDias(lunes, -1)], mes: [primero, hoy], "mes-ant": [finMesAnt.slice(0, 8) + "01", finMesAnt],
  }[p];
}

let ultimoReporte = { periodo: "semana", ci: "", lugar: "" };

async function vistaReportes() {
  titulo("Reportes", "Horas trabajadas, llegadas tarde, ausencias y marcas fuera de lugar");
  const base = cachePersonas || await api("personas");
  cachePersonas = base;
  const [d0, d1] = rangoPeriodo(ultimoReporte.periodo === "libre" ? "semana" : ultimoReporte.periodo);
  const f = {
    periodo: h("select", {}, PERIODOS.map(([v, t]) => h("option", { value: v, text: t, selected: v === ultimoReporte.periodo }))),
    desde: h("input", { type: "date", value: ultimoReporte.desde || d0 }),
    hasta: h("input", { type: "date", value: ultimoReporte.hasta || d1 }),
    ci: h("select", {}, h("option", { value: "", text: "Todas las personas" }), base.personas.map((p) => h("option", { value: p.ci, text: p.nombre, selected: p.ci === ultimoReporte.ci }))),
    lugar: h("select", {}, h("option", { value: "", text: "Todos los lugares" }), base.lugares.map((l) => h("option", { value: l.nombre, text: l.nombre, selected: l.nombre === ultimoReporte.lugar }))),
  };
  f.periodo.onchange = () => { const r = rangoPeriodo(f.periodo.value); if (r) { f.desde.value = r[0]; f.hasta.value = r[1]; } };
  [f.desde, f.hasta].forEach((i) => i.addEventListener("change", () => { f.periodo.value = "libre"; }));
  const resultado = h("div", { class: "tarjeta" }, h("div", { class: "vacio", text: "Elegí el período y tocá Generar." }));
  let pestana = "persona", datos = null;

  const generar = async (boton) => {
    ultimoReporte = { periodo: f.periodo.value, desde: f.desde.value, hasta: f.hasta.value, ci: f.ci.value, lugar: f.lugar.value };
    resultado.replaceChildren(h("div", { class: "cargando", text: "Generando reporte…" }));
    try {
      datos = await api("reporte", { desde: f.desde.value, hasta: f.hasta.value, ci: f.ci.value, lugar: f.lugar.value });
      pintar();
    } catch (e) { if (!(e instanceof ErrorSesion)) resultado.replaceChildren(h("div", { class: "vacio", text: e.message })); }
  };

  const pintar = () => {
    const tot = datos.totales;
    const suma = (k) => tot.reduce((s, t) => s + (Number(t[k]) || 0), 0);
    const vistas = {
      persona: () => tabla([
        { t: "Persona", v: (t) => personaCelda(t.nombre, `CI ${t.ci}`) },
        { t: "Días trabajados", num: 1, v: (t) => t.dias },
        { t: "Horas", num: 1, v: (t) => h("b", { text: fmtHoras(t.horas) }) },
        { t: "Llegadas tarde", num: 1, v: (t) => t.tardanzas ? h("span", { class: "chip ambar sin", text: `${t.tardanzas} (${t.minutosTarde} min)` }) : "0" },
        { t: "Ausencias", num: 1, v: (t) => t.ausencias ? h("span", { class: "chip rojo sin", text: String(t.ausencias) }) : "0" },
        { t: "Marcas fuera de lugar", num: 1, v: (t) => t.fuera ? h("span", { class: "chip rojo sin", text: String(t.fuera) }) : "0" },
      ], tot, { clic: (t) => (location.hash = `#/personas/${encodeURIComponent(t.ci)}`), vacio: "Sin actividad en el período.",
        pie: tot.length > 1 ? ["Total", suma("dias"), fmtHoras(suma("horas")), suma("tardanzas"), suma("ausencias"), suma("fuera")] : null }),
      dia: () => tabla([
        { t: "Fecha", v: (d) => fmtFecha(d.fecha) },
        { t: "Persona", v: (d) => h("b", { text: d.nombre }) },
        { t: "Entrada", v: (d) => d.entrada ? h("span", {}, d.entrada, d.esperada ? h("small", { class: "muted", text: ` (${d.esperada})` }) : null) : "—" },
        { t: "Salida", v: (d) => d.salida || "—" },
        { t: "Horas", num: 1, v: (d) => d.tipo === "ausencia" ? "—" : fmtHoras(d.horas) },
        { t: "Estado", v: (d) => h("div", { class: "etiquetas" }, d.tipo === "ausencia" ? h("span", { class: "chip rojo", text: "Ausente" }) : null,
          d.tarde ? h("span", { class: "chip ambar", text: `Tarde ${d.tarde} min` }) : null, d.fuera ? h("span", { class: "chip rojo", text: `${d.fuera} fuera de lugar` }) : null) },
        { t: "Lugares", v: (d) => d.lugares.join(", ") || "—" },
        { t: "Obs.", v: (d) => d.tipo === "ausencia" ? "" : h("small", { class: "muted", text: d.obs }) },
      ], datos.detalle, { claseFila: (d) => d.tipo === "ausencia" ? "ausencia" : "", vacio: "Sin datos en el período." }),
      fuera: () => tabla([
        { t: "Fecha", v: (m) => fmtFecha(m.fecha) }, { t: "Hora", v: (m) => m.hora }, { t: "Persona", v: (m) => h("b", { text: m.nombre }) },
        { t: "Tipo", v: (m) => m.tipo }, { t: "Lugar más cercano", v: (m) => m.sitio || "—" },
        { t: "Distancia", num: 1, v: (m) => m.distancia != null ? `${m.distancia} m` : "—" },
        { t: "Obs.", v: (m) => h("small", { class: "muted", text: m.obs }) },
        { t: "", v: (m) => h("div", { class: "etiquetas" }, m.foto ? h("button", { class: "btn chico sec", onclick: () => verFoto(m.fotoUrl, m.nombre) }, ic("foto"), "Foto") : null,
          m.lat != null ? h("a", { class: "btn chico sec", href: `https://maps.google.com/?q=${m.lat},${m.lng}`, target: "_blank", rel: "noopener" }, ic("mapa"), "Mapa") : null) },
      ], datos.fuera, { vacio: "Ninguna marca fuera de lugar en el período." }),
      marcas: () => tabla([
        { t: "Fecha", v: (m) => fmtFecha(m.fecha) }, { t: "Hora", v: (m) => m.hora }, { t: "Persona", v: (m) => personaCelda(m.nombre, `CI ${m.ci}`) },
        { t: "Tipo", v: (m) => h("b", { text: m.tipo }) }, { t: "Lugar", v: (m) => m.sitio || "—" },
        { t: "Ubicación", v: (m) => h("div", { class: "etiquetas" }, chipEnLugar(m.enSitio), m.distancia != null && m.enSitio === "NO" ? h("small", { class: "muted", text: `${m.distancia} m` }) : null) },
        { t: "", v: (m) => h("div", { class: "etiquetas" }, m.foto ? h("button", { class: "btn chico sec", onclick: () => verFoto(m.fotoUrl, m.nombre) }, ic("foto"), "Foto") : null,
          m.lat != null ? h("a", { class: "btn chico sec", href: `https://maps.google.com/?q=${m.lat},${m.lng}`, target: "_blank", rel: "noopener" }, ic("mapa"), "Mapa") : null) },
      ], datos.marcaciones.slice(0, 500), { vacio: "Sin marcaciones en el período." }),
    };
    const tabs = h("div", { class: "pestanas" }, [["persona", "Por persona"], ["dia", "Detalle por día"], ["marcas", `Marcaciones (${datos.marcaciones.length})`], ["fuera", `Fuera de lugar (${datos.fuera.length})`]].map(([v, t]) =>
      h("button", { class: v === pestana ? "activo" : null, text: t, onclick: () => { pestana = v; pintar(); } })));
    const rango = datos.desde === datos.hasta ? fmtFecha(datos.desde) : `${fmtFecha(datos.desde)} al ${fmtFecha(datos.hasta)}`;
    resultado.replaceChildren(
      h("div", { class: "cab" }, h("h2", { text: `Reporte${datos.lugar ? " · " + datos.lugar : ""} · ${rango}` }),
        h("button", { class: "btn prim chico", onclick: (ev) => exportar(ev.currentTarget) }, ic("descargar"), "Descargar Excel"),
        h("button", { class: "btn sec chico ocultar-movil", onclick: () => print() }, ic("imprimir"), "Imprimir")),
      h("div", { class: "kpis", style: "padding:16px 18px" },
        kpi("Horas trabajadas", fmtHoras(suma("horas"))), kpi("Días trabajados", suma("dias")),
        kpi("Llegadas tarde", suma("tardanzas"), suma("tardanzas") ? "ambar" : "gris"),
        kpi("Ausencias", suma("ausencias"), suma("ausencias") ? "rojo" : "gris"),
        kpi("Fuera de lugar", suma("fuera"), suma("fuera") ? "rojo" : "gris")),
      tabs, vistas[pestana]());
  };

  const exportar = async (boton) => {
    boton.disabled = true;
    try {
      await descargarExcel(datos);
    } catch (e) { aviso(e.message, true); } finally { boton.disabled = false; }
  };

  const btn = h("button", { class: "btn prim", text: "Generar", onclick: (e) => generar(e.currentTarget) });
  despuesDeMostrar.push(() => generar(btn));
  return h("div", { style: "display:contents" },
    h("section", { class: "tarjeta" }, h("div", { class: "filtros" },
      campo("Período", f.periodo), campo("Desde", f.desde), campo("Hasta", f.hasta), campo("Persona", f.ci), campo("Lugar", f.lugar), btn)),
    resultado);
}

// ------------------------------------------------------------------ Excel

function cargarScript(src) {
  return new Promise((ok, mal) => {
    const sc = document.createElement("script");
    sc.src = src; sc.onload = ok; sc.onerror = () => mal(new Error("No se pudo cargar el generador de Excel. Revisá la conexión."));
    document.head.append(sc);
  });
}

/** Excel con cuatro hojas: por persona, por día, todas las marcaciones y fuera de lugar. */
async function descargarExcel(datos) {
  if (!window.XLSX) await cargarScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
  const X = window.XLSX;
  const fecha = (iso) => { if (!iso) return ""; const [y, m, d] = iso.split("-").map(Number); return { t: "n", v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000, z: "dd/mm/yyyy" }; };
  const hora = (hm) => { if (!hm) return ""; const [hh, mm] = hm.split(":").map(Number); return { t: "n", v: (hh * 60 + mm) / 1440, z: "hh:mm" }; };
  const num = (v, z = "0") => v === "" || v == null ? "" : { t: "n", v: Number(v), z };
  const texto = (v) => ({ t: "s", v: String(v ?? "") });
  const hoja = (encabezados, filas, anchos) => {
    const ws = X.utils.aoa_to_sheet([encabezados, ...filas.map((f) => f.map((c) => (c && typeof c === "object") ? c : texto(c)))]);
    ws["!cols"] = anchos.map((w) => ({ wch: w }));
    if (filas.length) ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: encabezados.length - 1 } }) };
    return ws;
  };
  const libro = X.utils.book_new();
  X.utils.book_append_sheet(libro, hoja(
    ["CI", "Persona", "Días trabajados", "Horas", "Llegadas tarde", "Minutos tarde", "Ausencias", "Marcas fuera de lugar"],
    datos.totales.map((t) => [t.ci, t.nombre, num(t.dias), num(t.horas, "0.00"), num(t.tardanzas), num(t.minutosTarde), num(t.ausencias), num(t.fuera)]),
    [12, 30, 15, 10, 14, 14, 11, 20]), "Por persona");
  X.utils.book_append_sheet(libro, hoja(
    ["Fecha", "CI", "Persona", "Entrada", "Entrada esperada", "Salida", "Horas", "Minutos tarde", "Ausente", "Marcas fuera de lugar", "Lugares", "Observación"],
    datos.detalle.map((d) => [fecha(d.fecha), d.ci, d.nombre, hora(d.entrada), hora(d.esperada), hora(d.salida), d.tipo === "ausencia" ? "" : num(d.horas, "0.00"),
      d.tarde ? num(d.tarde) : "", d.tipo === "ausencia" ? "SI" : "", d.fuera ? num(d.fuera) : "", d.lugares.join(", "), d.obs]),
    [12, 12, 30, 9, 16, 9, 8, 13, 9, 20, 30, 40]), "Por día");
  X.utils.book_append_sheet(libro, hoja(
    ["Fecha", "Hora", "CI", "Persona", "Tipo", "Lugar", "En su lugar", "Distancia (m)", "Precisión GPS (m)", "Foto", "Latitud", "Longitud", "Mapa", "Observación"],
    datos.marcaciones.slice().reverse().map((m) => [fecha(m.fecha), hora(m.hora), m.ci, m.nombre, m.tipo, m.sitio, m.enSitio === "SI" ? "SI" : m.enSitio === "NO" ? "NO" : "",
      num(m.distancia), num(m.precision), m.foto ? "SI" : "NO", num(m.lat, "0.000000"), num(m.lng, "0.000000"),
      m.lat != null ? `https://maps.google.com/?q=${m.lat},${m.lng}` : "", m.obs]),
    [12, 8, 12, 30, 9, 24, 12, 13, 16, 6, 12, 12, 42, 40]), "Marcaciones");
  X.utils.book_append_sheet(libro, hoja(
    ["Fecha", "Hora", "CI", "Persona", "Tipo", "Lugar más cercano", "Distancia (m)", "Latitud", "Longitud", "Observación"],
    datos.fuera.slice().reverse().map((m) => [fecha(m.fecha), hora(m.hora), m.ci, m.nombre, m.tipo, m.sitio, num(m.distancia), num(m.lat, "0.000000"), num(m.lng, "0.000000"), m.obs]),
    [12, 8, 12, 30, 9, 24, 13, 12, 12, 40]), "Fuera de lugar");
  const limpio = (t) => String(t).replace(/[\\/:*?"<>|]+/g, " ").trim();
  const nombre = `Provepar${datos.lugar ? " - " + limpio(datos.lugar) : ""} - ${datos.desde} al ${datos.hasta}.xlsx`;
  X.writeFile(libro, nombre, { compression: true });
}

/** Excel de una sola hoja con las marcaciones que se ven en pantalla. */
async function excelMarcaciones(lista, datos) {
  if (!lista.length) throw new Error("No hay marcaciones para descargar.");
  if (!window.XLSX) await cargarScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
  const X = window.XLSX;
  const fecha = (iso) => { const [y, m, d] = iso.split("-").map(Number); return { t: "n", v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000, z: "dd/mm/yyyy" }; };
  const hora = (hm) => { const [hh, mm] = hm.split(":").map(Number); return { t: "n", v: (hh * 60 + mm) / 1440, z: "hh:mm" }; };
  const num = (v, z = "0") => v === "" || v == null ? "" : { t: "n", v: Number(v), z };
  const texto = (v) => ({ t: "s", v: String(v ?? "") });
  const enc =["Fecha", "Hora", "CI", "Persona", "Tipo", "Lugar", "En su lugar", "Distancia (m)", "Minutos tarde", "Precisión GPS (m)", "Foto", "Latitud", "Longitud", "Mapa", "Observación"];
  const filas = lista.slice().reverse().map((m) => [fecha(m.fecha), hora(m.hora), m.ci, m.nombre, m.tipo, m.sitio, m.enSitio === "SI" ? "SI" : m.enSitio === "NO" ? "NO" : "",
    num(m.distancia), m.tarde ? num(m.tarde) : "", num(m.precision), m.foto ? "SI" : "NO", num(m.lat, "0.000000"), num(m.lng, "0.000000"),
    m.lat != null ? `https://maps.google.com/?q=${m.lat},${m.lng}` : "", m.obs].map((c) => (c && typeof c === "object") ? c : texto(c)));
  const ws = X.utils.aoa_to_sheet([enc, ...filas]);
  ws["!cols"] = [12, 8, 12, 30, 9, 24, 12, 13, 13, 16, 6, 12, 12, 42, 40].map((w) => ({ wch: w }));
  ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: enc.length - 1 } }) };
  const libro = X.utils.book_new();
  X.utils.book_append_sheet(libro, ws, "Marcaciones");
  const limpio = (t) => String(t).replace(/[\\/:*?"<>|]+/g, " ").trim();
  const rango = datos.desde === datos.hasta ? datos.desde : `${datos.desde} al ${datos.hasta}`;
  X.writeFile(libro, `Marcaciones${datos.lugar ? " - " + limpio(datos.lugar) : ""} - ${rango}.xlsx`, { compression: true });
}

// ------------------------------------------------------------------ arranque

window.addEventListener("hashchange", enrutar);
$("#actualizar").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  b.classList.add("girando");
  cachePersonas = null;
  try { await enrutar({ fresco: true }); } finally { b.classList.remove("girando"); }
});
$("#salir").addEventListener("click", () => cerrarSesion("", true));
$("#salir-movil").addEventListener("click", () => cerrarSesion("", true));

(async function iniciar() {
  if (DEMO) {
    sesion = { token: "demo", exp: Date.now() / 1000 + 86400, usuario: { email: "encargado@ejemplo.com", nombre: "Encargado de prueba" } };
    return entrarAlSistema();
  }
  const s = leerSesion();
  if (!s) return mostrarIngreso();
  sesion = s;
  // Al recargar con la sesión abierta se entra directo; el servidor la vuelve a validar en cada pedido.
  if (s.usuario) {
    entrarAlSistema();
    api("sesion").then((r) => { sesion.usuario = r.usuario; guardarSesion(sesion); }).catch(() => {});
    return;
  }
  try {
    const r = await api("sesion");
    sesion.usuario = r.usuario;
    guardarSesion(sesion);
    entrarAlSistema();
  } catch (e) {
    if (!(e instanceof ErrorSesion)) mostrarIngreso(e.message);
  }
})();
