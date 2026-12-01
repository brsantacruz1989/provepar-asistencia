import { ENDPOINT } from "./config.js?v=9";

// Si el navegador mezcla una pagina vieja con este codigo, recargar una vez sin cache.
if (!document.getElementById("p-ingreso")) {
  let recargado = false;
  try { recargado = sessionStorage.getItem("provepar-recarga") === "1"; sessionStorage.setItem("provepar-recarga", "1"); } catch { /* opcional */ }
  if (!recargado) location.replace(location.pathname + "?v=" + Date.now());
  throw new Error("Version vieja de la pagina");
}
try { sessionStorage.removeItem("provepar-recarga"); } catch { /* opcional */ }

const $ = (id) => document.getElementById(id);
const demo = ["localhost", "127.0.0.1"].includes(location.hostname) &&
  new URLSearchParams(location.search).get("demo") === "1";
const marcasDemo = new Map();
const PANTALLAS = ["ingreso", "permisos", "tipo", "ubicacion", "camara", "confirmar", "listo"];
const ZONA = "America/Asuncion";
const PRECISION_MAX = 150;   // metros: con menos precisión no se deja marcar

const estado = {
  credenciales: null, empleado: null, tipo: null,
  posicion: null, foto: null, solicitud: null,
};

// ---------------------------------------------------------------- Utilidades

const fmtHora = (d, seg = false) => d.toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit", ...(seg && { second: "2-digit" }), hour12: false, timeZone: ZONA });
const fmtFecha = (d) => d.toLocaleDateString("es-PY", { weekday: "long", day: "numeric", month: "long", timeZone: ZONA });

function tick() {
  const ahora = new Date();
  $("reloj").textContent = fmtHora(ahora);
  $("hora-grande").textContent = fmtHora(ahora);
  $("fecha").textContent = fmtFecha(ahora);
}
tick();
setInterval(tick, 1000);

function ir(nombre) {
  for (const p of PANTALLAS) $("p-" + p).hidden = p !== nombre;
  document.body.classList.toggle("modo-camara", nombre === "camara");
  const orden = ["ubicacion", "camara", "confirmar"];
  const i = orden.indexOf(nombre);
  $("pasos").hidden = i < 0;
  document.querySelectorAll("#pasos li").forEach((li, j) => {
    li.classList.toggle("activo", j === i);
    li.classList.toggle("hecho", j < i);
  });
  if (nombre !== "ubicacion") detenerGps();
  if (nombre !== "camara") detenerCamara();
  if (nombre === "ubicacion") iniciarGps();
  if (nombre === "camara") iniciarCamara();
  if (nombre === "confirmar") prepararResumen();
  window.scrollTo(0, 0);
}

function cargando(boton, activo, texto) {
  boton.disabled = activo;
  boton.classList.toggle("cargando", activo);
  if (texto) boton.textContent = texto;
}

function vibrar(ms = 30) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* opcional */ } }

// ---------------------------------------------------------------- Backend

// Compatibles con celulares viejos (iOS 12+, Android 7+).
function limite(ms) {
  if (typeof AbortController === "undefined") return undefined;
  const control = new AbortController();
  setTimeout(() => control.abort(), ms);
  return control.signal;
}

function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function api(datos) {
  if (demo) return simular(datos);
  if (!ENDPOINT) throw new Error("La aplicación todavía no está conectada a la planilla.");
  let respuesta;
  try {
    respuesta = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      credentials: "omit",
      body: JSON.stringify(datos),
      signal: limite(45000),
    });
  } catch {
    throw new Error("Sin conexión. Revisá tus datos móviles o Wi-Fi y volvé a intentar.");
  }
  if (!respuesta.ok) throw new Error("El servicio no está disponible. Intentá en un momento.");
  const r = await respuesta.json().catch(() => { throw new Error("El servicio no está disponible."); });
  if (!r.ok) throw new Error(r.error || "No se pudo completar la operación.");
  return r;
}

async function simular(datos) {
  await new Promise((r) => setTimeout(r, 600));
  if (!["00000001", "00000002"].includes(datos.ci) || datos.pin !== "123456") throw new Error("CI o PIN incorrecto.");
  const empleado = { codigo: datos.ci, nombre: "Persona de prueba " + Number(datos.ci) };
  const ultima = marcasDemo.get(datos.ci) || null;
  if (datos.accion === "identificar") {
    return { empleado, ultima, sugerido: ultima && ultima.tipo === "Entrada" ? "Salida" : "Entrada" };
  }
  const ahora = new Date();
  const marcacion = { tipo: datos.tipo, hora: fmtHora(ahora), fecha: ahora.toLocaleDateString("es-PY"), sitio: "", observacion: "" };
  marcasDemo.set(datos.ci, marcacion);
  return { marcacion, empleado };
}

// ---------------------------------------------------------------- 1. Ingreso

$("demo").hidden = !demo;
try { $("ci").value = localStorage.getItem("provepar-ci") || ""; } catch { /* opcional */ }
if ($("ci").value) setTimeout(() => $("pin").focus(), 300);

$("ver-pin").addEventListener("click", () => {
  const pin = $("pin");
  const ver = pin.type === "password";
  pin.type = ver ? "text" : "password";
  $("ver-pin").textContent = ver ? "Ocultar" : "Ver";
});

for (const id of ["ci", "pin"]) {
  $(id).addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); $("msg-ingreso").textContent = ""; });
}

$("ingreso").addEventListener("submit", async (e) => {
  e.preventDefault();
  const ci = $("ci").value.trim();
  const pin = $("pin").value.trim();
  const msg = $("msg-ingreso");
  if (!ci) { msg.textContent = "Ingresá tu número de cédula."; $("ci").focus(); return; }
  if (pin.length < 4) { msg.textContent = "Ingresá tu PIN."; $("pin").focus(); return; }
  const boton = $("btn-ingresar");
  cargando(boton, true, "Verificando");
  try {
    const r = await api({ accion: "identificar", ci, pin });
    if (!demo) { try { localStorage.setItem("provepar-ci", ci); } catch { /* opcional */ } }
    estado.credenciales = { ci, pin };
    estado.empleado = r.empleado;
    $("pin").value = "";
    if (await verificarPermisos()) mostrarTipo(r);
    else estado.pendiente = r;
  } catch (error) {
    msg.textContent = error.message;
    $("pin").value = "";
    vibrar(120);
  } finally {
    cargando(boton, false, "Ingresar");
  }
});

// ---------------------------------------------------------------- 1b. Permisos

const esIosPerm = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function permEstado(cual, est, texto) {
  $("perm-" + cual).dataset.estado = est;
  $("perm-" + cual + "-txt").textContent = texto;
}

function pedirUbicacion() {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok({ ok: false, texto: "Este navegador no da la ubicación. Usá Chrome o Safari actualizados." });
    navigator.geolocation.getCurrentPosition(
      () => ok({ ok: true }),
      (e) => ok({ ok: false, texto: e.code === 1 ? "Bloqueada. Hay que permitirla en el navegador." : "El GPS está apagado o sin señal. Encendé la ubicación del celular." }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

async function pedirCamara() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error(), { name: "NotSupportedError" });
    const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    f.getTracks().forEach((t) => t.stop());
    return { ok: true };
  } catch (e) {
    const texto = e.name === "NotAllowedError" || e.name === "SecurityError" ? "Bloqueada. Hay que permitirla en el navegador."
      : e.name === "NotFoundError" || e.name === "OverconstrainedError" ? "No encontramos una cámara en este dispositivo."
      : e.name === "NotReadableError" ? "Otra app está usando la cámara. Cerrala y volvé a intentar."
      : "Este navegador no permite usar la cámara. Usá Chrome o Safari actualizados.";
    return { ok: false, texto };
  }
}

/** Pide ubicación y cámara antes de dejar marcar. Devuelve true solo si están las dos. */
async function verificarPermisos() {
  if (demo) return true;
  ir("permisos");
  $("perm-ayuda").hidden = true;
  $("perm-reintentar").hidden = true;
  $("perm-aviso").hidden = false;
  permEstado("ubicacion", "pendiente", "Pidiendo permiso…");
  permEstado("camara", "pendiente", "Esperando…");
  const u = await pedirUbicacion();
  permEstado("ubicacion", u.ok ? "ok" : "error", u.ok ? "Permitida" : u.texto);
  permEstado("camara", "pendiente", "Pidiendo permiso…");
  const c = await pedirCamara();
  permEstado("camara", c.ok ? "ok" : "error", c.ok ? "Permitida" : c.texto);
  if (u.ok && c.ok) return true;
  $("perm-aviso").hidden = true;
  $("perm-ayuda").hidden = false;
  $("perm-pasos-ios").hidden = !esIosPerm;
  $("perm-pasos-android").hidden = esIosPerm;
  $("perm-reintentar").hidden = false;
  vibrar(150);
  return false;
}

$("perm-reintentar").addEventListener("click", async () => {
  if (await verificarPermisos() && estado.pendiente) { const r = estado.pendiente; estado.pendiente = null; mostrarTipo(r); }
});
$("perm-salir").addEventListener("click", () => salir());
// Si vuelve a la app después de cambiar los permisos en Ajustes, se revisa solo.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !$("p-permisos").hidden && estado.pendiente) $("perm-reintentar").click();
});

// ---------------------------------------------------------------- 2. Tipo

function mostrarTipo(r) {
  const nombre = r.empleado.nombre || "";
  $("nombre").textContent = nombre;
  $("avatar").textContent = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  $("ultima").textContent = r.ultima ? `Última: ${r.ultima.tipo.toLowerCase()} el ${r.ultima.fecha} a las ${r.ultima.hora}` : "Todavía no tenés marcaciones.";
  document.querySelectorAll(".tipo").forEach((b) => b.classList.toggle("sugerido", b.dataset.tipo === r.sugerido));
  ir("tipo");
}

document.querySelectorAll(".tipo").forEach((b) => b.addEventListener("click", () => {
  vibrar();
  estado.tipo = b.dataset.tipo;
  estado.posicion = null;
  estado.foto = null;
  estado.solicitud = null;
  ir("ubicacion");
}));

$("salir").addEventListener("click", () => salir());
document.querySelectorAll("[data-atras]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.atras)));

function salir() {
  estado.credenciales = estado.empleado = estado.tipo = estado.posicion = estado.foto = estado.solicitud = estado.pendiente = null;
  $("msg-registro").textContent = "";
  ir("ingreso");
}

// ---------------------------------------------------------------- 3. Ubicación

let mapa, marcador, circulo, vigilancia, plazo;

function crearMapa(id, lat, lng, zoom = 17, interactivo = true) {
  if (!window.L) return null;
  const m = L.map(id, { zoomControl: interactivo, attributionControl: true, dragging: interactivo, scrollWheelZoom: false, doubleClickZoom: interactivo, touchZoom: interactivo }).setView([lat, lng], zoom);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
  return m;
}

const iconoYo = () => L.divIcon({ className: "", html: '<div class="yo"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });

function gpsEstado(tipo, titulo, detalle) {
  $("gps-estado").dataset.estado = tipo;
  $("gps-titulo").textContent = titulo;
  $("gps-detalle").textContent = detalle;
}

function iniciarGps() {
  $("gps-ayuda").hidden = true;
  $("gps-reintentar").hidden = true;
  $("gps-ok").disabled = !estado.posicion;
  if (estado.posicion) { pintarPosicion(estado.posicion); }
  else {
    $("mapa-velo").classList.remove("oculto");
    $("velo-texto").textContent = "Buscando tu ubicación…";
    gpsEstado("buscando", "Buscando señal GPS…", "Si el celular lo pide, tocá Permitir.");
  }
  if (!navigator.geolocation) return gpsFallo({ code: 2 });
  detenerGps();
  vigilancia = navigator.geolocation.watchPosition(recibirPosicion, gpsFallo, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
  plazo = setTimeout(() => {
    if (!estado.posicion) gpsFallo({ code: 3 });
    else if (estado.posicion.precision > PRECISION_MAX) vibrar(120);
  }, 30000);
}

function detenerGps() {
  if (vigilancia != null) navigator.geolocation.clearWatch(vigilancia);
  vigilancia = null;
  clearTimeout(plazo);
}

function recibirPosicion({ coords }) {
  const nueva = { lat: coords.latitude, lng: coords.longitude, precision: Math.round(coords.accuracy) };
  // Nos quedamos con la lectura más precisa.
  if (estado.posicion && estado.posicion.precision < nueva.precision) return;
  estado.posicion = nueva;
  pintarPosicion(nueva);
}

function pintarPosicion(p) {
  $("mapa-velo").classList.add("oculto");
  if (!mapa) mapa = crearMapa("mapa", p.lat, p.lng);
  if (mapa) {
    if (!marcador) {
      marcador = L.marker([p.lat, p.lng], { icon: iconoYo() }).addTo(mapa);
      circulo = L.circle([p.lat, p.lng], { radius: p.precision, color: "#4b43b8", weight: 1, fillOpacity: .12 }).addTo(mapa);
    } else {
      marcador.setLatLng([p.lat, p.lng]);
      circulo.setLatLng([p.lat, p.lng]).setRadius(p.precision);
    }
    setTimeout(() => {
      mapa.invalidateSize({ pan: false });
      mapa.setView([p.lat, p.lng], p.precision > 150 ? 16 : 18, { animate: false });
    }, 300);
  }
  const suficiente = p.precision <= PRECISION_MAX;
  if (p.precision <= 50) gpsEstado("bien", "Ubicación encontrada", `Precisión de ${p.precision} m`);
  else if (suficiente) gpsEstado("regular", "Ubicación aproximada", `Precisión de ${p.precision} m. Si podés, acercate a una ventana.`);
  else gpsEstado("error", "Esperando mejor señal GPS…", `Precisión de ${p.precision} m. Hace falta ${PRECISION_MAX} m o menos: salí al exterior o acercate a una ventana.`);
  $("gps-ok").disabled = !suficiente;
  $("gps-reintentar").hidden = suficiente;
}

function gpsFallo({ code }) {
  if (estado.posicion) return;
  detenerGps();
  if (demo) { recibirPosicion({ coords: { latitude: -25.2637, longitude: -57.487, accuracy: 18 } }); return; }
  $("mapa-velo").classList.remove("oculto");
  $("velo-texto").textContent = "Sin ubicación";
  $("gps-reintentar").hidden = false;
  if (code === 1) {
    gpsEstado("error", "Permiso de ubicación denegado", "Sin ubicación no se puede marcar.");
    $("gps-ayuda").hidden = false;
  } else {
    gpsEstado("error", "No pudimos obtener la ubicación", "Encendé el GPS del celular y volvé a intentar.");
  }
  vibrar(120);
}

$("gps-reintentar").addEventListener("click", iniciarGps);
$("gps-ok").addEventListener("click", () => {
  if (!estado.posicion || estado.posicion.precision > PRECISION_MAX) return;
  vibrar(); ir("camara");
});

// ---------------------------------------------------------------- 4. Cámara

let flujo = null;
let frontal = true;
const video = $("video");

async function iniciarCamara() {
  $("cam-error").hidden = true;
  $("visor").classList.remove("tomada");
  $("foto-previa").hidden = true;
  video.hidden = false;
  $("controles-previa").hidden = true;
  document.querySelector(".controles-cam").hidden = false;
  $("visor-guia").textContent = "Ubicá tu cara dentro del óvalo";
  detenerCamara();
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("sin cámara");
    flujo = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: frontal ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    video.srcObject = flujo;
    video.classList.toggle("espejo", frontal);
    await video.play().catch(() => {});
  } catch {
    if (demo) { video.hidden = true; return; }
    $("cam-error").hidden = false;
  }
}

function detenerCamara() {
  if (flujo) flujo.getTracks().forEach((t) => t.stop());
  flujo = null;
  video.srcObject = null;
}

$("cam-reintentar").addEventListener("click", iniciarCamara);
$("girar").addEventListener("click", () => { frontal = !frontal; iniciarCamara(); });

$("disparar").addEventListener("click", async () => {
  if (!demo && !(flujo && video.videoWidth)) {
    $("cam-error").hidden = false;
    vibrar(120);
    return;
  }
  vibrar(40);
  $("flash").classList.remove("on");
  void $("flash").offsetWidth;
  $("flash").classList.add("on");
  const datos = await capturar();
  estado.foto = datos;
  detenerCamara();
  $("foto-previa").src = datos;
  $("foto-previa").hidden = false;
  video.hidden = true;
  $("visor").classList.add("tomada");
  $("visor-guia").textContent = "¿Se ve bien tu cara?";
  document.querySelector(".controles-cam").hidden = true;
  $("controles-previa").hidden = false;
});

$("repetir").addEventListener("click", () => { estado.foto = null; iniciarCamara(); });
$("usar-foto").addEventListener("click", () => { vibrar(); ir("confirmar"); });

/** Toma el cuadro del video en vertical 3:4, lo comprime y le imprime los datos de la marcación. */
async function capturar() {
  const ancho = 720, alto = 960;
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho; lienzo.height = alto;
  const ctx = lienzo.getContext("2d", { alpha: false });
  const vw = video.videoWidth, vh = video.videoHeight;
  if (vw && vh) {
    const escala = Math.max(ancho / vw, alto / vh);
    const w = vw * escala, h = vh * escala;
    ctx.save();
    if (frontal) { ctx.translate(ancho, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, (ancho - w) / 2, (alto - h) / 2, w, h);
    ctx.restore();
  } else {
    const g = ctx.createLinearGradient(0, 0, ancho, alto);
    g.addColorStop(0, "#4b43b8"); g.addColorStop(1, "#29265c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, ancho, alto);
    ctx.fillStyle = "#fff"; ctx.font = "bold 44px system-ui"; ctx.textAlign = "center";
    ctx.fillText("Foto de prueba", ancho / 2, alto / 2);
  }
  sellar(ctx, ancho, alto);
  let calidad = .8, url = lienzo.toDataURL("image/jpeg", calidad);
  while (url.length > 550000 && calidad > .4) { calidad -= .1; url = lienzo.toDataURL("image/jpeg", calidad); }
  return url;
}

function sellar(ctx, ancho, alto) {
  const ahora = new Date();
  const p = estado.posicion;
  const lineas = [
    `${(estado.tipo || "").toUpperCase()} · ${ahora.toLocaleDateString("es-PY", { timeZone: ZONA })} ${fmtHora(ahora, true)}`,
    `${estado.empleado ? estado.empleado.nombre : ""} · CI ${estado.credenciales ? estado.credenciales.ci : ""}`,
    p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (±${p.precision} m)` : "",
  ].filter(Boolean);
  const alt = 34 + lineas.length * 32;
  ctx.fillStyle = "rgba(30,31,77,.82)";
  ctx.fillRect(0, alto - alt, ancho, alt);
  ctx.fillStyle = estado.tipo === "Salida" ? "#CA3338" : "#3F4093";
  ctx.fillRect(0, alto - alt, ancho, 6);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "left";
  lineas.forEach((t, i) => {
    ctx.font = (i === 0 ? "bold 28px" : "24px") + " Poppins, system-ui, sans-serif";
    ctx.fillText(t, 22, alto - alt + 40 + i * 32);
  });
  if (isotipo.complete && isotipo.naturalWidth) {
    const h = 64, w = h * isotipo.naturalWidth / isotipo.naturalHeight;
    ctx.drawImage(isotipo, ancho - w - 22, alto - alt + 18, w, h);
  }
}

const isotipo = new Image();
isotipo.src = "./isotipo.png";

// ---------------------------------------------------------------- 5. Confirmar

let mapaMini, marcadorMini;

function prepararResumen() {
  const t = estado.tipo;
  $("res-tipo").textContent = t;
  $("res-tipo").className = "resumen-tipo " + t;
  $("res-foto").src = estado.foto;
  $("res-nombre").textContent = estado.empleado.nombre;
  $("res-hora").textContent = fmtHora(new Date());
  $("res-precision").textContent = `Ubicación con precisión de ${estado.posicion.precision} m`;
  $("registrar").textContent = "Registrar " + t.toLowerCase();
  $("registrar").classList.toggle("rojo", t === "Salida");
  $("msg-registro").textContent = "";
  const { lat, lng } = estado.posicion;
  setTimeout(() => {
    if (!mapaMini) mapaMini = crearMapa("res-mapa", lat, lng, 17, false);
    if (!mapaMini) return;
    mapaMini.invalidateSize({ pan: false });
    mapaMini.setView([lat, lng], 17, { animate: false });
    if (!marcadorMini) marcadorMini = L.marker([lat, lng], { icon: iconoYo() }).addTo(mapaMini);
    else marcadorMini.setLatLng([lat, lng]);
  }, 350);
}

$("registrar").addEventListener("click", async () => {
  const boton = $("registrar");
  const texto = boton.textContent;
  cargando(boton, true, "Registrando");
  $("msg-registro").textContent = "";
  // El mismo identificador en los reintentos evita marcaciones duplicadas.
  if (!estado.solicitud) estado.solicitud = uuid();
  try {
    const { marcacion } = await api({
      accion: "marcar", ...estado.credenciales, tipo: estado.tipo,
      lat: estado.posicion.lat, lng: estado.posicion.lng, precision: estado.posicion.precision,
      foto: estado.foto, solicitud: estado.solicitud,
    });
    mostrarListo(marcacion);
  } catch (error) {
    $("msg-registro").textContent = error.message;
    vibrar(120);
  } finally {
    cargando(boton, false, texto);
  }
});

// ---------------------------------------------------------------- 6. Listo

let autoSalida;

function mostrarListo(m) {
  vibrar([40, 60, 40]);
  $("listo").className = "listo " + m.tipo;
  $("listo-titulo").textContent = `${m.tipo} registrada`;
  $("listo-hora").textContent = m.hora;
  $("listo-detalle").textContent = `${estado.empleado.nombre} · ${m.fecha}` + (m.sitio ? ` · ${m.sitio}` : "") + (demo ? " · demo, no se guardó" : "");
  $("listo-obs").hidden = !m.observacion;
  $("listo-obs").textContent = m.observacion || "";
  ir("listo");
  clearTimeout(autoSalida);
  autoSalida = setTimeout(salir, 20000);
}

$("terminar").addEventListener("click", () => { clearTimeout(autoSalida); salir(); });

// ---------------------------------------------------------------- Instalar (Android e iPhone)

const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const esIos = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let avisoInstalar = null;

if (!instalada && esIos) {
  $("instalar").hidden = false;
  $("instalar-texto").textContent = "Agregala a tu pantalla de inicio.";
}
// Android sin instalacion automatica (navegador viejo o ya intentada): igual se ofrece la ayuda.
if (!instalada && !esIos && /android/i.test(navigator.userAgent)) {
  setTimeout(() => { if (!avisoInstalar && $("instalar").hidden) { $("instalar").hidden = false; $("btn-instalar").textContent = "Cómo"; } }, 2500);
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  avisoInstalar = e;
  if (!instalada) $("instalar").hidden = false;
});
window.addEventListener("appinstalled", () => { $("instalar").hidden = true; avisoInstalar = null; });

function ayudaInstalar() {
  $("hoja-titulo").textContent = esIos ? "Instalar en iPhone" : "Agregar a la pantalla de inicio";
  $("pasos-ios").hidden = !esIos;
  $("pasos-android").hidden = esIos;
  $("hoja-ios").hidden = false;
}

$("btn-instalar").addEventListener("click", async () => {
  if (avisoInstalar) {
    avisoInstalar.prompt();
    const { outcome } = await avisoInstalar.userChoice.catch(() => ({}));
    avisoInstalar = null;
    if (outcome === "accepted") {
      // La instalacion la termina Google Play y a veces falla (poco espacio, Play viejo).
      // El aviso queda con el plan B hasta que llegue "appinstalled".
      $("instalar-texto").textContent = "Instalando… Si no aparece el ícono, tocá Ayuda.";
      $("btn-instalar").textContent = "Ayuda";
    }
  } else {
    ayudaInstalar();
  }
});
$("cerrar-ios").addEventListener("click", () => { $("hoja-ios").hidden = true; });
$("hoja-ios").addEventListener("click", (e) => { if (e.target.id === "hoja-ios") $("hoja-ios").hidden = true; });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
