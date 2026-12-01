// Modo demostración del panel (?demo=1): datos de ejemplo en memoria con la misma lógica que el backend.
// Nada sale del navegador.

const TZ = "America/Asuncion";
const TOLERANCIA = 10;
const hoyIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const ahoraMin = () => { const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":"); return +h * 60 + +m; };
const sumarDias = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (iso) => new Date(iso + "T12:00:00Z").getUTCDay() || 7;
const min = (hm) => { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; };
const hm = (x) => `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
const clave = (t) => String(t || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const DIA_SUELTO = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 7 };
const trabaja = (dias, d) => { const k = clave(dias); if (DIA_SUELTO[k]) return d === DIA_SUELTO[k]; if (k === "dom y feriados") return d === 7; if (k === "feriados") return false;
  return ({ "lun a vie": d <= 5, "lun a sab": d <= 6, "lun a dom": true, "sab y dom": d >= 6 })[k] ?? null; };

function azar(semilla) { let s = semilla; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

const db = (() => {
  const r = azar(42);
  const lugares = [
    { nombre: "Shopping Luque", cliente: "Centro comercial", lat: -25.26718, lng: -57.48702, radio: 150, direccion: "Av. Gral. Aquino", contacto: "" },
    { nombre: "Oficinas Mburucuyá", cliente: "Estudio contable", lat: -25.28501, lng: -57.56203, radio: 100, direccion: "Mburucuyá, Asunción", contacto: "" },
    { nombre: "Colegio San Lorenzo", cliente: "Colegio privado", lat: -25.34002, lng: -57.50811, radio: 200, direccion: "San Lorenzo", contacto: "" },
    { nombre: "Depósito Mariano", cliente: "Distribuidora", lat: -25.21203, lng: -57.53004, radio: 150, direccion: "Mariano Roque Alonso", contacto: "" },
  ].map((l) => ({ ...l, activo: true }));
  const nombres = ["Ana Benítez", "Carlos Duarte", "Lucía Giménez", "María Ortiz", "Pedro Ramírez", "Rosa Villalba", "Sofía Acosta", "Juan Cáceres"];
  const personas = nombres.map((n, i) => ({ ci: String(3100000 + i * 137291), nombre: n, cargo: i % 3 ? "Limpieza" : "Supervisora de limpieza",
    telefono: `0981 ${String(200000 + i * 4321).slice(0, 3)} ${String(100 + i * 7).slice(0, 3)}`, ingreso: "2025-0" + (1 + (i % 9)) + "-10",
    direccion: "", contacto: "", observacion: "", activo: i !== 7, tienePin: true }));
  const horarios = [["07:00", "16:00"], ["06:00", "14:00"], ["08:00", "17:00"], ["13:00", "21:00"]];
  const asignaciones = [];
  personas.forEach((p, i) => {
    if (i === 6) return; // una sin lugar
    const l = lugares[i % 4];
    const [e, s] = horarios[i % 4];
    asignaciones.push({ fila: asignaciones.length + 2, ci: p.ci, sitio: l.nombre, cliente: l.cliente, dias: i % 4 === 3 ? "Lun a Vie" : "Lun a Sáb", entrada: e, salida: s, activo: true });
  });
  // Marcaciones de los últimos 35 días.
  const marcas = [];
  const hoy = hoyIso(), ahora = ahoraMin();
  for (let d = 35; d >= 0; d--) {
    const iso = sumarDias(hoy, -d);
    asignaciones.forEach((a) => {
      const p = personas.find((x) => x.ci === a.ci);
      if (!p.activo || !trabaja(a.dias, diaSemana(iso))) return;
      if (r() < .06) return; // ausencia
      const l = lugares.find((x) => x.nombre === a.sitio);
      const tarde = r() < .12 ? 12 + Math.floor(r() * 30) : Math.floor(r() * 14) - 8;
      const ent = min(a.entrada) + tarde, sal = min(a.salida) + Math.floor(r() * 20) - 5;
      const fuera = r() < .05;
      const punto = (lejos) => ({ lat: l.lat + (lejos ? .012 : (r() - .5) * .0012), lng: l.lng + (lejos ? .009 : (r() - .5) * .0012) });
      if (d === 0 && ent > ahora) return;
      const pe = punto(fuera);
      marcas.push({ fecha: iso, hora: hm(ent), ci: p.ci, nombre: p.nombre, tipo: "Entrada", sitio: l.nombre, distancia: fuera ? 1520 : Math.round(r() * 60), enSitio: fuera ? "NO" : "SI",
        ...pe, precision: 8 + Math.round(r() * 20), foto: true, fotoUrl: "demo", obs: fuera ? `Fuera de su sitio (1.5 km de ${l.nombre})` : "" });
      if (d === 0 && sal > ahora) return;
      const ps = punto(false);
      marcas.push({ fecha: iso, hora: hm(sal), ci: p.ci, nombre: p.nombre, tipo: "Salida", sitio: l.nombre, distancia: Math.round(r() * 60), enSitio: "SI",
        ...ps, precision: 8 + Math.round(r() * 20), foto: true, fotoUrl: "demo", obs: "" });
    });
  }
  marcas.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  return { lugares, personas, asignaciones, marcas };
})();

function estadoDe(p) {
  const hoy = hoyIso(), d = diaSemana(hoy), ahora = ahoraMin();
  const asig = db.asignaciones.filter((a) => a.activo && a.ci === p.ci);
  const deHoy = asig.filter((a) => trabaja(a.dias, d) !== false);
  const fijas = deHoy.filter((a) => trabaja(a.dias, d) === true), turnos = deHoy.filter((a) => trabaja(a.dias, d) === null);
  const entrada = fijas.map((a) => a.entrada).filter(Boolean).sort()[0] || "";
  const entradaTurno = turnos.map((a) => a.entrada).filter(Boolean).sort()[0] || "";
  const salidas = fijas.map((a) => a.salida).filter(Boolean).sort();
  const marcas = db.marcas.filter((m) => m.ci === p.ci);
  const mh = marcas.filter((m) => m.fecha === hoy);
  const pe = mh.find((m) => m.tipo === "Entrada"), us = mh.filter((m) => m.tipo === "Salida").pop(), ult = mh[mh.length - 1];
  let tarde = "";
  const control = entrada || entradaTurno;
  if (control && pe && min(pe.hora) - min(control) > TOLERANCIA) tarde = min(pe.hora) - min(control);
  let estado, orden;
  if (ult && ult.tipo === "Entrada") { estado = "En turno"; orden = 3; }
  else if (mh.length) { estado = "Terminó"; orden = 4; }
  else if (!asig.length) { estado = "Sin sitio asignado"; orden = 6; }
  else if (!deHoy.length) { estado = "Libre hoy"; orden = 7; }
  else if (!fijas.length && turnos.length) { estado = "Según turno"; orden = 7; }
  else if (entrada && ahora > min(entrada) + TOLERANCIA) { estado = "No marcó"; orden = 1; }
  else { estado = entrada ? "Entra " + entrada : "Sin marcar"; orden = 5; }
  if (tarde !== "" && orden > 2) orden = 2;
  return { nombre: p.nombre, ci: p.ci, sitios: [...new Set((deHoy.length ? deHoy : asig).map((a) => a.sitio))].join(", "),
    horario: entrada ? entrada + (salidas.length ? " a " + salidas[salidas.length - 1] : "") : entradaTurno ? "Turno " + entradaTurno : (asig.length && !deHoy.length ? "Libre hoy" : ""),
    estado, entrada: pe ? pe.hora : "", salida: us ? us.hora : "", tarde, ultimoLugar: ult ? ult.sitio : "", enSitio: ult ? ult.enSitio : "", obs: ult?.obs || "", orden };
}
const estados = () => db.personas.filter((p) => p.activo).map(estadoDe).sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));

function resumenDias(marcas) {
  const dias = {};
  const abiertas = {};
  const fila = (m) => (dias[m.fecha + "|" + m.ci] ||= { fecha: m.fecha, ci: m.ci, nombre: m.nombre, entrada: "", salida: "", horas: 0, n: 0, fuera: 0, sitios: {}, obs: [] });
  marcas.forEach((m) => {
    const r = fila(m);
    r.n++; if (m.enSitio === "NO") r.fuera++; if (m.sitio) r.sitios[m.sitio] = 1;
    if (m.tipo === "Entrada") { if (!r.entrada) r.entrada = m.hora; abiertas[m.ci] = m; }
    else { r.salida = m.hora; const e = abiertas[m.ci]; if (e) { fila(e).horas += (min(m.hora) - min(e.hora) + (m.fecha > e.fecha ? 1440 : 0)) / 60; delete abiertas[m.ci]; } }
  });
  Object.values(abiertas).forEach((e) => fila(e).obs.push("En turno"));
  return Object.values(dias);
}

const lugaresElegir = () => db.lugares.filter((l) => l.activo).map((l) => ({ nombre: l.nombre, cliente: l.cliente })).sort((a, b) => a.nombre.localeCompare(b.nombre));

const ops = {
  sesion: () => ({}),
  inicio: () => {
    const est = estados(), hoy = hoyIso();
    const mh = db.marcas.filter((m) => m.fecha === hoy);
    return { hoy, estado: est, marcas: mh.slice(-40).reverse(),
      kpis: { enTurno: est.filter((e) => e.estado === "En turno").length, noMarco: est.filter((e) => e.estado === "No marcó").length,
        tarde: est.filter((e) => e.tarde !== "").length, fuera: new Set(mh.filter((m) => m.enSitio === "NO").map((m) => m.ci)).size,
        marcaciones: mh.length, personas: est.length, sinSitio: est.filter((e) => e.estado === "Sin sitio asignado").length } };
  },
  personas: () => {
    const est = Object.fromEntries(estados().map((e) => [e.ci, e]));
    return { lugares: lugaresElegir(), personas: db.personas.map((p) => ({ ci: p.ci, nombre: p.nombre, cargo: p.cargo, telefono: p.telefono, activo: p.activo,
      lugares: [...new Set(db.asignaciones.filter((a) => a.activo && a.ci === p.ci).map((a) => a.sitio))], estado: est[p.ci]?.estado || (p.activo ? "" : "Inactivo"),
      entrada: est[p.ci]?.entrada || "", tarde: est[p.ci]?.tarde ?? "" })).sort((a, b) => a.nombre.localeCompare(b.nombre)) };
  },
  persona: ({ ci }) => {
    const p = db.personas.find((x) => x.ci === String(ci).replace(/\D/g, ""));
    if (!p) throw new Error("No existe la persona con CI " + ci + ".");
    const hoy = hoyIso(), mes = hoy.slice(0, 7);
    const marcas = db.marcas.filter((m) => m.ci === p.ci && m.fecha >= sumarDias(hoy, -44));
    const delMes = resumenDias(marcas).filter((d) => d.fecha.slice(0, 7) === mes);
    return { persona: { ...p }, hoy: p.activo ? estadoDe(p) : null, asignaciones: db.asignaciones.filter((a) => a.activo && a.ci === p.ci),
      marcas: marcas.slice(-80).reverse(), lugares: lugaresElegir(),
      mes: { horas: Math.round(delMes.reduce((s, d) => s + d.horas, 0) * 10) / 10, dias: delMes.length, fuera: delMes.reduce((s, d) => s + d.fuera, 0) } };
  },
  guardarPersona: ({ nuevo, persona: d }) => {
    const ci = String(d.ci || "").replace(/\D/g, "");
    if (!/^\d{3,10}$/.test(ci)) throw new Error("La cédula debe tener solo números.");
    if (String(d.nombre || "").trim().length < 3) throw new Error("Escribí el nombre completo.");
    if (d.pin && !/^\d{4,8}$/.test(d.pin)) throw new Error("El PIN debe tener de 4 a 8 números.");
    const pin = nuevo || d.cambiarPin ? (d.pin || String(100000 + Math.floor(Math.random() * 900000))) : "";
    if (nuevo) {
      if (db.personas.some((p) => p.ci === ci)) throw new Error("Ya existe un empleado con la CI " + ci + ".");
      db.personas.push({ ci, nombre: d.nombre.trim(), cargo: d.cargo, telefono: d.telefono, ingreso: d.ingreso, direccion: d.direccion, contacto: d.contacto, observacion: d.observacion, activo: true, tienePin: true });
      if (d.sitio) {
        const l = db.lugares.find((x) => x.nombre === d.sitio);
        db.asignaciones.push({ fila: db.asignaciones.length + 2, ci, sitio: d.sitio, cliente: l.cliente, dias: d.dias, entrada: d.entrada, salida: d.salida, activo: true });
      }
    } else {
      const p = db.personas.find((x) => x.ci === ci);
      Object.assign(p, { nombre: d.nombre.trim(), cargo: d.cargo, telefono: d.telefono, ingreso: d.ingreso, direccion: d.direccion, contacto: d.contacto, observacion: d.observacion, activo: d.activo !== false });
    }
    return { ci, pin };
  },
  asignar: ({ asignacion: a }) => {
    if (db.asignaciones.some((x) => x.activo && x.ci === a.ci && x.sitio === a.sitio && clave(x.dias) === clave(a.dias))) throw new Error("Esa persona ya tiene ese lugar con esos mismos días. Cambiá el horario desde \"Horario\".");
    const l = db.lugares.find((x) => x.nombre === a.sitio);
    db.asignaciones.push({ fila: db.asignaciones.length + 2, ci: a.ci, sitio: a.sitio, cliente: l.cliente, dias: a.dias, entrada: a.entrada, salida: a.salida, activo: true });
    return {};
  },
  editarAsignacion: ({ asignacion: a }) => { Object.assign(db.asignaciones.find((x) => x.fila === a.fila), { dias: a.dias, entrada: a.entrada, salida: a.salida }); return {}; },
  quitarAsignacion: ({ fila }) => { db.asignaciones.find((a) => a.fila === fila).activo = false; return {}; },
  lugares: () => ({ lugares: db.lugares.map((l) => ({ ...l, personas: db.asignaciones.filter((a) => a.activo && a.sitio === l.nombre)
    .map((a) => ({ ci: a.ci, nombre: db.personas.find((p) => p.ci === a.ci).nombre, dias: a.dias, entrada: a.entrada, salida: a.salida })) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre)) }),
  guardarLugar: ({ nuevo, lugar: d }) => {
    if (String(d.nombre || "").trim().length < 2) throw new Error("Poné un nombre corto para el lugar.");
    if (!(d.radio >= 20 && d.radio <= 5000)) throw new Error("El radio tiene que estar entre 20 y 5000 metros.");
    const otro = db.lugares.find((l) => clave(l.nombre) === clave(d.nombre));
    if (nuevo) {
      if (otro) throw new Error(`Ya existe un lugar llamado "${d.nombre}".`);
      db.lugares.push({ nombre: d.nombre.trim(), cliente: d.cliente, lat: d.lat, lng: d.lng, radio: d.radio, direccion: d.direccion, contacto: d.contacto, activo: true });
    } else {
      const l = db.lugares.find((x) => x.nombre === d.original);
      if (otro && otro !== l) throw new Error(`Ya existe un lugar llamado "${d.nombre}".`);
      db.asignaciones.forEach((a) => { if (a.sitio === l.nombre) { a.sitio = d.nombre.trim(); a.cliente = d.cliente; } });
      Object.assign(l, { nombre: d.nombre.trim(), cliente: d.cliente, lat: d.lat, lng: d.lng, radio: d.radio, direccion: d.direccion, contacto: d.contacto, activo: d.activo !== false });
    }
    return {};
  },
  mapa: ({ dias, ci }) => {
    const desde = sumarDias(hoyIso(), -(Math.max(1, dias) - 1));
    return { sitios: db.lugares.filter((l) => l.activo), marcas: db.marcas.filter((m) => m.fecha >= desde && (!ci || m.ci === ci)).map((m) => ({ ...m, cuando: `${m.fecha.slice(8)}/${m.fecha.slice(5, 7)} ${m.hora}` })) };
  },
  reporte: ({ desde, hasta, ci, lugar }) => {
    if (!desde || !hasta) throw new Error("Elegí las fechas.");
    if (hasta < desde) throw new Error('La fecha "hasta" es anterior a "desde".');
    const marcas = db.marcas.filter((m) => m.fecha >= sumarDias(desde, -1) && m.fecha <= hasta && (!ci || m.ci === ci));
    const esperada = (pci, iso) => {
      const l = db.asignaciones.filter((a) => a.activo && a.ci === pci && trabaja(a.dias, diaSemana(iso)) === true);
      return { trabaja: l.length > 0, entrada: l.map((a) => a.entrada).sort()[0] || "", lugares: l.map((a) => a.sitio) };
    };
    const detalle = resumenDias(marcas).filter((d) => d.fecha >= desde && d.fecha <= hasta).map((d) => {
      const e = esperada(d.ci, d.fecha);
      const t = e.entrada && d.entrada && min(d.entrada) - min(e.entrada) > TOLERANCIA ? min(d.entrada) - min(e.entrada) : 0;
      return { fecha: d.fecha, ci: d.ci, nombre: d.nombre, entrada: d.entrada, salida: d.salida, esperada: e.entrada, horas: Math.round(d.horas * 100) / 100,
        marcaciones: d.n, fuera: d.fuera, tarde: t, lugares: Object.keys(d.sitios), obs: d.obs.join("; "), tipo: "trabajo" };
    });
    const hoy = hoyIso(), con = new Set(detalle.map((d) => d.fecha + "|" + d.ci));
    db.personas.filter((p) => p.activo && (!ci || p.ci === ci)).forEach((p) => {
      for (let iso = desde; iso <= hasta && iso <= hoy; iso = sumarDias(iso, 1)) {
        if (con.has(iso + "|" + p.ci)) continue;
        if (p.ingreso && iso < p.ingreso) continue;
        const e = esperada(p.ci, iso);
        if (!e.trabaja) continue;
        if (iso === hoy && (!e.entrada || ahoraMin() <= min(e.entrada) + TOLERANCIA)) continue;
        detalle.push({ fecha: iso, ci: p.ci, nombre: p.nombre, entrada: "", salida: "", esperada: e.entrada, horas: 0, marcaciones: 0, fuera: 0, tarde: 0, lugares: e.lugares, obs: "No marcó", tipo: "ausencia" });
      }
    });
    const delLugar = new Set(db.asignaciones.filter((a) => a.activo && a.sitio === lugar).map((a) => a.ci));
    const filtradas = detalle.filter((d) => !lugar || delLugar.has(d.ci) || d.lugares.includes(lugar))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.nombre.localeCompare(b.nombre));
    const tot = {};
    filtradas.forEach((d) => {
      const t = tot[d.ci] ||= { ci: d.ci, nombre: d.nombre, dias: 0, horas: 0, tardanzas: 0, minutosTarde: 0, ausencias: 0, fuera: 0 };
      if (d.tipo === "ausencia") { t.ausencias++; return; }
      t.dias++; t.horas += d.horas; t.fuera += d.fuera; if (d.tarde) { t.tardanzas++; t.minutosTarde += d.tarde; }
    });
    const marcaciones = marcas.filter((m) => m.fecha >= desde && (!lugar || m.sitio === lugar || delLugar.has(m.ci))).reverse();
    return { desde, hasta, lugar: lugar || "", marcaciones, detalle: filtradas, totales: Object.values(tot).map((t) => ({ ...t, horas: Math.round(t.horas * 100) / 100 })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
      fuera: marcaciones.filter((m) => m.enSitio === "NO") };
  },
  foto: () => ({ foto: "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640"><rect width="100%" height="100%" fill="#EEEFFA"/><text x="50%" y="50%" font-family="Poppins,Arial" font-size="22" fill="#3F4093" text-anchor="middle">Foto de ejemplo</text></svg>') }),
};

export async function demoApi(op, datos) {
  await new Promise((r) => setTimeout(r, 250));
  if (!ops[op]) throw new Error("Operación no válida.");
  return structuredClone({ ok: true, usuario: { email: "encargado@ejemplo.com", nombre: "Encargado de prueba" }, ...ops[op](datos || {}) });
}
