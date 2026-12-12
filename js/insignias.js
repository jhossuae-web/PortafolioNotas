// Insignias del alumno: se calculan en el navegador con las notas que ya recibe.
// Solo el puesto del Top 3 viene del servidor (lo calcula el panel docente al publicar).

const Insignias = (() => {
  const N = Calculo.numero;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const PALETAS = {
    oro: { c1: "#fff1a8", c2: "#f6c445", c3: "#9a5d0c", cara1: "#ffe27a", cara2: "#d99a1f", glifo: "#6b3f06" },
    plata: { c1: "#ffffff", c2: "#c9d1e8", c3: "#656f90", cara1: "#f1f4ff", cara2: "#a3adc9", glifo: "#36405f" },
    bronce: { c1: "#ffd2a8", c2: "#d98a4a", c3: "#6e330e", cara1: "#f2a56a", cara2: "#b4622a", glifo: "#45200a" },
    cian: { c1: "#b6f9ff", c2: "#46e8ff", c3: "#0d5f88", cara1: "#86f2ff", cara2: "#1fa7d6", glifo: "#05324a" },
    violeta: { c1: "#e0d2ff", c2: "#9d7bff", c3: "#3d2299", cara1: "#c4aaff", cara2: "#6c4bdc", glifo: "#1f0f5c" },
    lima: { c1: "#eaffb8", c2: "#b8ff5c", c3: "#38780f", cara1: "#d6ff8e", cara2: "#7cc934", glifo: "#173d03" },
    coral: { c1: "#ffd8d3", c2: "#ff7b6b", c3: "#8f2620", cara1: "#ffaaa0", cara2: "#e0483e", glifo: "#4a0b08" },
    gris: { c1: "#6a7092", c2: "#474d6b", c3: "#2a2e44", cara1: "#5b6184", cara2: "#3a3f5a", glifo: "#8d94b5" },
  };

  const estrella8 = (() => {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 47 : 39, a = (Math.PI * 2 * i) / 16 - Math.PI / 2;
      pts.push((50 + r * Math.cos(a)).toFixed(1) + " " + (50 + r * Math.sin(a)).toFixed(1));
    }
    return "M" + pts.join(" L") + " Z";
  })();

  const FORMAS = {
    circulo: "M95 50 A45 45 0 1 1 5 50 A45 45 0 1 1 95 50 Z",
    hexagono: "M50 4 L90 27 V73 L50 96 L10 73 V27 Z",
    escudo: "M50 4 L90 17 V50 C90 74 72 90 50 97 C28 90 10 74 10 50 V17 Z",
    rombo: "M50 3 L97 50 L50 97 L3 50 Z",
    sello: estrella8,
    cuadro: "M30 6 H70 Q94 6 94 30 V70 Q94 94 70 94 H30 Q6 94 6 70 V30 Q6 6 30 6 Z",
  };

  // Dibujos centrados en 50,50. F = color del dibujo.
  const GLIFOS = {
    estrella: (F) => `<polygon points="50,27 57,43 74,44.5 61,56 65,73 50,64 35,73 39,56 26,44.5 43,43" fill="${F}"/>`,
    blanco: (F) => `<g fill="none" stroke="${F}" stroke-width="6" stroke-linecap="round"><circle cx="50" cy="50" r="21"/><circle cx="50" cy="50" r="10"/></g><circle cx="50" cy="50" r="3.6" fill="${F}"/>`,
    rayo: (F) => `<path d="M56 24 L35 55 H48 L43 76 L66 43 H52 Z" fill="${F}" stroke="${F}" stroke-width="2" stroke-linejoin="round"/>`,
    check: (F) => `<path d="M32 51 L45 64 L69 36" fill="none" stroke="${F}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
    flecha: (F) => `<path d="M50 26 L70 48 H58 V72 H42 V48 H30 Z" fill="${F}" stroke="${F}" stroke-width="2" stroke-linejoin="round"/>`,
    copa: (F) => `<path d="M36 28 H64 V44 C64 55 58 61 50 62 C42 61 36 55 36 44 Z" fill="${F}"/><path d="M36 33 H27 C27 44 31 49 38 50 M64 33 H73 C73 44 69 49 62 50" fill="none" stroke="${F}" stroke-width="4.5" stroke-linecap="round"/><path d="M46 62 H54 V68 H61 V75 H39 V68 H46 Z" fill="${F}"/>`,
    numero: (F, t) => `<text x="50" y="68" text-anchor="middle" font-family="Sora, Inter, sans-serif" font-weight="700" font-size="46" fill="${F}">${esc(t)}</text>`,
  };

  let contador = 0;

  // Medalla con volumen: borde metálico, bisel, cara con luz, dibujo grabado, reflejo y destello
  function medalla({ forma, paleta, glifo, texto = "", bloqueada = false, cinta = null, tam = 96 }) {
    const id = "ins" + ++contador;
    const P = PALETAS[bloqueada ? "gris" : paleta];
    const d = FORMAS[forma];
    const interior = "translate(50 50) scale(.8) translate(-50 -50)";
    const bisel = "translate(50 50) scale(.9) translate(-50 -50)";
    const dibujo = GLIFOS[glifo];
    const cintas = cinta && !bloqueada
      ? `<path d="M27 70 L14 104 L30 98 L40 106 L49 78 Z" fill="${cinta[0]}"/><path d="M73 70 L86 104 L70 98 L60 106 L51 78 Z" fill="${cinta[1]}"/>
         <path d="M27 70 L14 104 L30 98 L36 100 Z M73 70 L86 104 L70 98 L64 100 Z" fill="#000" fill-opacity=".22"/>`
      : "";
    return `<svg class="med" viewBox="0 0 100 108" width="${tam}" height="${Math.round(tam * 1.08)}" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="${id}a" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="${P.c1}"/><stop offset=".5" stop-color="${P.c2}"/><stop offset="1" stop-color="${P.c3}"/></linearGradient>
        <linearGradient id="${id}b" x1=".9" y1="1" x2=".1" y2="0"><stop offset="0" stop-color="${P.c1}"/><stop offset="1" stop-color="${P.c3}"/></linearGradient>
        <radialGradient id="${id}c" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="${P.cara1}"/><stop offset=".65" stop-color="${P.cara2}"/><stop offset="1" stop-color="${P.c3}"/></radialGradient>
        <radialGradient id="${id}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
        <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
        <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <clipPath id="${id}k"><path d="${d}"/></clipPath>
        <clipPath id="${id}i"><path d="${d}" transform="${interior}"/></clipPath>
      </defs>
      <ellipse cx="50" cy="102" rx="32" ry="5" fill="url(#${id}s)"/>
      ${cintas}
      <path d="${d}" fill="url(#${id}a)" stroke="${P.c3}" stroke-width=".8" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="url(#${id}r)" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="${d}" transform="${bisel}" fill="url(#${id}b)"/>
      <path d="${d}" transform="${interior}" fill="url(#${id}c)"/>
      <path d="${d}" transform="${interior}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.1"/>
      <g transform="translate(0 1.8)" opacity="${bloqueada ? ".25" : ".5"}">${dibujo("#ffffff", texto)}</g>
      <g opacity="${bloqueada ? ".7" : "1"}">${dibujo(P.glifo, texto)}</g>
      <g clip-path="url(#${id}i)"><ellipse cx="37" cy="31" rx="31" ry="16" fill="url(#${id}h)" transform="rotate(-24 37 31)"/></g>
      ${bloqueada ? "" : `<g clip-path="url(#${id}k)"><g class="brillo"><rect x="-45" y="-10" width="24" height="130" fill="url(#${id}g)" transform="skewX(-18)"/></g></g>`}
    </svg>`;
  }

  function evaluar({ res, acts, puesto }) {
    const val = res.unidades.filter((r) => r.V != null);
    const nom = (r) => `Unidad ${r.unidad.numero}${r.unidad.nombre ? " · " + r.unidad.nombre : ""}`;
    const p = puesto >= 1 && puesto <= 3 ? puesto : null;
    const lista = [];

    lista.push({
      id: "puesto", nombre: p ? `Puesto #${p}` : "Top 3 del curso", forma: "circulo", glifo: "numero", texto: p ? String(p) : "#",
      paleta: p === 1 ? "oro" : p === 2 ? "plata" : "bronce", cinta: p === 1 ? ["#e0483e", "#c23a31"] : p === 2 ? ["#3d7bff", "#2f64d6"] : ["#2fae7a", "#248a60"],
      ganada: !!p, detalle: "Estás entre los 3 mejores del curso por nota acumulada.", pista: "Llega al Top 3 del curso por nota acumulada.",
    });

    const mejor = val.reduce((m, r) => (m == null || r.validado > m.validado ? r : m), null);
    lista.push({
      id: "mejor", nombre: "Mejor área de conocimiento", forma: "escudo", glifo: "estrella", paleta: "cian",
      ganada: !!mejor, detalle: mejor ? `${nom(mejor)}: ${N(mejor.validado)} pts` : "", pista: "Aparece cuando tengas una unidad con validación.",
    });

    const dominio = val.filter((r) => r.plat != null && r.V >= 70 && r.V >= r.plat - 10);
    lista.push({
      id: "dominio", nombre: "Dominio real", forma: "hexagono", glifo: "blanco", paleta: "violeta",
      ganada: dominio.length > 0, detalle: `En ${dominio.length} ${dominio.length === 1 ? "unidad" : "unidades"} tu validación respalda lo que entregaste.`,
      pista: "Saca 70 o más en una validación, cerca o por encima de lo que entregaste en plataforma.",
    });

    const maxV = val.reduce((m, r) => Math.max(m, r.V), 0);
    lista.push({
      id: "afilada", nombre: "Mente afilada", forma: "rombo", glifo: "rayo", paleta: "coral",
      ganada: maxV >= 90, detalle: `Tu mejor validación: ${N(maxV)}.`, pista: "Saca 90 o más en una validación.",
    });

    const alDia = val.filter((r) => {
      const a = acts.filter((x) => x.unidad_id === r.unidad.id);
      return a.length > 0 && a.every((x) => x.valor != null);
    });
    lista.push({
      id: "aldia", nombre: "Unidad al día", forma: "circulo", glifo: "check", paleta: "lima",
      ganada: alDia.length > 0, detalle: `${alDia.length} ${alDia.length === 1 ? "unidad" : "unidades"} sin nada pendiente.`,
      pista: "Completa todas las actividades publicadas de una unidad, validación incluida.",
    });

    let sube = false;
    for (let i = 1; i < val.length; i++) if (val[i].validado >= val[i - 1].validado + 10) sube = true;
    lista.push({
      id: "ascenso", nombre: "En ascenso", forma: "cuadro", glifo: "flecha", paleta: "cian",
      ganada: sube, detalle: "Subiste 10 puntos o más frente a tu unidad anterior.", pista: "Mejora 10 puntos o más frente a tu unidad anterior.",
    });

    const ex = [res.parcial1, res.parcial2, res.final].filter((v) => v != null);
    const mejorEx = ex.reduce((m, v) => Math.max(m, v), 0);
    lista.push({
      id: "examen", nombre: "Examen estrella", forma: "sello", glifo: "copa", paleta: "oro",
      ganada: mejorEx >= 85, detalle: `Tu mejor examen: ${N(mejorEx)}.`, pista: "Saca 85 o más en un examen.",
    });
    return lista;
  }

  const CANDADO = '<svg class="candado" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="#0b0d1c" stroke="#8d94b5" stroke-width="1.6"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#8d94b5" stroke-width="1.8" stroke-linecap="round"/></svg>';

  function html(lista) {
    const ganadas = lista.filter((b) => b.ganada).length;
    return `<div class="seccion-titulo" style="margin-top:26px">Tus insignias · ${ganadas} de ${lista.length}</div>
      <div class="insignias">${lista.map((b) => `<div class="insignia vidrio ${b.ganada ? "ganada" : "bloqueada"}" data-id="${b.id}">
        <div class="medalla">${medalla({ forma: b.forma, paleta: b.paleta, glifo: b.glifo, texto: b.texto, bloqueada: !b.ganada, cinta: b.cinta })}${b.ganada ? "" : CANDADO}</div>
        <h4>${esc(b.nombre)}</h4>
        <p>${esc(b.ganada ? b.detalle : b.pista)}</p>
      </div>`).join("")}</div>`;
  }

  // Medalla chica para mostrar el puesto debajo de la nota total
  function mini(puesto) {
    return medalla({ forma: "circulo", paleta: puesto === 1 ? "oro" : puesto === 2 ? "plata" : "bronce", glifo: "numero", texto: String(puesto), tam: 34 });
  }

  return { evaluar, html, medalla, mini };
})();
