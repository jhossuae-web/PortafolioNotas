// Lógica de notas, compartida por la vista docente y la vista alumno.
//
// Por unidad, por separado para controles y prácticos:
//   30% del promedio de esas actividades + 70% de la validación.
//   Si la validación aún no tiene nota, la unidad todavía no entra al promedio.
// Momento 1: promedio de sus unidades -> 10 pts controles y 10 pts prácticos, más parcial 1 (15 pts).
// Momento 2: igual, y su promedio incluye las unidades del Momento Final. Parcial 2 (15 pts).
// Momento Final: examen final (30 pts).

const Calculo = (() => {
  const PLAT = 0.3;
  const VALID = 0.7;

  const prom = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
  const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

  function unidad(u, acts, valor) {
    const de = (t) => acts.filter((a) => a.unidad_id === u.id && a.tipo === t);
    const valores = (t) => de(t).map((a) => valor(a.id)).filter((v) => v != null);
    const ctrl = prom(valores("control"));
    const prac = prom(valores("practico"));
    const vAct = de("validacion")[0];
    const V = vAct ? valor(vAct.id) : null;
    const plat = prom([ctrl, prac].filter((v) => v != null));
    const vc = V == null ? null : PLAT * (ctrl ?? 0) + VALID * V;
    const vp = V == null ? null : PLAT * (prac ?? 0) + VALID * V;
    // Aporte de cada parte a la nota de la unidad: 30% plataforma, 70% validación
    const aporte = (prom) => ({
      prom,
      plat: prom == null && V == null ? null : PLAT * (prom ?? 0),
      val: V == null ? null : VALID * V,
    });
    return { unidad: u, ctrl, prac, plat, V, vc, vp, validado: V == null ? null : (vc + vp) / 2, aporteC: aporte(ctrl), aporteP: aporte(prac) };
  }

  function resumen(unidades, acts, valor) {
    const us = unidades.slice().sort((a, b) => a.numero - b.numero).map((u) => unidad(u, acts, valor));
    const examen = (t) => {
      const a = acts.find((x) => x.tipo === t);
      return a ? valor(a.id) : null;
    };
    const conValidacion = (momentos) => us.filter((r) => momentos.includes(r.unidad.momento) && r.V != null);
    const pond = (rs, k, pts) => (rs.length ? r2((prom(rs.map((r) => r[k])) * pts) / 100) : null);
    const m1 = conValidacion(["1"]);
    const m2 = conValidacion(["2", "F"]);
    const p1 = examen("parcial1");
    const p2 = examen("parcial2");
    const fin = examen("final");
    // Aporte de cada unidad al bloque, sobre 10 (su nota sobre 100 dividida entre 10).
    // Las unidades sin validación aparecen con valor null (pendientes).
    const porUnidad = (momentos, k) =>
      us.filter((r) => momentos.includes(r.unidad.momento)).map((r) => ({ numero: r.unidad.numero, valor: r.V == null ? null : r2(r[k] / 10) }));
    const componentes = [
      { clave: "m1c", momento: "1", etiqueta: "Controles de lectura", max: 10, valor: pond(m1, "vc", 10), unidades: porUnidad(["1"], "vc") },
      { clave: "m1p", momento: "1", etiqueta: "Trabajos prácticos", max: 10, valor: pond(m1, "vp", 10), unidades: porUnidad(["1"], "vp") },
      { clave: "m1x", momento: "1", etiqueta: "Examen parcial", max: 15, valor: p1 == null ? null : r2((p1 * 15) / 100) },
      { clave: "m2c", momento: "2", etiqueta: "Controles de lectura", max: 10, valor: pond(m2, "vc", 10), unidades: porUnidad(["2", "F"], "vc") },
      { clave: "m2p", momento: "2", etiqueta: "Trabajos prácticos", max: 10, valor: pond(m2, "vp", 10), unidades: porUnidad(["2", "F"], "vp") },
      { clave: "m2x", momento: "2", etiqueta: "Examen parcial", max: 15, valor: p2 == null ? null : r2((p2 * 15) / 100) },
      { clave: "fx", momento: "F", etiqueta: "Examen final", max: 30, valor: fin == null ? null : r2((fin * 30) / 100) },
    ];
    const conValor = componentes.filter((c) => c.valor != null);
    const total = r2(conValor.reduce((s, c) => s + c.valor, 0));
    const evaluado = conValor.reduce((s, c) => s + c.max, 0);
    const momento = (m) => {
      const cs = componentes.filter((c) => c.momento === m);
      const cv = cs.filter((c) => c.valor != null);
      return { componentes: cs, total: cv.length ? r2(cv.reduce((s, c) => s + c.valor, 0)) : null, max: cs.reduce((s, c) => s + c.max, 0) };
    };
    return {
      unidades: us,
      componentes,
      momentos: { 1: momento("1"), 2: momento("2"), F: momento("F") },
      total,
      evaluado,
      parcial1: p1,
      parcial2: p2,
      final: fin,
    };
  }

  // Reparto habitual de unidades por momento: 7 = 3, 2, 2 y 5 = 2, 2, 1
  function repartoPorDefecto(n) {
    if (n <= 1) return ["1"];
    const m1 = Math.ceil(n * 0.4);
    const f = n >= 3 ? Math.max(1, Math.round(n * 0.25)) : 0;
    const m2 = Math.max(0, n - m1 - f);
    return [...Array(m1).fill("1"), ...Array(m2).fill("2"), ...Array(f).fill("F")];
  }

  // Nota mínima de aprobación sobre 100 (se usa para marcar alumnos en riesgo en el panel docente)
  const NOTA_APROBACION = 51;

  // Rendimiento: lo ganado sobre lo ya evaluado, en porcentaje (no cambia al agregar unidades)
  const rendimiento = (res) => (res.evaluado > 0 && res.total != null ? Math.round((res.total / res.evaluado) * 1000) / 10 : null);

  // Top 3 del curso por nota acumulada, solo con las actividades publicadas (lo que ven los alumnos).
  // Los empates comparten puesto. Sin puntos ganados no hay medalla.
  function ranking(alumnos, unidades, acts, valorDe) {
    const pub = acts.filter((a) => a.publicada);
    const filas = alumnos.map((a) => ({ id: a.id, total: resumen(unidades, pub, valorDe(a.id)).total }));
    const mapa = new Map();
    filas.forEach((f) => {
      if (!(f.total > 0)) return mapa.set(f.id, null);
      const puesto = filas.filter((g) => g.total > f.total).length + 1;
      mapa.set(f.id, puesto <= 3 ? puesto : null);
    });
    return mapa;
  }

  const fmt = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
  const numero = (x, vacio = "·") => (x == null || Number.isNaN(x) ? vacio : fmt.format(x));

  return { unidad, resumen, repartoPorDefecto, numero, r2, prom, ranking, rendimiento, NOTA_APROBACION };
})();
