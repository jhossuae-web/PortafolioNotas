(() => {
  const sb = supabase.createClient(CONFIG.url, CONFIG.clave, { auth: { persistSession: false } });
  const $ = (id) => document.getElementById(id);
  const N = Calculo.numero;
  const MOMENTO = { 1: "Momento 1", 2: "Momento 2", F: "Momento Final" };
  let registroActual = null;
  let temporizador = null;
  let ultimaActualizacion = null;
  let datos = null;
  let firma = "";
  const abiertas = new Set();

  const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  function aviso(texto, error = false) {
    const a = $("aviso");
    a.textContent = texto;
    a.className = "aviso ver" + (error ? " error" : "");
    clearTimeout(a._t);
    a._t = setTimeout(() => (a.className = "aviso"), 3200);
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------- consulta ---------- */
  async function consultar(registro, silencioso = false) {
    if (!silencioso) $("resultado").innerHTML = '<div class="cargando"><div class="giro"></div></div>';
    const { data, error } = await sb.rpc("consultar_notas", { p_registro: registro });
    if (error) {
      if (!silencioso) {
        $("resultado").innerHTML = "";
        aviso("No pudimos conectar. Revisa tu internet e intenta de nuevo.", true);
      }
      return;
    }
    if (!data || !data.length) {
      datos = null;
      firma = "";
      $("resultado").innerHTML = `<div class="vidrio estado-vacio"><h3>No encontramos ese registro</h3>
        <p>Revisa que el número esté bien escrito. Si el problema sigue, avísale a tu docente.</p></div>`;
      mostrarBuscador(true);
      return;
    }
    if (!silencioso) {
      // Contador interno de visitas: si la función aún no existe en Supabase, se ignora sin avisar
      try { Promise.resolve(sb.rpc("registrar_visita", { p_registro: registro })).then(() => {}, () => {}); } catch (e) {}
    }
    registroActual = registro;
    guardar("registro", registro);
    ultimaActualizacion = new Date();
    const nueva = JSON.stringify(data);
    // En las actualizaciones automáticas solo se vuelve a dibujar si algo cambió
    if (!silencioso || nueva !== firma || !datos) {
      firma = nueva;
      datos = data;
      render();
    }
    mostrarBuscador(false);
    programar();
  }

  function mostrarBuscador(ver) {
    $("hero").classList.toggle("oculto", !ver);
    $("enVivo").classList.toggle("oculto", ver);
    $("cambiarRegistro").classList.toggle("oculto", ver);
  }

  function programar() {
    clearInterval(temporizador);
    temporizador = setInterval(() => {
      if (document.visibilityState === "visible" && registroActual) consultar(registroActual, true);
      pintarHora();
    }, 30000);
    pintarHora();
  }

  function pintarHora() {
    if (!ultimaActualizacion) return;
    const s = Math.round((Date.now() - ultimaActualizacion) / 1000);
    $("actualizado").textContent = s < 45 ? "En vivo" : `Actualizado hace ${Math.round(s / 60)} min`;
  }

  /* ---------- navegación entre materias ---------- */
  function seleccionActual() {
    const m = location.hash.match(/^#m=(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function render() {
    if (!datos) return;
    const varias = datos.length > 1;
    const item = varias ? datos.find((d) => d.materia.id === seleccionActual()) : datos[0];
    if (!item) {
      $("resultado").innerHTML = htmlLista();
      return;
    }
    $("resultado").innerHTML = (varias ? '<button type="button" class="boton chico volver" id="volverLista">← Mis materias</button>' : "") + htmlMateria(item, 0);
  }

  function seleccionar(id) {
    history.pushState({ desdeLista: true }, "", "#m=" + encodeURIComponent(id));
    render();
    window.scrollTo({ top: 0 });
  }

  function volverLista() {
    if (history.state && history.state.desdeLista) {
      history.back();
    } else {
      history.replaceState(null, "", location.pathname + location.search);
      render();
      window.scrollTo({ top: 0 });
    }
  }

  window.addEventListener("popstate", () => { render(); window.scrollTo({ top: 0 }); });

  /* ---------- dibujo ---------- */
  function calcular(item) {
    const acts = item.actividades || [];
    const valores = new Map(acts.map((a) => [a.id, a.valor == null ? null : Number(a.valor)]));
    return { acts, res: Calculo.resumen(item.unidades || [], acts, (id) => valores.get(id) ?? null) };
  }

  function anillo(total, id = "gAnillo") {
    const r = 80, c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(100, total ?? 0)) / 100;
    return `<div class="anillo"><svg width="180" height="180" viewBox="0 0 180 180">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46e8ff"/><stop offset="1" stop-color="#9d7bff"/></linearGradient></defs>
      <circle cx="90" cy="90" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/>
      <circle cx="90" cy="90" r="${r}" fill="none" stroke="url(#${id})" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" style="filter:drop-shadow(0 0 8px rgba(70,232,255,.5));transition:stroke-dashoffset 1s ease"/>
    </svg><div class="valor"><b>${N(total ?? 0)}</b><span>de 100</span></div></div>`;
  }

  function anilloMini(total, id) {
    const r = 29, c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(100, total ?? 0)) / 100;
    return `<div class="anillo-mini"><svg width="72" height="72" viewBox="0 0 72 72">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46e8ff"/><stop offset="1" stop-color="#9d7bff"/></linearGradient></defs>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="6"/>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="url(#${id})" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>
    </svg><b>${N(total ?? 0)}</b></div>`;
  }

  function barra(valor, max) {
    const pct = valor == null ? 0 : Math.max(0, Math.min(100, (valor / max) * 100));
    return `<div class="barrita ${valor == null ? "vacia" : ""}"><i style="width:${pct}%"></i></div>`;
  }

  const ORDEN_TIPO = { control: 1, practico: 2, validacion: 3 };
  const orden = (a) => (ORDEN_TIPO[a.tipo] || 9) * 1000 + (a.orden || 0);

  function htmlLista() {
    const tarjetas = datos.map((item, i) => {
      const { res } = calcular(item);
      const m = item.materia;
      const sub = [m.grupo && "Grupo " + m.grupo, m.gestion].filter(Boolean).join(" · ");
      return `<button type="button" class="tarjeta-materia vidrio" data-id="${esc(m.id)}" style="animation-delay:${i * 0.07}s">
        ${anilloMini(res.total, "gMini" + i)}
        <div class="info"><h3>${esc(m.nombre)}</h3>
          <div class="muted">${esc(sub)}</div>
          <div class="chips"><span class="chip cian">${res.evaluado} pts evaluados</span>${m.sigla ? `<span class="chip">${esc(m.sigla)}</span>` : ""}</div></div>
        <span class="flecha" aria-hidden="true">→</span></button>`;
    }).join("");
    return `<section class="mis-materias"><div class="encabezado-lista"><h2>Tus materias</h2>
      <p class="muted">${esc(datos[0].alumno)} · Registro ${esc(registroActual)}.<br>Estás en ${datos.length} materias. Elige una para ver tus notas.</p></div>
      <div class="grid-materias">${tarjetas}</div></section>`;
  }

  function htmlMateria(item, i) {
    const { acts, res } = calcular(item);
    const m = item.materia;
    const quedan = 100 - res.evaluado;
    const puesto = item.puesto >= 1 && item.puesto <= 3 ? item.puesto : null;
    const pillPuesto = puesto
      ? `<div class="puesto puesto${puesto}">${Insignias.mini(puesto)}<span>Puesto <b>#${puesto}</b> del curso</span></div>` : "";
    const insignias = Insignias.html(Insignias.evaluar({ res, acts, puesto }));

    const momentos = ["1", "2", "F"].map((k) => {
      const mo = res.momentos[k];
      const comps = mo.componentes.map((c) => {
        const desglose = c.unidades && c.unidades.length
          ? `<div class="desglose">${c.unidades.map((u) => `<div><span>Unidad ${u.numero}</span>
              <b>${u.valor == null ? '<span class="tenue">Pendiente</span>' : `${N(u.valor)} <span class="tenue">/ 10</span>`}</b></div>`).join("")}</div>`
          : "";
        return `<div class="comp ${desglose ? "con-desglose" : ""}"><div class="linea"><span>${c.etiqueta}</span>
          <b>${c.valor == null ? '<span class="tenue">Pendiente</span>' : `${N(c.valor)} <span class="tenue">/ ${c.max}</span>`}</b></div>${barra(c.valor, c.max)}${desglose}</div>`;
      }).join("");
      const aclara = k === "2" ? '<p class="mini">Incluye también las unidades del Momento Final.</p>' : "";
      return `<div class="momento vidrio"><div class="titulo"><h3>${MOMENTO[k]}</h3>
        <b>${N(mo.total, "0")} <small>/ ${mo.max}</small></b></div>${comps}${aclara}</div>`;
    }).join("");

    const unidades = res.unidades.map((r) => {
      const u = r.unidad;
      const clave = `${m.id}:${u.id}`;
      const lista = (tipo) => acts.filter((a) => a.unidad_id === u.id && a.tipo === tipo)
        .sort((a, b) => orden(a) - orden(b))
        .map((a) => `<div><span>${esc(a.nombre)}</span><b>${a.valor == null ? '<span class="tenue">Pendiente</span>' : N(Number(a.valor))}</b></div>`).join("");
      const bloque = (titulo, ap, nota, tipo) => {
        const det = lista(tipo);
        return `<div class="bloque">
          <div class="bloque-cab"><h4>${titulo}</h4><div class="bloque-nota">${nota == null ? '<span class="tenue">Pendiente</span>' : `${N(nota)} <small>de 100</small>`}</div></div>
          <div class="dos">
            <div class="dato"><small>En plataforma</small>
              <b>${ap.plat == null ? '<span class="tenue">Pendiente</span>' : `${N(ap.plat)} <i>de 30</i>`}</b>
              <em>${ap.prom == null ? "Sin notas aún" : `${N(ap.prom)} × 30% = ${N(ap.plat)}`}</em></div>
            <div class="dato validado"><small>Validado</small>
              <b>${ap.val == null ? '<span class="tenue">Pendiente</span>' : `${N(ap.val)} <i>de 70</i>`}</b>
              <em>${r.V == null ? "Sin validación aún" : `${N(r.V)} × 70% = ${N(ap.val)}`}</em></div>
          </div>
          <div class="detalle">${det || '<div><span class="tenue">Aún no hay actividades publicadas</span></div>'}</div>
        </div>`;
      };
      return `<div class="unidad vidrio ${abiertas.has(clave) ? "abierta" : ""}" data-clave="${clave}">
        <div class="cab"><span class="num">Unidad ${u.numero}</span><span class="chip ${u.momento === "1" ? "cian" : u.momento === "2" ? "violeta" : "lima"}">${u.momento === "F" ? "Final" : "M" + u.momento}</span></div>
        <div class="nombre">${esc(u.nombre || "")}</div>
        ${bloque("Controles de lectura", r.aporteC, r.vc, "control")}
        ${bloque("Trabajos prácticos", r.aporteP, r.vp, "practico")}
        <div class="toque">Toca para ver las actividades</div>
      </div>`;
    }).join("");

    const examen = (t, v) => `<div class="examen vidrio"><span class="muted">${t}</span><b>${v == null ? '<span class="tenue" style="font-size:14px">Pendiente</span>' : N(v)}</b></div>`;

    return `<section class="materia-card vidrio" style="animation-delay:${i * 0.08}s">
      <div class="materia-cabeza"><div><h2>${esc(m.nombre)}</h2>
        <div class="muted">${esc(item.alumno)}${m.grupo ? " · Grupo " + esc(m.grupo) : ""}${m.gestion ? " · " + esc(m.gestion) : ""}</div></div>
        ${m.sigla ? `<span class="chip">${esc(m.sigla)}</span>` : ""}</div>
      <div class="resumen">
        <div class="anillo-caja vidrio">${anillo(res.total)}${pillPuesto}
          <p>Llevas <b>${N(res.total ?? 0)}</b> de <b>${res.evaluado}</b> pts evaluados.${quedan > 0 ? `<br>Aún quedan ${quedan} pts por sumar.` : ""}</p></div>
        <div class="momentos">${momentos}</div>
      </div>
      ${insignias}
      <div class="seccion-titulo" style="margin-top:26px">Unidades</div>
      <div class="unidades">${unidades || '<p class="tenue">Sin unidades todavía.</p>'}</div>
      <div class="seccion-titulo" style="margin-top:26px">Exámenes</div>
      <div class="examenes">${examen("Parcial 1", res.parcial1)}${examen("Parcial 2", res.parcial2)}${examen("Examen final", res.final)}</div>
      <p class="nota-al-pie"><b>En plataforma</b> es el promedio de lo que entregaste en el aula virtual y pesa 30% de la nota de la unidad.
        <b>Validado</b> es tu nota del control de validación y pesa 70%. Esto se calcula por separado para controles de lectura y para trabajos prácticos.
        Cada bloque del momento es el promedio de tus unidades ya validadas, por eso puede variar a medida que avanzan las unidades.</p>
    </section>`;
  }

  /* ---------- eventos ---------- */
  $("resultado").addEventListener("click", (e) => {
    if (e.target.closest("#volverLista")) return volverLista();
    const tarjeta = e.target.closest(".tarjeta-materia");
    if (tarjeta) return seleccionar(tarjeta.dataset.id);
    const card = e.target.closest(".unidad");
    if (!card) return;
    card.classList.toggle("abierta");
    const k = card.dataset.clave;
    abiertas.has(k) ? abiertas.delete(k) : abiertas.add(k);
  });

  $("formRegistro").addEventListener("submit", (e) => {
    e.preventDefault();
    const r = $("registro").value.trim();
    if (r) consultar(r);
  });

  $("cambiarRegistro").addEventListener("click", (e) => {
    e.preventDefault();
    registroActual = null;
    datos = null;
    firma = "";
    guardar("registro", null);
    clearInterval(temporizador);
    history.replaceState(null, "", location.pathname);
    $("resultado").innerHTML = "";
    $("registro").value = "";
    mostrarBuscador(true);
    $("registro").focus();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && registroActual) consultar(registroActual, true);
  });

  const previo = new URLSearchParams(location.search).get("r") || leer("registro");
  if (previo) { $("registro").value = previo; consultar(previo); }
})();
