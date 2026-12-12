(() => {
  const sb = supabase.createClient(CONFIG.url, CONFIG.clave);
  const $ = (id) => document.getElementById(id);
  const N = Calculo.numero;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MOMENTOS = ["1", "2", "F"];
  const NOMBRE_MOMENTO = { 1: "MOMENTO 1", 2: "MOMENTO 2", F: "MOMENTO FINAL" };
  const TIPO_TXT = { control: "Control", practico: "Práctico", validacion: "Validación", parcial1: "Examen parcial 1", parcial2: "Examen parcial 2", final: "Examen final" };
  const ORDEN_TIPO = { control: 1, practico: 2, validacion: 3 };

  const S = { materias: [], materia: null, unidades: [], alumnos: [], acts: [], notas: new Map(), colapsadas: new Set() };
  const k = (act, alu) => act + "|" + alu;
  const valorDe = (aluId) => (actId) => S.notas.get(k(actId, aluId)) ?? null;

  /* ---------- utilidades de interfaz ---------- */
  function aviso(texto, error = false) {
    const a = $("aviso");
    a.textContent = texto;
    a.className = "aviso ver" + (error ? " error" : "");
    clearTimeout(a._t);
    a._t = setTimeout(() => (a.className = "aviso"), 3000);
  }

  function mostrar(vista) {
    ["vistaLogin", "vistaMaterias", "vistaMateria", "vistaResumen"].forEach((v) => $(v).classList.toggle("oculto", v !== vista));
  }

  function modal(html) {
    const f = document.createElement("div");
    f.className = "modal-fondo";
    f.innerHTML = `<div class="modal vidrio">${html}</div>`;
    document.body.appendChild(f);
    const cerrar = () => f.remove();
    f.addEventListener("mousedown", (e) => { if (e.target === f) cerrar(); });
    f.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
    return { el: f, cerrar };
  }

  function formulario(titulo, campos, textoBoton = "Guardar", extra = null) {
    return new Promise((resolve) => {
      const html = `<h3>${titulo}</h3><form>${campos.map((c) => {
        const ent = c.tipo === "select"
          ? `<select class="campo" name="${c.id}">${c.opciones.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(c.valor) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`
          : `<input class="campo" name="${c.id}" type="${c.tipo || "text"}" value="${esc(c.valor ?? "")}" ${c.requerido ? "required" : ""} ${c.min != null ? `min="${c.min}"` : ""} ${c.max != null ? `max="${c.max}"` : ""}>`;
        return `<div class="grupo"><label class="etiqueta">${c.etiqueta}</label>${ent}</div>`;
      }).join("")}<div class="fila-botones">${extra ? `<button type="button" class="boton peligro" data-extra style="margin-right:auto">${extra}</button>` : ""}
        <button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton primario" type="submit">${textoBoton}</button></div></form>`;
      const m = modal(html);
      const form = m.el.querySelector("form");
      const primero = form.querySelector("input,select");
      if (primero) setTimeout(() => primero.focus(), 30);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const out = {};
        campos.forEach((c) => (out[c.id] = form.elements[c.id].value.trim()));
        m.cerrar();
        resolve(out);
      });
      m.el.querySelector("[data-cancelar]").onclick = () => { m.cerrar(); resolve(null); };
      const ex = m.el.querySelector("[data-extra]");
      if (ex) ex.onclick = () => { m.cerrar(); resolve({ __extra: true }); };
      new MutationObserver((_, obs) => { if (!document.body.contains(m.el)) { obs.disconnect(); resolve(null); } }).observe(document.body, { childList: true });
    });
  }

  function confirmar(titulo, texto, boton = "Confirmar") {
    return new Promise((resolve) => {
      const m = modal(`<h3>${titulo}</h3><p class="muted">${texto}</p><div class="fila-botones">
        <button class="boton" data-no>Cancelar</button><button class="boton primario" data-si>${boton}</button></div>`);
      m.el.querySelector("[data-no]").onclick = () => { m.cerrar(); resolve(false); };
      m.el.querySelector("[data-si]").onclick = () => { m.cerrar(); resolve(true); };
      setTimeout(() => m.el.querySelector("[data-si]").focus(), 30);
      new MutationObserver((_, obs) => { if (!document.body.contains(m.el)) { obs.disconnect(); resolve(false); } }).observe(document.body, { childList: true });
    });
  }

  function cargando(el) { el.innerHTML = '<div class="cargando"><div class="giro"></div></div>'; }

  function leerNota(texto) {
    const t = String(texto ?? "").trim().replace(",", ".");
    if (t === "") return { vacio: true };
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0 || v > 100) return { error: true };
    return { valor: Math.round(v * 100) / 100 };
  }

  /* ---------- acceso a datos ---------- */
  async function todo(consulta) {
    let out = [], desde = 0;
    for (;;) {
      const { data, error } = await consulta().range(desde, desde + 999);
      if (error) throw error;
      out = out.concat(data);
      if (data.length < 1000) break;
      desde += 1000;
    }
    return out;
  }

  async function insertar(tabla, filas, columnas = "*") {
    let out = [];
    for (let i = 0; i < filas.length; i += 500) {
      const { data, error } = await sb.from(tabla).insert(filas.slice(i, i + 500)).select(columnas);
      if (error) throw error;
      out = out.concat(data);
    }
    return out;
  }

  /* ---------- sesión ---------- */
  async function iniciar() {
    const { data } = await sb.auth.getSession();
    if (data.session) entrar(data.session.user);
    else mostrar("vistaLogin");
  }

  function entrar(user) {
    $("sesion").classList.remove("oculto");
    $("correoDocente").textContent = user.email;
    cargarMaterias();
  }

  $("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("botonEntrar").disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("clave").value });
    $("botonEntrar").disabled = false;
    if (error) return aviso("Correo o contraseña incorrectos.", true);
    $("clave").value = "";
    entrar(data.user);
  });

  $("salir").onclick = async () => {
    await sb.auth.signOut();
    $("sesion").classList.add("oculto");
    mostrar("vistaLogin");
  };

  /* ---------- materias ---------- */
  async function cargarMaterias() {
    mostrar("vistaMaterias");
    cargando($("materias"));
    const { data, error } = await sb.from("materias").select("*, alumnos(count)").order("creado");
    if (error) return aviso("No se pudieron cargar las materias.", true);
    S.materias = data;
    pintarMaterias();
  }

  function pintarMaterias() {
    $("materias").innerHTML = S.materias.map((m) => `
      <div class="materia-item vidrio" data-id="${m.id}">
        <h3>${esc(m.nombre)}</h3>
        <div class="muted">${m.grupo ? "Grupo " + esc(m.grupo) : ""}${m.gestion ? " · " + esc(m.gestion) : ""}</div>
        <div class="chips"><span class="chip cian">${m.alumnos?.[0]?.count ?? 0} alumnos</span>
          <span class="chip violeta">${m.num_unidades} unidades</span>${m.sigla ? `<span class="chip">${esc(m.sigla)}</span>` : ""}</div>
      </div>`).join("") + `
      <div class="materia-item vidrio zona-drop" id="zonaDrop">
        <b>Arrastra aquí tu Excel</b><span class="tenue" style="font-size:13px">Cada pestaña se convierte en una materia</span></div>`;
    const z = $("zonaDrop");
    z.onclick = () => $("archivo").click();
    z.ondragover = (e) => { e.preventDefault(); z.classList.add("encima"); };
    z.ondragleave = () => z.classList.remove("encima");
    z.ondrop = (e) => { e.preventDefault(); z.classList.remove("encima"); importarArchivos(e.dataTransfer.files); };
  }

  $("materias").addEventListener("click", (e) => {
    const it = e.target.closest(".materia-item[data-id]");
    if (it) abrirMateria(it.dataset.id);
  });
  $("importar").onclick = () => $("archivo").click();
  $("archivo").onchange = (e) => { importarArchivos(e.target.files); e.target.value = ""; };
  $("copiarEnlace").onclick = async () => {
    const url = new URL("index.html", location.href).href;
    try { await navigator.clipboard.writeText(url); aviso("Enlace copiado: " + url); } catch (e) { aviso(url); }
  };

  $("nuevaMateria").onclick = async () => {
    const r = await formulario("Nueva materia", [
      { id: "nombre", etiqueta: "Materia", requerido: true },
      { id: "sigla", etiqueta: "Sigla" },
      { id: "grupo", etiqueta: "Grupo" },
      { id: "gestion", etiqueta: "Gestión", valor: "1/" + new Date().getFullYear() },
      { id: "num", etiqueta: "Número de unidades", tipo: "number", valor: 7, min: 1, max: 15, requerido: true },
    ], "Crear");
    if (!r || r.__extra) return;
    const num = Math.max(1, Math.min(15, parseInt(r.num) || 7));
    const rep = Calculo.repartoPorDefecto(num);
    try {
      const id = await crearMateria({
        datos: { nombre: r.nombre, sigla: r.sigla, grupo: r.grupo, gestion: r.gestion, num },
        unidades: rep.map((m, i) => ({ numero: i + 1, momento: m })),
        columnas: [], alumnos: [],
      });
      aviso("Materia creada");
      abrirMateria(id);
    } catch (err) { console.error(err); aviso("No se pudo crear la materia.", true); }
  };

  /* ---------- importación de Excel ---------- */
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const claveMateria = (d) => [norm(d.nombre), norm(d.grupo), norm(d.gestion)].join("|");

  async function importarArchivos(lista) {
    if (!lista || !lista.length) return;
    cargando($("materias"));
    const defs = [], errores = [];
    for (const f of lista) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
        for (const nombre of wb.SheetNames) {
          if (/instruc/i.test(nombre)) continue;
          const def = leerHoja(wb.Sheets[nombre], nombre);
          if (def) defs.push(def);
        }
      } catch (err) { console.error(err); errores.push(f.name); }
    }
    if (!defs.length) {
      await cargarMaterias();
      return aviso(errores.length ? "No se pudo leer: " + errores.join(", ") : "No encontré listas de alumnos en el archivo", true);
    }
    let planes;
    try {
      const { data: materias, error } = await sb.from("materias").select("*").order("creado");
      if (error) throw error;
      planes = [];
      const vistas = new Set();
      for (const d of defs) {
        const c = claveMateria(d.datos);
        if (vistas.has(c)) continue; // la misma materia repetida dentro de los archivos
        vistas.add(c);
        planes.push(await prepararImportacion(d, materias));
      }
    } catch (err) {
      console.error(err);
      await cargarMaterias();
      return aviso("No pude comparar el archivo con lo que ya tienes cargado.", true);
    }
    if (planes.every((p) => !p.hayCambios)) {
      await cargarMaterias();
      return aviso("No hay nada nuevo: todo lo del archivo ya estaba cargado");
    }
    if (!(await confirmarImportacion(planes))) return cargarMaterias();
    cargando($("materias"));
    let hechas = 0;
    const fallidas = [];
    for (const p of planes) {
      if (!p.hayCambios) continue;
      try { await aplicarImportacion(p); hechas++; } catch (err) { console.error(err); fallidas.push(p.def.datos.nombre); }
    }
    await cargarMaterias();
    if (fallidas.length) aviso("No se pudo completar: " + fallidas.join(", ") + ". Vuelve a cargar el archivo para terminar.", true);
    else aviso(`Listo: ${hechas} materia${hechas > 1 ? "s" : ""} al día. Revisa y publica lo nuevo.`);
  }

  function leerHoja(ws, nombreHoja) {
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    (ws["!merges"] || []).forEach((m) => {
      const v = aoa[m.s.r]?.[m.s.c];
      for (let r = m.s.r; r <= m.e.r; r++) {
        aoa[r] = aoa[r] || [];
        for (let c = m.s.c; c <= m.e.c; c++) if (aoa[r][c] == null) aoa[r][c] = v;
      }
    });
    const txt = (v) => (v == null ? "" : String(v).trim());
    const datos = { nombre: nombreHoja, sigla: "", grupo: "", gestion: "", num: null };
    for (let r = 0; r < Math.min(12, aoa.length); r++) {
      const clave = txt(aoa[r]?.[0]).toLowerCase();
      const val = txt(aoa[r]?.[1]);
      if (clave === "materia" && val) datos.nombre = val;
      else if (clave === "sigla") datos.sigla = val;
      else if (clave === "grupo") datos.grupo = val;
      else if (clave.startsWith("gesti")) datos.gestion = val;
      else if (clave.includes("unidades")) datos.num = parseInt(val) || null;
    }
    // fila de encabezado: la primera con "Registro"
    let hr = -1, colReg = 0;
    for (let r = 0; r < Math.min(40, aoa.length) && hr < 0; r++) {
      (aoa[r] || []).forEach((v, c) => { if (hr < 0 && /^registro$/i.test(txt(v))) { hr = r; colReg = c; } });
    }
    if (hr < 0) return null;

    const columnas = [], unidadesMap = new Map();
    let estructurada = false;
    const maxC = Math.max(...aoa.slice(hr, hr + 3).map((f) => (f ? f.length : 0)));
    const cuenta = {};
    for (let c = 0; c < maxC; c++) {
      const banda = txt(aoa[hr]?.[c]), u = txt(aoa[hr + 1]?.[c]), sub = txt(aoa[hr + 2]?.[c]);
      const momento = /momento\s*1/i.test(banda) ? "1" : /momento\s*2/i.test(banda) ? "2" : /final/i.test(banda) ? "F" : null;
      if (/ponderaci|nota final/i.test(u + banda)) continue;
      let m, tipo = null, unidad = null;
      if ((m = u.match(/unidad\s*(\d+)\s*control/i))) { tipo = "control"; unidad = +m[1]; }
      else if ((m = u.match(/unidad\s*(\d+)\s*pr[aá]ctic/i))) { tipo = "practico"; unidad = +m[1]; }
      else if ((m = u.match(/unidad\s*(\d+)\s*validaci/i))) { tipo = "validacion"; unidad = +m[1]; }
      else if (/examen\s*parcial\s*1/i.test(u)) tipo = "parcial1";
      else if (/examen\s*parcial\s*2/i.test(u)) tipo = "parcial2";
      else if (/^examen\s*final$/i.test(u)) tipo = "final";
      if (!tipo) continue;
      estructurada = true;
      if (unidad != null && !unidadesMap.has(unidad)) unidadesMap.set(unidad, momento || "1");
      const ck = tipo + ":" + unidad;
      cuenta[ck] = (cuenta[ck] || 0) + 1;
      const generico = `${TIPO_TXT[tipo]} ${cuenta[ck]}`;
      const nombre = tipo === "control" || tipo === "practico" ? (sub && sub !== u ? sub : generico) : TIPO_TXT[tipo];
      columnas.push({ c, tipo, unidad, nombre, orden: cuenta[ck] });
    }

    // columnas de alumnos
    let colNom = colReg + 1, colApe = null, colCorreo = null;
    if (estructurada) { colCorreo = colReg + 2; }
    else {
      (aoa[hr] || []).forEach((v, c) => {
        const t = txt(v).toLowerCase();
        if (/apellido/.test(t)) colApe = c;
        else if (/nombre/.test(t)) colNom = c;
        else if (/correo|email|mail/.test(t)) colCorreo = c;
      });
    }
    const alumnos = [], vistos = new Set();
    for (let r = hr + 1; r < aoa.length; r++) {
      const fila = aoa[r] || [];
      const reg = txt(fila[colReg]);
      if (!reg || /^registro$/i.test(reg) || vistos.has(reg)) continue;
      vistos.add(reg);
      let nombre = txt(fila[colNom]);
      if (colApe != null) nombre = (txt(fila[colApe]) + " " + nombre).trim();
      const notas = {};
      columnas.forEach((col) => {
        const v = fila[col.c];
        if (v == null || v === "") return;
        const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
        if (Number.isFinite(n) && n >= 0 && n <= 100) notas[col.c] = Math.round(n * 100) / 100;
      });
      alumnos.push({ registro: reg, nombre: nombre || reg, correo: colCorreo != null ? txt(fila[colCorreo]) || null : null, notas });
    }

    let unidades;
    if (unidadesMap.size) {
      unidades = [...unidadesMap.entries()].sort((a, b) => a[0] - b[0]).map(([numero, momento]) => ({ numero, momento }));
    } else {
      const rep = Calculo.repartoPorDefecto(datos.num || 7);
      unidades = rep.map((m, i) => ({ numero: i + 1, momento: m }));
    }
    datos.num = unidades.length;
    return { datos, unidades, columnas, alumnos };
  }

  async function crearMateria(def) {
    return aplicarImportacion(await prepararImportacion(def, []));
  }

  // Empareja cada columna del Excel con una actividad que ya existe, o decide crearla
  function planActividades(def, ex) {
    const idU = new Map(ex.unidades.map((u) => [u.numero, u.id]));
    const conNotas = new Set();
    def.alumnos.forEach((a) => Object.keys(a.notas).forEach((c) => conNotas.add(+c)));
    const usadas = new Set();
    const porCol = new Map();
    const nuevas = [];
    const de = (uid, tipo) => ex.acts.filter((a) => a.unidad_id === uid && a.tipo === tipo).sort((a, b) => a.orden - b.orden);
    const crear = (col, datos) => { const n = { nueva: true, ...datos }; nuevas.push(n); if (col) porCol.set(col.c, n); };
    def.unidades.forEach((u) => {
      const uid = idU.get(u.numero) || null;
      const cols = def.columnas.filter((c) => c.unidad === u.numero);
      ["control", "practico"].forEach((t) => {
        const lista = uid ? de(uid, t) : [];
        cols.filter((c) => c.tipo === t && conNotas.has(c.c)).forEach((col) => {
          const a = lista.find((x) => !usadas.has(x.id) && norm(x.nombre) === norm(col.nombre))
            || lista.find((x) => !usadas.has(x.id) && x.orden === col.orden);
          if (a) { usadas.add(a.id); porCol.set(col.c, a); }
          else crear(col, { unidadNumero: u.numero, tipo: t, nombre: col.nombre, orden: col.orden });
        });
      });
      const colV = cols.find((c) => c.tipo === "validacion");
      const v = uid ? de(uid, "validacion")[0] : null;
      if (v) { if (colV) porCol.set(colV.c, v); }
      else crear(colV, { unidadNumero: u.numero, tipo: "validacion", nombre: "Validación", orden: 1 });
    });
    ["parcial1", "parcial2", "final"].forEach((t) => {
      const col = def.columnas.find((c) => c.tipo === t);
      const e = ex.acts.find((a) => a.tipo === t);
      if (e) { if (col) porCol.set(col.c, e); }
      else crear(col, { unidadNumero: null, tipo: t, nombre: TIPO_TXT[t], orden: 1 });
    });
    return { porCol, nuevas };
  }

  // Compara el Excel con lo que ya hay en la base y arma el plan, sin escribir nada
  async function prepararImportacion(def, materias) {
    const coinciden = materias.filter((m) => claveMateria(m) === claveMateria(def.datos));
    const mat = coinciden[0] || null;
    const ex = { unidades: [], alumnos: [], acts: [], notas: new Map() };
    if (mat) {
      const id = mat.id;
      [ex.unidades, ex.alumnos, ex.acts] = await Promise.all([
        todo(() => sb.from("unidades").select("*").eq("materia_id", id).order("numero")),
        todo(() => sb.from("alumnos").select("*").eq("materia_id", id).order("registro")),
        todo(() => sb.from("actividades").select("*").eq("materia_id", id).order("creado")),
      ]);
      if (ex.acts.length) {
        const ns = await todo(() => sb.from("notas").select("actividad_id,alumno_id,valor").in("actividad_id", ex.acts.map((a) => a.id)).order("actividad_id").order("alumno_id"));
        ns.forEach((n) => ex.notas.set(k(n.actividad_id, n.alumno_id), n.valor == null ? null : Number(n.valor)));
      }
    }
    const aluEx = new Map(ex.alumnos.map((a) => [a.registro, a]));
    const numerosEx = new Set(ex.unidades.map((u) => u.numero));
    const unidadesNuevas = def.unidades.filter((u) => !numerosEx.has(u.numero));
    const alumnosNuevos = def.alumnos.filter((a) => !aluEx.has(a.registro));
    const alumnosCambiados = def.alumnos.filter((a) => {
      const e = aluEx.get(a.registro);
      return e && ((a.nombre && a.nombre !== a.registro && a.nombre !== e.nombre) || (a.correo && a.correo !== (e.correo || "")));
    });
    const { porCol, nuevas } = planActividades(def, ex);
    const notas = [];
    let nuevasN = 0, cambiadas = 0, iguales = 0;
    def.alumnos.forEach((a) => {
      const e = aluEx.get(a.registro);
      Object.entries(a.notas).forEach(([c, valor]) => {
        const act = porCol.get(+c);
        if (!act) return;
        const previo = e && !act.nueva ? ex.notas.get(k(act.id, e.id)) ?? null : null;
        if (previo === valor) return void iguales++;
        previo == null ? nuevasN++ : cambiadas++;
        notas.push({ c: +c, registro: a.registro, valor });
      });
    });
    const cuentas = {
      alumnosNuevos: alumnosNuevos.length, alumnosCambiados: alumnosCambiados.length, unidadesNuevas: unidadesNuevas.length,
      actividadesNuevas: nuevas.length, notasNuevas: nuevasN, notasCambiadas: cambiadas, notasIguales: iguales,
    };
    const hayCambios = !mat || Object.entries(cuentas).some(([c, v]) => c !== "notasIguales" && v > 0);
    return { def, mat, copias: coinciden.length, ex, aluEx, unidadesNuevas, alumnosNuevos, alumnosCambiados, porCol, nuevas, notas, cuentas, hayCambios };
  }

  // Aplica el plan: crea la materia si no existe, y si existe solo agrega y actualiza
  async function aplicarImportacion(p) {
    const { def } = p;
    let mat = p.mat;
    const totalUnidades = p.ex.unidades.length + p.unidadesNuevas.length;
    if (!mat) {
      const { data, error } = await sb.from("materias").insert({
        nombre: def.datos.nombre, sigla: def.datos.sigla || null, grupo: def.datos.grupo || null,
        gestion: def.datos.gestion || null, num_unidades: totalUnidades,
      }).select().single();
      if (error) throw error;
      mat = data;
    } else {
      const cambios = {};
      if (def.datos.sigla && def.datos.sigla !== (mat.sigla || "")) cambios.sigla = def.datos.sigla;
      if (totalUnidades !== mat.num_unidades) cambios.num_unidades = totalUnidades;
      if (Object.keys(cambios).length) {
        const { error } = await sb.from("materias").update(cambios).eq("id", mat.id);
        if (error) throw error;
      }
    }
    const idUnidad = new Map(p.ex.unidades.map((u) => [u.numero, u.id]));
    if (p.unidadesNuevas.length) {
      const nu = await insertar("unidades", p.unidadesNuevas.map((u) => ({ materia_id: mat.id, numero: u.numero, momento: u.momento, nombre: u.nombre || null })), "id,numero");
      nu.forEach((u) => idUnidad.set(u.numero, u.id));
    }
    const idAlumno = new Map(p.ex.alumnos.map((a) => [a.registro, a.id]));
    if (p.alumnosNuevos.length) {
      const na = await insertar("alumnos", p.alumnosNuevos.map((a) => ({ materia_id: mat.id, registro: a.registro, nombre: a.nombre, correo: a.correo })), "id,registro");
      na.forEach((a) => idAlumno.set(a.registro, a.id));
    }
    for (const a of p.alumnosCambiados) {
      const e = p.aluEx.get(a.registro);
      const cambios = {};
      if (a.nombre && a.nombre !== a.registro && a.nombre !== e.nombre) cambios.nombre = a.nombre;
      if (a.correo && a.correo !== (e.correo || "")) cambios.correo = a.correo;
      const { error } = await sb.from("alumnos").update(cambios).eq("id", e.id);
      if (error) throw error;
    }
    if (p.nuevas.length) {
      const creadas = await insertar("actividades", p.nuevas.map((n) => ({
        materia_id: mat.id, unidad_id: n.unidadNumero == null ? null : idUnidad.get(n.unidadNumero), tipo: n.tipo, nombre: n.nombre, orden: n.orden,
      })), "id");
      creadas.forEach((c, i) => { p.nuevas[i].id = c.id; });
    }
    const ahora = new Date().toISOString();
    const filas = p.notas.map((n) => ({ actividad_id: p.porCol.get(n.c).id, alumno_id: idAlumno.get(n.registro), valor: n.valor, actualizado: ahora }));
    for (let i = 0; i < filas.length; i += 500) {
      const { error } = await sb.from("notas").upsert(filas.slice(i, i + 500), { onConflict: "actividad_id,alumno_id" });
      if (error) throw error;
    }
    return mat.id;
  }

  function confirmarImportacion(planes) {
    return new Promise((resolve) => {
      const n = (x, uno, varios) => `${x} ${x === 1 ? uno : varios}`;
      const items = planes.map((p) => {
        const d = p.def.datos, c = p.cuentas;
        const sub = [d.grupo && "Grupo " + d.grupo, d.gestion].filter(Boolean).join(" · ");
        const lineas = [];
        if (!p.mat) {
          lineas.push(`${n(p.def.alumnos.length, "alumno", "alumnos")} y ${n(p.notas.length, "nota", "notas")}`);
        } else {
          if (c.alumnosNuevos) lineas.push(n(c.alumnosNuevos, "alumno nuevo", "alumnos nuevos"));
          if (c.alumnosCambiados) lineas.push(n(c.alumnosCambiados, "alumno con datos corregidos", "alumnos con datos corregidos"));
          if (c.unidadesNuevas) lineas.push(n(c.unidadesNuevas, "unidad nueva", "unidades nuevas"));
          if (c.actividadesNuevas) lineas.push(n(c.actividadesNuevas, "actividad nueva", "actividades nuevas"));
          if (c.notasNuevas) lineas.push(n(c.notasNuevas, "nota nueva", "notas nuevas"));
          if (c.notasCambiadas) lineas.push(n(c.notasCambiadas, "nota modificada", "notas modificadas"));
          if (!lineas.length) lineas.push("Sin cambios");
        }
        const aviso2 = p.copias > 1 ? `<div style="color:var(--ambar);font-size:12px;margin-top:6px">Tienes ${p.copias} copias de esta materia. Se actualiza la más antigua; elimina las otras cuando quieras.</div>` : "";
        return `<div style="margin-bottom:16px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(d.nombre)}</b>
          <span class="chip ${p.mat ? "violeta" : "cian"}">${p.mat ? "Ya existe, se actualiza" : "Materia nueva"}</span></div>
          <div class="muted" style="font-size:13px">${esc(sub)}</div>
          <ul style="margin:6px 0 0;padding-left:18px;color:var(--texto-2);font-size:13px">${lineas.map((l) => `<li>${l}</li>`).join("")}</ul>${aviso2}</div>`;
      }).join("");
      const m = modal(`<h3>Revisa antes de cargar</h3>${items}
        <p class="tenue" style="font-size:12px;margin:4px 0 0">No se borra nada. Lo nuevo queda oculto hasta que lo publiques; las actividades ya publicadas muestran los cambios a los alumnos al instante.</p>
        <div class="fila-botones"><button class="boton" data-no>Cancelar</button><button class="boton primario" data-si>Cargar</button></div>`);
      m.el.querySelector("[data-no]").onclick = () => { m.cerrar(); resolve(false); };
      m.el.querySelector("[data-si]").onclick = () => { m.cerrar(); resolve(true); };
      setTimeout(() => m.el.querySelector("[data-si]").focus(), 30);
      new MutationObserver((_, obs) => { if (!document.body.contains(m.el)) { obs.disconnect(); resolve(false); } }).observe(document.body, { childList: true });
    });
  }

  /* ---------- una materia ---------- */
  async function abrirMateria(id) {
    mostrar("vistaMateria");
    cargando($("tablaCaja"));
    try {
      const [mat, unidades, alumnos, acts] = await Promise.all([
        sb.from("materias").select("*").eq("id", id).single().then((r) => { if (r.error) throw r.error; return r.data; }),
        todo(() => sb.from("unidades").select("*").eq("materia_id", id).order("numero")),
        todo(() => sb.from("alumnos").select("*").eq("materia_id", id)),
        todo(() => sb.from("actividades").select("*").eq("materia_id", id).order("orden")),
      ]);
      S.materia = mat;
      S.unidades = unidades;
      S.alumnos = alumnos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      S.acts = acts;
      S.notas = new Map();
      if (acts.length) {
        const notas = await todo(() => sb.from("notas").select("actividad_id,alumno_id,valor").in("actividad_id", acts.map((a) => a.id)).order("actividad_id").order("alumno_id"));
        notas.forEach((n) => S.notas.set(k(n.actividad_id, n.alumno_id), n.valor == null ? null : Number(n.valor)));
      }
      pintarMateria();
      actualizarPuestos();
    } catch (err) {
      console.error(err);
      aviso("No se pudo abrir la materia.", true);
    }
  }

  const actsDe = (uid, tipo) => S.acts.filter((a) => a.unidad_id === uid && a.tipo === tipo).sort((a, b) => a.orden - b.orden);
  const examen = (tipo) => S.acts.find((a) => a.tipo === tipo);
  const unidadesDe = (m) => S.unidades.filter((u) => u.momento === m).sort((a, b) => a.numero - b.numero);

  // columnas de la tabla
  function columnas() {
    const cols = [];
    MOMENTOS.forEach((m) => {
      unidadesDe(m).forEach((u) => {
        if (S.colapsadas.has(u.id)) { cols.push({ t: "calcU", u, m }); return; }
        ["control", "practico"].forEach((tipo) => {
          actsDe(u.id, tipo).forEach((a) => cols.push({ t: "act", a, u, m }));
          cols.push({ t: "mas", u, tipo, m });
        });
        actsDe(u.id, "validacion").forEach((a) => cols.push({ t: "act", a, u, m }));
        cols.push({ t: "calcU", u, m });
      });
      const ex = examen(m === "1" ? "parcial1" : m === "2" ? "parcial2" : "final");
      if (ex) cols.push({ t: "act", a: ex, m });
      if (m === "F") cols.push({ t: "pond", c: "fx", txt: "Examen final<br>30 pts", m });
      else {
        cols.push({ t: "pond", c: `m${m}c`, txt: `Controles<br>10 pts${m === "2" ? " *" : ""}`, m });
        cols.push({ t: "pond", c: `m${m}p`, txt: `Prácticos<br>10 pts${m === "2" ? " *" : ""}`, m });
        cols.push({ t: "pond", c: `m${m}x`, txt: "Parcial<br>15 pts", m });
      }
    });
    cols.push({ t: "total" });
    return cols;
  }

  function pintarMateria() {
    const mat = S.materia;
    $("tituloMateria").textContent = mat.nombre;
    $("infoMateria").textContent = [mat.grupo && "Grupo " + mat.grupo, mat.gestion, S.alumnos.length + " alumnos"].filter(Boolean).join(" · ");
    const cols = columnas();
    S.cols = cols;

    // fila 1: momentos
    let f1 = `<th class="fija" rowspan="3">Alumno</th>`;
    MOMENTOS.forEach((m) => {
      const n = cols.filter((c) => c.m === m).length;
      if (n) f1 += `<th class="banda m${m === "F" ? "f" : m}" colspan="${n}">${NOMBRE_MOMENTO[m]}</th>`;
    });
    f1 += `<th rowspan="3" class="calc-cab">Nota final<br>/ 100</th>`;

    // filas 2 y 3: unidades y actividades
    let f2 = "", f3 = "";
    let i = 0;
    while (i < cols.length - 1) {
      const c = cols[i];
      if (c.u) {
        const grupo = [];
        while (i < cols.length && cols[i].u && cols[i].u.id === c.u.id) grupo.push(cols[i++]);
        const col = S.colapsadas.has(c.u.id);
        f2 += `<th class="u-cab" colspan="${grupo.length}" data-unidad="${c.u.id}" title="Clic para ${col ? "desplegar" : "plegar"}">
          ${col ? "▸" : "▾"} Unidad ${c.u.numero}${c.u.nombre ? ": " + esc(c.u.nombre) : ""} <span data-editar-unidad="${c.u.id}" title="Editar unidad" style="opacity:.6;margin-left:4px">✎</span></th>`;
        grupo.forEach((g) => {
          if (g.t === "act") f3 += cabActividad(g.a);
          else if (g.t === "mas") f3 += `<th class="agregar" data-agregar="${g.tipo}" data-u="${g.u.id}" title="Agregar ${TIPO_TXT[g.tipo].toLowerCase()}">+${g.tipo === "control" ? "C" : "P"}</th>`;
          else if (g.t === "calcU") f3 += `<th class="calc-cab">${col ? "Validado" : "Nota<br>unidad"}</th>`;
        });
      } else if (c.t === "act") {
        f2 += cabActividad(c.a, 'rowspan="2"');
        i++;
      } else if (c.t === "pond") {
        f2 += `<th class="calc-cab" rowspan="2" ${c.txt.includes("*") ? 'title="Incluye las unidades del Momento Final"' : ""}>${c.txt}</th>`;
        i++;
      } else i++;
    }

    const cuerpo = S.alumnos.map((a) => fila(a, cols)).join("");
    $("tablaCaja").innerHTML = S.alumnos.length
      ? `<table class="notas"><thead><tr>${f1}</tr><tr>${f2}</tr><tr>${f3}</tr></thead><tbody>${cuerpo}</tbody></table>`
      : `<div class="estado-vacio">Esta materia aún no tiene alumnos.<br><br><button class="boton primario" onclick="document.getElementById('agregarAlumno').click()">Agregar alumno</button></div>`;
  }

  function cabActividad(a, extra = "") {
    return `<th class="act-cab" data-act="${a.id}" ${extra} title="Opciones de la actividad">${esc(a.nombre)}
      <span class="pub ${a.publicada ? "si" : ""}">${a.publicada ? "● publicada" : "○ oculta"}</span></th>`;
  }

  function fila(al, cols) {
    const res = Calculo.resumen(S.unidades, S.acts, valorDe(al.id));
    const porU = new Map(res.unidades.map((r) => [r.unidad.id, r]));
    const comp = Object.fromEntries(res.componentes.map((c) => [c.clave, c.valor]));
    const celdas = cols.map((c) => {
      if (c.t === "act") {
        const v = S.notas.get(k(c.a.id, al.id));
        return `<td><input data-act="${c.a.id}" data-alu="${al.id}" value="${v == null ? "" : String(v).replace(".", ",")}" inputmode="decimal" aria-label="${esc(c.a.nombre)} de ${esc(al.nombre)}"></td>`;
      }
      if (c.t === "mas") return `<td></td>`;
      if (c.t === "calcU") return `<td class="calc" data-c="u:${c.u.id}">${N(porU.get(c.u.id)?.validado)}</td>`;
      if (c.t === "pond") return `<td class="calc pond" data-c="${c.c}">${N(comp[c.c])}</td>`;
      if (c.t === "total") return `<td class="total" data-c="total">${N(res.total, "0")}</td>`;
      return "<td></td>";
    }).join("");
    return `<tr data-alu="${al.id}"><td class="fija" data-alumno="${al.id}" title="Editar alumno">${esc(al.nombre)}<small>${esc(al.registro)}</small></td>${celdas}</tr>`;
  }

  function recalcularFila(aluId) {
    const tr = $("tablaCaja").querySelector(`tr[data-alu="${aluId}"]`);
    if (!tr) return;
    const res = Calculo.resumen(S.unidades, S.acts, valorDe(aluId));
    const porU = new Map(res.unidades.map((r) => [r.unidad.id, r]));
    const comp = Object.fromEntries(res.componentes.map((c) => [c.clave, c.valor]));
    tr.querySelectorAll("[data-c]").forEach((td) => {
      const c = td.dataset.c;
      td.textContent = c === "total" ? N(res.total, "0") : c.startsWith("u:") ? N(porU.get(c.slice(2))?.validado) : N(comp[c]);
    });
  }

  async function guardarNota(actId, aluId, valor) {
    const antes = S.notas.get(k(actId, aluId)) ?? null;
    if (antes === valor) return true;
    S.notas.set(k(actId, aluId), valor);
    recalcularFila(aluId);
    const q = valor == null
      ? sb.from("notas").delete().eq("actividad_id", actId).eq("alumno_id", aluId)
      : sb.from("notas").upsert({ actividad_id: actId, alumno_id: aluId, valor, actualizado: new Date().toISOString() });
    const { error } = await q;
    if (error) {
      console.error(error);
      if (antes == null) S.notas.delete(k(actId, aluId)); else S.notas.set(k(actId, aluId), antes);
      recalcularFila(aluId);
      aviso("No se guardó la nota. Revisa tu conexión.", true);
      return false;
    }
    if (S.acts.find((a) => a.id === actId)?.publicada) programarPuestos();
    return true;
  }

  // edición directa en la tabla
  async function confirmarCelda(inp) {
    const r = leerNota(inp.value);
    const actual = S.notas.get(k(inp.dataset.act, inp.dataset.alu)) ?? null;
    if (r.error) {
      aviso("La nota debe estar entre 0 y 100", true);
      inp.value = actual == null ? "" : String(actual).replace(".", ",");
      return;
    }
    const v = r.vacio ? null : r.valor;
    if (v === actual) return;
    inp.classList.add("guardando");
    const ok = await guardarNota(inp.dataset.act, inp.dataset.alu, v);
    inp.classList.remove("guardando");
    if (!ok) inp.value = actual == null ? "" : String(actual).replace(".", ",");
  }

  function moverVertical(inp, paso) {
    const filas = [...$("tablaCaja").querySelectorAll("tbody tr")];
    const i = filas.indexOf(inp.closest("tr"));
    const sig = filas[i + paso]?.querySelector(`input[data-act="${inp.dataset.act}"]`);
    if (sig) { sig.focus(); sig.select(); }
  }

  $("tablaCaja").addEventListener("keydown", (e) => {
    const inp = e.target.closest("input[data-act]");
    if (!inp) return;
    if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); confirmarCelda(inp); moverVertical(inp, e.shiftKey && e.key === "Enter" ? -1 : 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); confirmarCelda(inp); moverVertical(inp, -1); }
    else if (e.key === "Escape") { const a = S.notas.get(k(inp.dataset.act, inp.dataset.alu)); inp.value = a == null ? "" : String(a).replace(".", ","); inp.blur(); }
  });
  $("tablaCaja").addEventListener("focusout", (e) => { const inp = e.target.closest("input[data-act]"); if (inp) confirmarCelda(inp); });
  $("tablaCaja").addEventListener("focusin", (e) => { const inp = e.target.closest("input[data-act]"); if (inp) inp.select(); });

  $("tablaCaja").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-editar-unidad]");
    if (ed) { e.stopPropagation(); return editarUnidad(ed.dataset.editarUnidad); }
    const u = e.target.closest("[data-unidad]");
    if (u) { S.colapsadas.has(u.dataset.unidad) ? S.colapsadas.delete(u.dataset.unidad) : S.colapsadas.add(u.dataset.unidad); return pintarMateria(); }
    const ag = e.target.closest("[data-agregar]");
    if (ag) return agregarActividad(ag.dataset.u, ag.dataset.agregar);
    const act = e.target.closest("th[data-act]");
    if (act) return menuActividad(act.dataset.act);
    const al = e.target.closest("[data-alumno]");
    if (al) return editarAlumno(al.dataset.alumno);
  });

  async function agregarActividad(uid, tipo) {
    const existentes = actsDe(uid, tipo);
    const n = existentes.length + 1;
    const orden = existentes.reduce((m, a) => Math.max(m, a.orden), 0) + 1;
    const { data, error } = await sb.from("actividades").insert({ materia_id: S.materia.id, unidad_id: uid, tipo, nombre: `${TIPO_TXT[tipo]} ${n}`, orden }).select().single();
    if (error) return aviso("No se pudo agregar la actividad.", true);
    S.acts.push(data);
    pintarMateria();
    aviso(`${data.nombre} agregado`);
  }

  async function menuActividad(actId) {
    const a = S.acts.find((x) => x.id === actId);
    if (!a) return;
    const conNotas = S.alumnos.filter((al) => S.notas.get(k(a.id, al.id)) != null).length;
    const m = modal(`<h3>${esc(a.nombre)}</h3>
      <p class="muted" style="margin-top:-8px">${conNotas} de ${S.alumnos.length} notas cargadas · ${a.publicada ? "los alumnos la ven" : "aún oculta para los alumnos"}</p>
      <div style="display:grid;gap:10px;margin-top:16px">
        <button class="boton primario" data-op="carga">Carga rápida de esta actividad</button>
        <button class="boton" data-op="pub">${a.publicada ? "Ocultar a los alumnos" : "Publicar para los alumnos"}</button>
        ${a.tipo === "control" || a.tipo === "practico" ? `<button class="boton" data-op="nombre">Cambiar nombre</button>
        <button class="boton peligro" data-op="borrar">Eliminar actividad</button>` : ""}
      </div>`);
    m.el.addEventListener("click", async (e) => {
      const op = e.target.closest("[data-op]")?.dataset.op;
      if (!op) return;
      m.cerrar();
      if (op === "carga") abrirCarga(a.id);
      if (op === "pub") publicar([a.id], !a.publicada);
      if (op === "nombre") {
        const r = await formulario("Cambiar nombre", [{ id: "nombre", etiqueta: "Nombre", valor: a.nombre, requerido: true }]);
        if (!r || r.__extra) return;
        const { error } = await sb.from("actividades").update({ nombre: r.nombre }).eq("id", a.id);
        if (error) return aviso("No se pudo cambiar el nombre.", true);
        a.nombre = r.nombre;
        pintarMateria();
      }
      if (op === "borrar") {
        if (!(await confirmar("Eliminar actividad", `Se borrará "${esc(a.nombre)}" y sus ${conNotas} notas. No se puede deshacer.`, "Eliminar"))) return;
        const { error } = await sb.from("actividades").delete().eq("id", a.id);
        if (error) return aviso("No se pudo eliminar.", true);
        S.acts = S.acts.filter((x) => x.id !== a.id);
        pintarMateria();
        aviso("Actividad eliminada");
      }
    });
  }

  async function publicar(ids, estado = true) {
    if (!ids.length) return aviso("No hay actividades con notas para publicar");
    const { error } = await sb.from("actividades").update({ publicada: estado }).in("id", ids);
    if (error) return aviso("No se pudo actualizar la publicación.", true);
    S.acts.forEach((a) => { if (ids.includes(a.id)) a.publicada = estado; });
    await actualizarPuestos();
    if (!$("vistaMateria").classList.contains("oculto")) pintarMateria();
    aviso(estado ? (ids.length > 1 ? `${ids.length} actividades publicadas` : "Publicada: los alumnos ya la ven") : "Actividad oculta");
  }

  $("publicarTodo").onclick = async () => {
    const ids = S.acts.filter((a) => !a.publicada && S.alumnos.some((al) => S.notas.get(k(a.id, al.id)) != null)).map((a) => a.id);
    if (!ids.length) return aviso("Todo lo cargado ya está publicado");
    if (await confirmar("Publicar todo", `Se publicarán ${ids.length} actividades que ya tienen notas cargadas.`, "Publicar")) publicar(ids, true);
  };

  async function editarUnidad(uid) {
    const u = S.unidades.find((x) => x.id === uid);
    const r = await formulario(`Unidad ${u.numero}`, [
      { id: "nombre", etiqueta: "Nombre de la unidad (opcional)", valor: u.nombre || "" },
      { id: "momento", etiqueta: "Momento", tipo: "select", valor: u.momento, opciones: [["1", "Momento 1"], ["2", "Momento 2"], ["F", "Momento Final"]] },
    ]);
    if (!r || r.__extra) return;
    const { error } = await sb.from("unidades").update({ nombre: r.nombre || null, momento: r.momento }).eq("id", uid);
    if (error) return aviso("No se pudo guardar la unidad.", true);
    u.nombre = r.nombre || null;
    u.momento = r.momento;
    pintarMateria();
  }

  $("agregarAlumno").onclick = async () => {
    const r = await formulario("Agregar alumno", [
      { id: "registro", etiqueta: "Número de registro", requerido: true },
      { id: "nombre", etiqueta: "Nombre completo", requerido: true },
      { id: "correo", etiqueta: "Correo (opcional)", tipo: "email" },
    ], "Agregar");
    if (!r || r.__extra) return;
    if (S.alumnos.some((a) => a.registro === r.registro)) return aviso("Ese registro ya está en la lista", true);
    const { data, error } = await sb.from("alumnos").insert({ materia_id: S.materia.id, registro: r.registro, nombre: r.nombre, correo: r.correo || null }).select().single();
    if (error) return aviso("No se pudo agregar el alumno.", true);
    S.alumnos.push(data);
    S.alumnos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    pintarMateria();
    aviso("Alumno agregado");
  };

  async function editarAlumno(aluId) {
    const a = S.alumnos.find((x) => x.id === aluId);
    const r = await formulario("Editar alumno", [
      { id: "registro", etiqueta: "Número de registro", valor: a.registro, requerido: true },
      { id: "nombre", etiqueta: "Nombre completo", valor: a.nombre, requerido: true },
      { id: "correo", etiqueta: "Correo (opcional)", valor: a.correo || "", tipo: "email" },
    ], "Guardar", "Quitar de la lista");
    if (!r) return;
    if (r.__extra) {
      if (!(await confirmar("Quitar alumno", `Se quitará a ${esc(a.nombre)} y todas sus notas de esta materia.`, "Quitar"))) return;
      const { error } = await sb.from("alumnos").delete().eq("id", a.id);
      if (error) return aviso("No se pudo quitar.", true);
      S.alumnos = S.alumnos.filter((x) => x.id !== a.id);
      return pintarMateria();
    }
    const { error } = await sb.from("alumnos").update({ registro: r.registro, nombre: r.nombre, correo: r.correo || null }).eq("id", a.id);
    if (error) return aviso("No se pudo guardar.", true);
    Object.assign(a, { registro: r.registro, nombre: r.nombre, correo: r.correo || null });
    pintarMateria();
  }


  /* ---------- medallas del Top 3 ---------- */
  // Se calcula aquí, con la misma fórmula de siempre y solo con lo publicado, y se guarda el puesto de cada alumno.
  async function actualizarPuestos() {
    if (!S.materia || S.sinPuesto) return null;
    const mapa = Calculo.ranking(S.alumnos, S.unidades, S.acts, valorDe);
    const grupos = new Map();
    S.alumnos.forEach((a) => {
      const nuevo = mapa.get(a.id) ?? null;
      if ((a.puesto ?? null) === nuevo) return;
      if (!grupos.has(nuevo)) grupos.set(nuevo, []);
      grupos.get(nuevo).push(a.id);
    });
    for (const [puesto, ids] of grupos) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await sb.from("alumnos").update({ puesto }).in("id", ids.slice(i, i + 100));
        if (error) {
          console.error(error);
          if (/puesto/i.test(error.message || "")) S.sinPuesto = true;
          return null;
        }
      }
    }
    S.alumnos.forEach((a) => { a.puesto = mapa.get(a.id) ?? null; });
    return mapa;
  }

  let tPuestos = null;
  function programarPuestos() {
    clearTimeout(tPuestos);
    tPuestos = setTimeout(() => actualizarPuestos(), 4000);
  }

  /* ---------- resumen del curso ---------- */
  const pct = (x) => (x == null ? "·" : N(x) + "%");
  const prom = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
  const diaClave = (t) => { const d = new Date(t); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };

  async function abrirResumen() {
    mostrar("vistaResumen");
    $("tituloResumen").textContent = "Resumen del curso";
    $("infoResumen").textContent = [S.materia.nombre, S.materia.grupo && "Grupo " + S.materia.grupo, S.materia.gestion].filter(Boolean).join(" · ");
    cargando($("resumenCuerpo"));
    let visitas = null, errorVisitas = null;
    try {
      visitas = await todo(() => sb.from("visitas").select("registro,creado").eq("materia_id", S.materia.id).order("creado"));
    } catch (e) { console.error(e); errorVisitas = e; }
    S.ultimasVisitas = visitas; S.ultimoErrorVisitas = errorVisitas;
    pintarResumen(visitas, errorVisitas);
  }

  function pintarResumen(visitas, errorVisitas) {
    const pubs = S.acts.filter((a) => a.publicada);
    const filas = S.alumnos.map((al) => { const r = Calculo.resumen(S.unidades, pubs, valorDe(al.id)); return { al, r, rend: Calculo.rendimiento(r) }; });
    const conDatos = filas.filter((f) => f.rend != null);
    const evaluado = filas.reduce((m, f) => Math.max(m, f.r.evaluado), 0);
    const riesgo = conDatos.filter((f) => f.rend < Calculo.NOTA_APROBACION).sort((a, b) => a.rend - b.rend);
    const bins = [0, 0, 0, 0, 0];
    conDatos.forEach((f) => { bins[Math.min(4, Math.floor(f.rend / 20))]++; });
    const maxBin = Math.max(1, ...bins);
    const mapa = Calculo.ranking(S.alumnos, S.unidades, S.acts, valorDe);
    const podio = filas.filter((f) => mapa.get(f.al.id)).sort((a, b) => mapa.get(a.al.id) - mapa.get(b.al.id) || b.r.total - a.r.total);

    const metricas = `<div class="metricas">
      <div class="metrica vidrio"><small>Alumnos</small><b>${S.alumnos.length}</b></div>
      <div class="metrica vidrio"><small>Rendimiento promedio</small><b>${pct(prom(conDatos.map((f) => f.rend)))}</b><em>lo ganado sobre lo ya evaluado</em></div>
      <div class="metrica vidrio"><small>Puntos ya evaluados</small><b>${N(evaluado)} <span class="tenue">/ 100</span></b></div>
      <div class="metrica vidrio ${riesgo.length ? "alerta" : ""}"><small>En riesgo</small><b>${riesgo.length}</b><em>bajo ${Calculo.NOTA_APROBACION}% de rendimiento</em></div>
      <div class="metrica vidrio"><small>Actividades publicadas</small><b>${pubs.length} <span class="tenue">/ ${S.acts.length}</span></b></div>
    </div>`;

    const histograma = `<div class="res-caja vidrio"><h3>Cómo va el curso</h3><p class="muted">Alumnos según su rendimiento.</p>
      <div class="hist">${bins.map((n, i) => `<div class="hist-fila"><span>${i * 20} a ${i === 4 ? 100 : i * 20 + 19}%</span>
        <div class="hist-barra"><i style="width:${(n / maxBin) * 100}%" class="${i < 3 && i * 20 + 20 <= Calculo.NOTA_APROBACION ? "bajo" : ""}"></i></div><b>${n}</b></div>`).join("")}</div></div>`;

    const porUnidad = S.unidades.slice().sort((a, b) => a.numero - b.numero).map((u) => {
      const rs = filas.map((f) => f.r.unidades.find((x) => x.unidad.id === u.id)).filter(Boolean);
      const conV = rs.filter((x) => x.V != null);
      return `<tr><td>Unidad ${u.numero}${u.nombre ? ` <span class="tenue">${esc(u.nombre)}</span>` : ""}</td>
        <td>${conV.length} / ${S.alumnos.length}</td><td>${N(prom(conV.map((x) => x.V)))}</td><td>${N(prom(rs.filter((x) => x.plat != null).map((x) => x.plat)))}</td></tr>`;
    }).join("");
    const unidades = `<div class="res-caja vidrio"><h3>Validaciones por unidad</h3><p class="muted">Cuántos alumnos ya tienen validación y el promedio de cada parte.</p>
      <table class="res-tabla"><thead><tr><th>Unidad</th><th>Con validación</th><th>Validación</th><th>En plataforma</th></tr></thead><tbody>${porUnidad}</tbody></table></div>`;

    const medallas = `<div class="res-caja vidrio"><h3>Top 3 ahora</h3><p class="muted">Por nota acumulada, solo con lo publicado. Cada alumno ve únicamente su propio puesto.</p>
      ${S.sinPuesto ? '<p class="aviso-bajo">Las medallas aún no están activas en Supabase: falta ejecutar la migración 2.</p>' : ""}
      ${podio.length ? podio.map((f) => `<div class="res-fila"><span class="pos pos${mapa.get(f.al.id)}">#${mapa.get(f.al.id)}</span><span>${esc(f.al.nombre)}<small>${esc(f.al.registro)}</small></span><b>${N(f.r.total)}</b></div>`).join("") : '<p class="tenue">Todavía nadie suma puntos publicados.</p>'}</div>`;

    const enRiesgo = `<div class="res-caja vidrio"><h3>Alumnos en riesgo</h3><p class="muted">Rendimiento bajo ${Calculo.NOTA_APROBACION}%, de menor a mayor.</p>
      ${riesgo.length ? riesgo.slice(0, 10).map((f) => `<div class="res-fila"><span>${esc(f.al.nombre)}<small>${esc(f.al.registro)}</small></span><b class="rojo">${pct(f.rend)}</b></div>`).join("") + (riesgo.length > 10 ? `<p class="tenue">y ${riesgo.length - 10} más</p>` : "") : '<p class="tenue">Nadie por debajo de ese nivel.</p>'}</div>`;

    // tráfico
    let trafico;
    if (errorVisitas) {
      trafico = `<div class="res-caja vidrio ancho"><h3>Tráfico</h3><p class="aviso-bajo">El contador de visitas aún no está activo en Supabase: falta ejecutar la migración 2.</p></div>`;
    } else {
      const ahora = Date.now(), DIA = 864e5;
      const vs = visitas.map((v) => ({ reg: v.registro, t: new Date(v.creado).getTime() }));
      const nombrePor = new Map(S.alumnos.map((a) => [a.registro, a.nombre]));
      const unicos = new Set(vs.map((v) => v.reg));
      const sinEntrar = S.alumnos.filter((a) => !unicos.has(a.registro));
      const cuenta = new Map();
      vs.forEach((v) => cuenta.set(v.reg, (cuenta.get(v.reg) || 0) + 1));
      const top = [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
      const dias = [];
      for (let i = 13; i >= 0; i--) dias.push({ clave: diaClave(ahora - i * DIA), t: ahora - i * DIA, n: 0 });
      vs.forEach((v) => { const d = dias.find((x) => x.clave === diaClave(v.t)); if (d) d.n++; });
      const maxDia = Math.max(1, ...dias.map((d) => d.n));
      trafico = `<div class="res-caja vidrio ancho"><div class="res-cab"><h3>Tráfico</h3>
          <button class="boton chico peligro" data-op="reiniciar">Reiniciar contador</button></div>
        <p class="muted">Cada vez que un alumno consulta su registro cuenta una visita (la misma persona no se repite en 30 minutos).</p>
        <div class="metricas chicas">
          <div class="metrica vidrio"><small>Visitas totales</small><b>${vs.length}</b></div>
          <div class="metrica vidrio"><small>Últimos 7 días</small><b>${vs.filter((v) => ahora - v.t < 7 * DIA).length}</b></div>
          <div class="metrica vidrio"><small>Últimos 30 días</small><b>${vs.filter((v) => ahora - v.t < 30 * DIA).length}</b></div>
          <div class="metrica vidrio"><small>Ya entraron</small><b>${S.alumnos.length - sinEntrar.length} <span class="tenue">/ ${S.alumnos.length}</span></b></div>
        </div>
        <div class="res-dos">
          <div><h4>Visitas por día</h4><div class="dias">${dias.map((d) => `<div class="dia" title="${new Date(d.t).toLocaleDateString("es-BO")}: ${d.n}"><i style="height:${(d.n / maxDia) * 100}%"></i><span>${new Date(d.t).getDate()}</span></div>`).join("")}</div></div>
          <div><h4>Registros que más consultan</h4>
            ${top.length ? top.map(([reg, n]) => `<div class="res-fila"><span>${esc(nombrePor.get(reg) || "Registro " + reg)}<small>${esc(reg)}</small></span><b>${n}</b></div>`).join("") : '<p class="tenue">Todavía no hay visitas.</p>'}</div>
        </div>
        ${sinEntrar.length && vs.length ? `<details class="sin-entrar"><summary>${sinEntrar.length} alumnos aún no entran</summary>${sinEntrar.map((a) => `<div class="res-fila"><span>${esc(a.nombre)}<small>${esc(a.registro)}</small></span></div>`).join("")}</details>` : ""}
      </div>`;
    }

    $("resumenCuerpo").innerHTML = metricas + `<div class="res-dos grande">${histograma}${unidades}</div><div class="res-dos grande">${medallas}${enRiesgo}</div>` + trafico;
  }

  $("resumenCurso").onclick = abrirResumen;
  $("volverTabla").onclick = () => { mostrar("vistaMateria"); pintarMateria(); };
  $("actualizarMedallas").onclick = async () => {
    S.sinPuesto = false;
    const mapa = await actualizarPuestos();
    if (!mapa) return aviso("No se pudieron guardar las medallas. Falta ejecutar la migración 2 en Supabase.", true);
    const n = [...mapa.values()].filter(Boolean).length;
    aviso(n ? `Medallas actualizadas: ${n} ${n === 1 ? "alumno" : "alumnos"} en el Top 3` : "Medallas actualizadas: aún nadie suma puntos publicados");
    pintarResumen(S.ultimasVisitas ?? null, S.ultimoErrorVisitas ?? null);
  };
  $("resumenCuerpo").addEventListener("click", async (e) => {
    if (e.target.closest("[data-op='reiniciar']")) {
      if (!(await confirmar("Reiniciar contador", "Se borran todas las visitas registradas de esta materia. No se puede deshacer.", "Borrar visitas"))) return;
      const { error } = await sb.from("visitas").delete().eq("materia_id", S.materia.id);
      if (error) return aviso("No se pudo reiniciar el contador.", true);
      aviso("Contador reiniciado");
      abrirResumen();
    }
  });

  $("volver").onclick = () => cargarMaterias();

  $("eliminarMateria").onclick = async () => {
    const m = S.materia;
    if (!(await confirmar("Eliminar materia", `Se borrará ${esc(m.nombre)} con todos sus alumnos y notas. No se puede deshacer. Te recomiendo exportar el Excel antes.`, "Eliminar"))) return;
    const { error } = await sb.from("materias").delete().eq("id", m.id);
    if (error) return aviso("No se pudo eliminar.", true);
    aviso("Materia eliminada");
    cargarMaterias();
  };

  /* ---------- carga rápida ---------- */
  const C = { act: null, verTodos: false, historial: [], el: null };

  function opcionesActividades(sel) {
    let html = "";
    MOMENTOS.forEach((m) => unidadesDe(m).forEach((u) => {
      const as = [...actsDe(u.id, "control"), ...actsDe(u.id, "practico"), ...actsDe(u.id, "validacion")];
      if (!as.length) return;
      html += `<optgroup label="Unidad ${u.numero}${u.nombre ? ": " + esc(u.nombre) : ""}">${as.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.nombre)}</option>`).join("")}</optgroup>`;
    }));
    const ex = ["parcial1", "parcial2", "final"].map(examen).filter(Boolean);
    if (ex.length) html += `<optgroup label="Exámenes">${ex.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.nombre)}</option>`).join("")}</optgroup>`;
    return html;
  }

  function abrirCarga(actId) {
    if (!S.alumnos.length) return aviso("Primero agrega alumnos a la materia", true);
    const primero = actId || S.acts.find((a) => S.alumnos.some((al) => S.notas.get(k(a.id, al.id)) == null))?.id || S.acts[0]?.id;
    if (!primero) return aviso("Agrega una actividad con +C o +P en la tabla", true);
    C.act = primero; C.verTodos = false; C.historial = [];
    const el = document.createElement("div");
    el.className = "carga";
    el.innerHTML = `<div class="carga-panel vidrio">
      <div class="carga-cab"><select class="campo" id="cSel">${opcionesActividades(primero)}</select>
        <button class="boton" id="cCerrar" title="Cerrar (Esc)">✕</button></div>
      <div class="contador"><span id="cCont"></span>
        <span style="display:flex;gap:8px"><button class="boton chico" id="cTodos">Ver todos</button><button class="boton chico" id="cPub"></button></span></div>
      <div class="progreso"><i id="cBarra"></i></div>
      <div class="lista-carga" id="cLista"></div>
      <div class="atajos"><span><kbd>Enter</kbd> guardar y seguir</span><span><kbd>N</kbd> no entregó (0)</span>
        <span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>Ctrl</kbd>+<kbd>Z</kbd> deshacer</span><span><kbd>Esc</kbd> cerrar</span></div>
    </div>`;
    document.body.appendChild(el);
    C.el = el;
    el.querySelector("#cSel").onchange = (e) => { C.act = e.target.value; C.historial = []; pintarCarga(); };
    el.querySelector("#cCerrar").onclick = cerrarCarga;
    el.querySelector("#cTodos").onclick = () => { C.verTodos = !C.verTodos; pintarCarga(); };
    el.querySelector("#cPub").onclick = async () => { const a = S.acts.find((x) => x.id === C.act); await publicar([a.id], !a.publicada); pintarCabCarga(); };
    el.addEventListener("mousedown", (e) => { if (e.target === el) cerrarCarga(); });
    el.addEventListener("keydown", teclaCarga);
    pintarCarga();
  }

  function cerrarCarga() {
    if (!C.el) return;
    C.el.remove();
    C.el = null;
    pintarMateria();
  }

  function pendientes() { return S.alumnos.filter((al) => S.notas.get(k(C.act, al.id)) == null); }

  function pintarCabCarga() {
    const el = C.el;
    const a = S.acts.find((x) => x.id === C.act);
    const total = S.alumnos.length, faltan = pendientes().length;
    el.querySelector("#cCont").innerHTML = faltan ? `Faltan <b>${faltan}</b> de ${total}` : `<b style="color:var(--lima)">Completa</b> · ${total} de ${total}`;
    el.querySelector("#cBarra").style.width = ((total - faltan) / total) * 100 + "%";
    el.querySelector("#cTodos").textContent = C.verTodos ? "Solo pendientes" : "Ver todos";
    const pub = el.querySelector("#cPub");
    pub.textContent = a.publicada ? "● Publicada" : "Publicar";
    pub.className = "boton chico" + (a.publicada ? "" : " primario");
  }

  function pintarCarga(foco = 0) {
    pintarCabCarga();
    const lista = C.verTodos ? S.alumnos : pendientes();
    const cont = C.el.querySelector("#cLista");
    if (!lista.length) {
      const a = S.acts.find((x) => x.id === C.act);
      cont.innerHTML = `<div class="listo"><b>Todo cargado ✓</b><span class="muted">${a.publicada ? "Los alumnos ya pueden verla." : "Recuerda publicarla para que los alumnos la vean."}</span></div>`;
      return;
    }
    cont.innerHTML = lista.map((al) => {
      const v = S.notas.get(k(C.act, al.id));
      return `<div class="fila-carga" data-alu="${al.id}"><div class="quien"><b>${esc(al.nombre)}</b><small>${esc(al.registro)}</small></div>
        <input class="campo" inputmode="decimal" value="${v == null ? "" : String(v).replace(".", ",")}" aria-label="Nota de ${esc(al.nombre)}"></div>`;
    }).join("");
    const inputs = cont.querySelectorAll("input");
    const f = inputs[Math.min(foco, inputs.length - 1)];
    if (f) { f.focus(); f.select(); }
  }

  function enfocar(fila) {
    if (!fila) return;
    const inp = fila.querySelector("input");
    inp.focus();
    inp.select();
  }

  async function teclaCarga(e) {
    if (e.key === "Escape") { e.preventDefault(); return cerrarCarga(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      const inp = e.target.closest(".fila-carga input");
      if (!inp || inp.value === "" || inp.value === inp.defaultValue) { e.preventDefault(); return deshacer(); }
      return;
    }
    const inp = e.target.closest(".fila-carga input");
    if (!inp) return;
    const filaEl = inp.closest(".fila-carga");
    document.querySelectorAll(".fila-carga.activa").forEach((x) => x.classList.remove("activa"));
    filaEl.classList.add("activa");
    if (e.key === "ArrowDown") { e.preventDefault(); return enfocar(filaEl.nextElementSibling); }
    if (e.key === "ArrowUp") { e.preventDefault(); return enfocar(filaEl.previousElementSibling); }
    let texto = null;
    if (e.key === "Enter") texto = inp.value;
    else if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey) texto = "0";
    if (texto == null) return;
    e.preventDefault();
    const r = leerNota(texto);
    if (r.vacio) return enfocar(filaEl.nextElementSibling);
    if (r.error) {
      filaEl.classList.remove("error"); void filaEl.offsetWidth; filaEl.classList.add("error");
      aviso("La nota debe estar entre 0 y 100", true);
      return;
    }
    const aluId = filaEl.dataset.alu;
    const antes = S.notas.get(k(C.act, aluId)) ?? null;
    inp.value = String(r.valor).replace(".", ",");
    const siguiente = filaEl.nextElementSibling;
    if (!C.verTodos) {
      filaEl.classList.add("sale");
      setTimeout(() => filaEl.remove(), 300);
    } else {
      inp.defaultValue = inp.value;
    }
    enfocar(siguiente);
    const ok = await guardarNota(C.act, aluId, r.valor);
    if (ok) {
      C.historial.push({ act: C.act, alu: aluId, antes });
      pintarCabCarga();
      if (!C.verTodos && !pendientes().length) pintarCarga();
    } else {
      pintarCarga();
    }
  }

  async function deshacer() {
    const h = C.historial.pop();
    if (!h) return aviso("No hay nada para deshacer");
    if (h.act !== C.act) { C.act = h.act; C.el.querySelector("#cSel").value = h.act; }
    await guardarNota(h.act, h.alu, h.antes);
    const lista = C.verTodos ? S.alumnos : pendientes();
    pintarCarga(Math.max(0, lista.findIndex((a) => a.id === h.alu)));
    aviso("Se deshizo la última nota");
  }

  $("abrirCarga").onclick = () => abrirCarga();

  /* ---------- exportar a Excel ---------- */
  $("exportar").onclick = () => {
    const mat = S.materia;
    const filas = [["Registro de notas"], ["Materia", mat.nombre], ["Sigla", mat.sigla || ""], ["Grupo", mat.grupo || ""], ["Gestión", mat.gestion || ""], ["Número de unidades", S.unidades.length], []];
    const h1 = ["Registro", "Nombre completo", "Correo"], h2 = ["", "", ""], h3 = ["", "", ""];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
    const R = 7;
    [0, 1, 2].forEach((c) => merges.push({ s: { r: R, c }, e: { r: R + 2, c } }));
    const cols = []; // {t, a|clave}
    const una = (titulo, item) => { const c = h1.length; h1.push(""); h2.push(titulo); h3.push(""); merges.push({ s: { r: R + 1, c }, e: { r: R + 2, c } }); cols.push(item); };
    MOMENTOS.forEach((m) => {
      const inicio = h1.length;
      unidadesDe(m).forEach((u) => {
        ["control", "practico"].forEach((tipo) => {
          const as = actsDe(u.id, tipo);
          const lista = as.length ? as : [null];
          const c0 = h1.length;
          lista.forEach((a, i) => { h1.push(""); h2.push(`Unidad ${u.numero} ${tipo === "control" ? "Controles" : "Prácticos"}`); h3.push(a ? a.nombre : `${TIPO_TXT[tipo]} ${i + 1}`); cols.push({ t: "act", a }); });
          if (lista.length > 1) merges.push({ s: { r: R + 1, c: c0 }, e: { r: R + 1, c: h1.length - 1 } });
        });
        una(`Unidad ${u.numero} Validación`, { t: "act", a: actsDe(u.id, "validacion")[0] || null });
      });
      if (m === "F") {
        una("Examen Final", { t: "act", a: examen("final") });
        una("Ponderación 30 pts Examen Final", { t: "comp", c: "fx" });
      } else {
        una(`Examen Parcial ${m}`, { t: "act", a: examen(m === "1" ? "parcial1" : "parcial2") });
        const nota = m === "2" ? " (incluye unidades del Momento Final)" : "";
        una(`Ponderación 10 pts Controles Lectura${nota}`, { t: "comp", c: `m${m}c` });
        una(`Ponderación 10 pts Trabajos Prácticos${nota}`, { t: "comp", c: `m${m}p` });
        una("Ponderación 15 pts Examen Parcial", { t: "comp", c: `m${m}x` });
      }
      h1[inicio] = NOMBRE_MOMENTO[m];
      merges.push({ s: { r: R, c: inicio }, e: { r: R, c: h1.length - 1 } });
    });
    const ct = h1.length;
    h1.push("Nota final sobre 100"); h2.push(""); h3.push("");
    merges.push({ s: { r: R, c: ct }, e: { r: R + 2, c: ct } });
    cols.push({ t: "total" });
    filas.push(h1, h2, h3);
    S.alumnos.forEach((al) => {
      const res = Calculo.resumen(S.unidades, S.acts, valorDe(al.id));
      const comp = Object.fromEntries(res.componentes.map((c) => [c.clave, c.valor]));
      filas.push([al.registro, al.nombre, al.correo || "", ...cols.map((c) =>
        c.t === "act" ? (c.a ? S.notas.get(k(c.a.id, al.id)) ?? "" : "") : c.t === "comp" ? comp[c.c] ?? "" : res.total ?? "")]);
    });
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws["!merges"] = merges;
    ws["!cols"] = [{ wch: 13 }, { wch: 32 }, { wch: 26 }, ...cols.map(() => ({ wch: 11 }))];
    for (let r = 0; r < S.alumnos.length; r++) {
      const ref = XLSX.utils.encode_cell({ r: R + 3 + r, c: 0 });
      if (ws[ref]) ws[ref].t = "s";
    }
    const wb = XLSX.utils.book_new();
    const nombreHoja = mat.nombre.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, nombreHoja);
    const archivo = [mat.nombre, mat.grupo && "Grupo " + mat.grupo, mat.gestion].filter(Boolean).join(" ").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
    XLSX.writeFile(wb, archivo + ".xlsx");
  };

  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { $("sesion").classList.add("oculto"); mostrar("vistaLogin"); } });
  iniciar();
})();
