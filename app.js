import { ENDPOINT } from "./config.js";

const campo = (id) => document.getElementById(id);
const ingreso = campo("ingreso");
const marcar = campo("marcar");
const ci = campo("ci");
const pin = campo("pin");
const tipo = campo("tipo");
const foto = campo("foto");
const estado = campo("estado");
const demo = ["localhost", "127.0.0.1"].includes(location.hostname) &&
  new URLSearchParams(location.search).get("demo") === "1";
const marcasDemo = new Map();
let credenciales;
let pendiente;

try { ci.value = localStorage.getItem("provepar-ci") || ""; } catch { /* almacenamiento opcional */ }
campo("demo").hidden = !demo;
campo("captura").hidden = demo;
foto.required = !demo;

function informar(mensaje, tono = "") {
  estado.dataset.tipo = tono;
  estado.textContent = mensaje;
}

function esperar(form, activo) {
  for (const control of form.elements) control.disabled = activo;
  form.setAttribute("aria-busy", String(activo));
}

function actualizarBoton() {
  campo("registrar").textContent = "Registrar " + tipo.value.toLowerCase();
}

async function api(datos) {
  if (demo) return simular(datos);
  if (!ENDPOINT) throw new Error("La planilla todavía se está conectando a la aplicación.");
  let respuesta;
  try {
    respuesta = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      credentials: "omit",
      body: JSON.stringify(datos),
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    throw new Error("No pudimos confirmar la operación. Revisá la conexión y volvé a intentar.");
  }
  if (!respuesta.ok) throw new Error("El servicio de asistencia no está disponible.");
  const resultado = await respuesta.json().catch(() => {
    throw new Error("El servicio de asistencia no está disponible.");
  });
  if (!resultado.ok) throw new Error(resultado.error || "No se pudo completar la operación.");
  return resultado;
}

function simular(datos) {
  if (!["00000001", "00000002"].includes(datos.ci) || datos.pin !== "123456") {
    throw new Error("CI o PIN incorrecto.");
  }
  const empleado = { nombre: "Persona de prueba " + Number(datos.ci) };
  const ultima = marcasDemo.get(datos.ci);
  if (datos.accion === "identificar") {
    return { empleado, ultima, sugerido: ultima?.tipo === "Entrada" ? "Salida" : "Entrada" };
  }
  const ahora = new Date();
  const marcacion = {
    tipo: datos.tipo,
    hora: ahora.toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit" }),
    fecha: ahora.toLocaleDateString("es-PY"),
  };
  marcasDemo.set(datos.ci, marcacion);
  return { marcacion };
}

function ubicar() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Este navegador no ofrece acceso a la ubicación."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, precision: coords.accuracy }),
      ({ code }) => reject(new Error(code === 1
        ? "Habilitá el permiso de ubicación y volvé a intentar."
        : "No pudimos obtener la ubicación. Volvé a intentar donde haya señal.")),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  });
}

async function comprimir(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();
    const escala = Math.min(1, 800 / Math.max(imagen.width, imagen.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(imagen.width * escala));
    canvas.height = Math.max(1, Math.round(imagen.height * escala));
    canvas.getContext("2d", { alpha: false }).drawImage(imagen, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", .72);
  } catch {
    throw new Error("No pudimos leer la foto. Tomá otra y volvé a intentar.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function volver() {
  credenciales = undefined;
  pendiente = undefined;
  pin.value = "";
  foto.value = "";
  marcar.hidden = true;
  ingreso.hidden = false;
  (ci.value ? pin : ci).focus();
}

ingreso.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const datos = { ci: ci.value, pin: pin.value };
  esperar(ingreso, true);
  informar("Verificando…");
  try {
    const resultado = await api({ ...datos, accion: "identificar" });
    if (!demo) {
      try { localStorage.setItem("provepar-ci", datos.ci); } catch { /* almacenamiento opcional */ }
    }
    credenciales = datos;
    pin.value = "";
    campo("empleado").textContent = resultado.empleado.nombre;
    const ultima = resultado.ultima;
    campo("ultima").textContent = ultima ? `${ultima.tipo} anterior · ${ultima.fecha} ${ultima.hora}` : "Primera marcación";
    tipo.value = resultado.sugerido;
    actualizarBoton();
    ingreso.hidden = true;
    marcar.hidden = false;
    tipo.focus();
    informar("");
  } catch (error) {
    pin.value = "";
    informar(error.message, "error");
  } finally {
    esperar(ingreso, false);
  }
});

tipo.addEventListener("change", () => { pendiente = undefined; actualizarBoton(); });
foto.addEventListener("change", () => { pendiente = undefined; });
campo("atras").addEventListener("click", () => { volver(); informar(""); });

marcar.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const archivo = foto.files[0];
  esperar(marcar, true);
  try {
    if (!pendiente) {
      informar(demo ? "Preparando marcación de prueba…" : "Obteniendo ubicación y preparando la foto…");
      const evidencia = demo ? {} : await Promise.all([ubicar(), comprimir(archivo)]).then(
        ([posicion, fotoProcesada]) => ({ ...posicion, foto: fotoProcesada }),
      );
      pendiente = { ...evidencia, ...credenciales, accion: "marcar", tipo: tipo.value, solicitud: crypto.randomUUID() };
    }
    informar("Registrando…");
    const { marcacion } = await api(pendiente);
    volver();
    const resultado = demo ? "simulada" : "registrada";
    informar(`${marcacion.tipo} ${resultado} · ${marcacion.hora}`, "ok");
  } catch (error) {
    informar(error.message, "error");
  } finally {
    esperar(marcar, false);
  }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
