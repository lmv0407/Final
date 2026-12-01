const SUPABASE_URL = "https://xshhmlqdtpbiapwpulnz.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhzaGhtbHFkdHBiaWFwd3B1bG56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NTI5OTksImV4cCI6MjExMTAyODk5OX0.WZK3Ie6wK1Di5dYOW3M5mJzYt2hV3CqwGhExmK72FOY";
const NOMBRE_ALUMNO = "maricarmen_morales_lozano";
const TABLA = "maricarmen_morales_lozano";

const BUCKET = "archivos-digitales";
const TAMANO_MAXIMO = 10 * 1024 * 1024;

const CARPETAS = [
  { nombre: "Documentos Privados",     icono: "bi-lock" },
  { nombre: "Cursos de Actualización", icono: "bi-mortarboard" },
  { nombre: "Documentos Académicos",   icono: "bi-journal-bookmark" },
  { nombre: "Documentos Familiares",   icono: "bi-people" }
];

const TIPOS = {
  "INE": "Documentos Privados",
  "CURP": "Documentos Privados",
  "Acta de nacimiento": "Documentos Privados",
  "Curso": "Cursos de Actualización",
  "CV": "Documentos Académicos",
  "Título": "Documentos Académicos",
  "Cédula profesional": "Documentos Académicos",
  "Recibo de luz": "Documentos Familiares",
  "Recibo de teléfono": "Documentos Familiares"
};

const TODOS = "Todos";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

let usuario = null;
let documentos = [];
let urlsFirmadas = {};
let carpetaActiva = TODOS;
let documentoAEliminar = null;

const $ = (id) => document.getElementById(id);

const vistaLogin = $("vista-login");
const vistaApp = $("vista-app");
const modalEditar = new bootstrap.Modal($("modal-editar"));
const modalEliminar = new bootstrap.Modal($("modal-eliminar"));

function escaparHTML(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function formatearTamano(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function formatearFecha(iso) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
}

function quitarAcentos(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function avisar(mensaje, tipo = "success") {
  const toast = document.createElement("div");
  toast.className = `toast align-items-center text-bg-${tipo} border-0`;
  toast.setAttribute("role", "alert");
  toast.innerHTML = `
    <div class="d-flex">
      <div class="toast-body"></div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button>
    </div>`;
  toast.querySelector(".toast-body").textContent = mensaje;
  $("contenedor-avisos").appendChild(toast);
  const t = new bootstrap.Toast(toast, { delay: 5000 });
  toast.addEventListener("hidden.bs.toast", () => toast.remove());
  t.show();
}

function mensajeDeError(error) {
  const msg = (error && (error.message || error.error_description)) || String(error);
  if (/invalid login credentials/i.test(msg)) return "Correo o contraseña incorrectos.";
  if (/email not confirmed/i.test(msg)) return "Debes confirmar tu correo antes de iniciar sesión.";
  if (/already registered|already been registered/i.test(msg)) return "Ese correo ya está registrado. Inicia sesión.";
  if (/password should be at least/i.test(msg)) return "La contraseña debe tener al menos 6 caracteres.";
  if (/rate limit/i.test(msg)) return "Demasiados intentos. Espera un momento e inténtalo de nuevo.";
  if (/failed to fetch|networkerror/i.test(msg)) return "No hay conexión con el servidor. Revisa tu internet y SUPABASE_URL.";
  if (/row-level security|violates row-level/i.test(msg)) return "Permiso denegado por las políticas de seguridad (RLS). Revisa el script SQL.";
  if (/relation .* does not exist|could not find the table/i.test(msg)) return `La tabla "${TABLA}" no existe. Ejecuta el SQL y revisa la constante TABLA.`;
  if (/bucket not found/i.test(msg)) return `El bucket "${BUCKET}" no existe. Ejecuta el script SQL.`;
  if (/mime type|not supported/i.test(msg)) return "Tipo de archivo no permitido. Usa PDF, imagen o Word.";
  if (/exceeded the maximum|too large|payload too large/i.test(msg)) return "El archivo supera el tamaño máximo permitido (10 MB).";
  return msg;
}

function manejarError(error, contexto = "") {
  console.error(contexto, error);
  avisar((contexto ? contexto + ": " : "") + mensajeDeError(error), "danger");
}

function ocuparBoton(boton, ocupado, textoOcupado = "Procesando…") {
  if (ocupado) {
    boton.dataset.textoOriginal = boton.innerHTML;
    boton.disabled = true;
    boton.innerHTML = `<span class="spinner-border spinner-border-sm me-1" role="status"></span>${textoOcupado}`;
  } else {
    boton.disabled = false;
    if (boton.dataset.textoOriginal) boton.innerHTML = boton.dataset.textoOriginal;
  }
}

function avisoLogin(texto, tipo = "danger") {
  const caja = $("login-aviso");
  caja.className = `alert alert-${tipo} mt-3 mb-0`;
  caja.textContent = texto;
}

async function asegurarSesion() {
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    mostrarLogin();
    throw new Error("Tu sesión terminó. Inicia sesión de nuevo.");
  }
  usuario = data.session.user;
  return usuario;
}

function mostrarLogin() {
  usuario = null;
  documentos = [];
  urlsFirmadas = {};
  vistaApp.classList.add("d-none");
  vistaLogin.classList.remove("d-none");
}

async function mostrarApp(sesion) {
  usuario = sesion.user;
  $("usuario-correo").textContent = usuario.email;
  vistaLogin.classList.add("d-none");
  vistaApp.classList.remove("d-none");
  carpetaActiva = TODOS;
  dibujarCarpetas();
  await cargarDocumentos();
}

async function iniciarSesion(evento) {
  evento.preventDefault();
  const correo = $("login-correo").value.trim();
  const clave = $("login-clave").value;
  if (!correo || clave.length < 6) {
    return avisoLogin("Escribe tu correo y una contraseña de al menos 6 caracteres.");
  }
  const boton = $("btn-login");
  ocuparBoton(boton, true, "Entrando…");
  try {
    const { data, error } = await db.auth.signInWithPassword({ email: correo, password: clave });
    if (error) throw error;
    $("form-login").reset();
    $("login-aviso").className = "alert d-none mt-3 mb-0";
    await mostrarApp(data.session);
  } catch (error) {
    console.error(error);
    avisoLogin(mensajeDeError(error));
  } finally {
    ocuparBoton(boton, false);
  }
}

async function registrarse() {
  const correo = $("login-correo").value.trim();
  const clave = $("login-clave").value;
  if (!correo || clave.length < 6) {
    return avisoLogin("Escribe tu correo y una contraseña de al menos 6 caracteres.");
  }
  const boton = $("btn-registro");
  ocuparBoton(boton, true, "Creando…");
  try {
    const { data, error } = await db.auth.signUp({
      email: correo,
      password: clave,
      options: { data: { nombre_completo: NOMBRE_ALUMNO } }
    });
    if (error) throw error;
    if (data.session) {
      $("form-login").reset();
      await mostrarApp(data.session);
    } else {
      avisoLogin("Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.", "success");
    }
  } catch (error) {
    console.error(error);
    avisoLogin(mensajeDeError(error));
  } finally {
    ocuparBoton(boton, false);
  }
}

async function cerrarSesion(evento) {
  evento.preventDefault();
  try {
    const { error } = await db.auth.signOut();
    if (error) throw error;
  } catch (error) {
    manejarError(error, "No se pudo cerrar sesión");
  } finally {
    mostrarLogin();
  }
}

async function iniciarAplicacion() {
  document.querySelectorAll(".nombre-alumno").forEach((el) => (el.textContent = NOMBRE_ALUMNO));
  dibujarSelectores();
  dibujarCarpetas();

  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (data.session) {
      await mostrarApp(data.session);
    } else {
      mostrarLogin();
    }
  } catch (error) {
    console.error(error);
    mostrarLogin();
    avisoLogin(mensajeDeError(error));
  }

  db.auth.onAuthStateChange((evento, sesion) => {
    if (evento === "SIGNED_OUT" || !sesion) mostrarLogin();
  });
}

function dibujarSelectores() {
  const opcionesTipo = Object.keys(TIPOS).map((t) => `<option value="${escaparHTML(t)}">${escaparHTML(t)}</option>`).join("");
  const opcionesCarpeta = CARPETAS.map((c) => `<option value="${escaparHTML(c.nombre)}">${escaparHTML(c.nombre)}</option>`).join("");
  $("subir-tipo").innerHTML = opcionesTipo;
  $("editar-tipo").innerHTML = opcionesTipo;
  $("subir-carpeta").innerHTML = opcionesCarpeta;
  $("editar-carpeta").innerHTML = opcionesCarpeta;
  $("subir-carpeta").value = TIPOS[$("subir-tipo").value];
}

function contarPorCarpeta(nombre) {
  return nombre === TODOS ? documentos.length : documentos.filter((d) => d.carpeta === nombre).length;
}

function dibujarCarpetas() {
  const items = [{ nombre: TODOS, icono: "bi-files" }, ...CARPETAS];
  $("lista-carpetas").innerHTML = items.map((c) => `
    <button type="button" class="list-group-item list-group-item-action ${c.nombre === carpetaActiva ? "active" : ""}"
            data-carpeta="${escaparHTML(c.nombre)}">
      <span><i class="bi ${c.icono} me-2"></i>${escaparHTML(c.nombre)}</span>
      <span class="badge rounded-pill">${contarPorCarpeta(c.nombre)}</span>
    </button>`).join("");
}

function iconoDe(doc) {
  const tipo = doc.archivo_tipo || "";
  if (tipo === "application/pdf") return "bi-file-earmark-pdf";
  if (tipo.includes("word")) return "bi-file-earmark-word";
  return "bi-file-earmark";
}

function dibujarDocumentos() {
  const texto = quitarAcentos($("buscador").value.trim());
  const filtrados = documentos.filter((d) => {
    if (carpetaActiva !== TODOS && d.carpeta !== carpetaActiva) return false;
    if (!texto) return true;
    const pajar = quitarAcentos([d.nombre_documento, d.tipo_documento, d.carpeta, d.archivo_nombre, d.descripcion].join(" "));
    return pajar.includes(texto);
  });

  $("titulo-carpeta").textContent = carpetaActiva === TODOS ? "Todos los documentos" : carpetaActiva;

  $("lista-documentos").innerHTML = filtrados.map((d) => {
    const url = urlsFirmadas[d.archivo_path];
    const esImagen = (d.archivo_tipo || "").startsWith("image/");
    const vista = esImagen && url
      ? `<img src="${escaparHTML(url)}" alt="${escaparHTML(d.nombre_documento)}" loading="lazy">`
      : `<i class="bi ${iconoDe(d)}"></i>`;
    return `
      <div class="col-sm-6 col-xl-4 col-xxl-3">
        <div class="card doc-card shadow-sm h-100">
          <div class="card-body d-flex flex-column">
            <div class="doc-vista mb-3">${vista}</div>
            <h3 class="h6 doc-nombre mb-1" title="${escaparHTML(d.nombre_documento)}">${escaparHTML(d.nombre_documento)}</h3>
            <div class="mb-2">
              <span class="badge text-bg-primary">${escaparHTML(d.tipo_documento)}</span>
              <span class="badge text-bg-secondary">${escaparHTML(d.carpeta)}</span>
            </div>
            ${d.descripcion ? `<p class="small text-muted mb-2">${escaparHTML(d.descripcion)}</p>` : ""}
            <p class="small text-muted mt-auto mb-2">
              ${formatearFecha(d.created_at)} · ${formatearTamano(d.archivo_tamano)}
            </p>
            <div class="btn-group btn-group-sm" role="group" aria-label="Acciones">
              <button type="button" class="btn btn-outline-primary" data-accion="ver" data-id="${d.id}"><i class="bi bi-eye"></i> Ver</button>
              <button type="button" class="btn btn-outline-secondary" data-accion="editar" data-id="${d.id}"><i class="bi bi-pencil"></i> Editar</button>
              <button type="button" class="btn btn-outline-danger" data-accion="eliminar" data-id="${d.id}"><i class="bi bi-trash"></i> Eliminar</button>
            </div>
          </div>
        </div>
      </div>`;
  }).join("");

  const vacio = filtrados.length === 0;
  $("sin-resultados").classList.toggle("d-none", !vacio);
  if (vacio) {
    $("sin-resultados-texto").textContent = texto
      ? "Ningún documento coincide con tu búsqueda."
      : "No hay documentos en esta carpeta todavía.";
  }
  dibujarCarpetas();
}

async function cargarDocumentos() {
  $("estado-carga").classList.remove("d-none");
  try {
    const user = await asegurarSesion();
    const { data, error } = await db
      .from(TABLA)
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    documentos = data || [];

    urlsFirmadas = {};
    if (documentos.length > 0) {
      const rutas = documentos.map((d) => d.archivo_path).filter(Boolean);
      if (rutas.length > 0) {
        const { data: firmadas, error: errorUrls } = await db.storage.from(BUCKET).createSignedUrls(rutas, 3600);
        if (errorUrls) console.warn("No se pudieron firmar algunas URLs:", errorUrls);
        if (Array.isArray(firmadas)) {
          firmadas.forEach((f) => { if (f.signedUrl && f.path) urlsFirmadas[f.path] = f.signedUrl; });
        }
      }
    }
    dibujarDocumentos();
  } catch (error) {
    manejarError(error, "No se pudieron cargar los documentos");
  } finally {
    $("estado-carga").classList.add("d-none");
  }
}

function validarArchivo(archivo) {
  if (!archivo) return "Selecciona un archivo.";
  if (archivo.size > TAMANO_MAXIMO) return "El archivo supera los 10 MB.";
  return null;
}

async function subirArchivo(archivo) {
  const user = await asegurarSesion();
  const nombreSeguro = archivo.name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const ruta = `${user.id}/${Date.now()}_${nombreSeguro}`;
  const { error } = await db.storage.from(BUCKET).upload(ruta, archivo, {
    contentType: archivo.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return { ruta, nombre: archivo.name, tipo: archivo.type || null, tamano: archivo.size };
}

async function guardarDocumento(evento) {
  evento.preventDefault();
  const nombre = $("subir-nombre").value.trim();
  const archivo = $("subir-archivo").files[0];
  if (!nombre) return avisar("Escribe el nombre del documento.", "warning");
  const problema = validarArchivo(archivo);
  if (problema) return avisar(problema, "warning");

  const boton = $("btn-guardar");
  ocuparBoton(boton, true, "Guardando…");
  let subido = null;
  try {
    const user = await asegurarSesion();
    subido = await subirArchivo(archivo);
    const { error } = await db.from(TABLA).insert({
      user_id: user.id,
      nombre_documento: nombre,
      tipo_documento: $("subir-tipo").value,
      carpeta: $("subir-carpeta").value,
      descripcion: $("subir-descripcion").value.trim() || null,
      archivo_path: subido.ruta,
      archivo_nombre: subido.nombre,
      archivo_tipo: subido.tipo,
      archivo_tamano: subido.tamano
    });
    if (error) throw error;

    $("form-subir").reset();
    $("subir-carpeta").value = TIPOS[$("subir-tipo").value];
    avisar("Documento guardado correctamente.");
    await cargarDocumentos();
  } catch (error) {
    if (subido) await db.storage.from(BUCKET).remove([subido.ruta]);
    manejarError(error, "No se pudo guardar");
  } finally {
    ocuparBoton(boton, false);
  }
}

function abrirEditar(id) {
  const doc = documentos.find((d) => String(d.id) === String(id));
  if (!doc) return;
  $("editar-id").value = doc.id;
  $("editar-nombre").value = doc.nombre_documento;
  $("editar-tipo").value = doc.tipo_documento;
  $("editar-carpeta").value = doc.carpeta;
  $("editar-descripcion").value = doc.descripcion || "";
  $("editar-archivo").value = "";
  $("editar-archivo-actual").textContent = "Archivo actual: " + doc.archivo_nombre;
  modalEditar.show();
}

async function guardarCambios(evento) {
  evento.preventDefault();
  const doc = documentos.find((d) => String(d.id) === String($("editar-id").value));
  if (!doc) return;
  const nombre = $("editar-nombre").value.trim();
  if (!nombre) return avisar("El nombre no puede estar vacío.", "warning");

  const archivoNuevo = $("editar-archivo").files[0];
  if (archivoNuevo) {
    const problema = validarArchivo(archivoNuevo);
    if (problema) return avisar(problema, "warning");
  }

  const boton = $("btn-guardar-cambios");
  ocuparBoton(boton, true, "Guardando…");
  let subido = null;
  try {
    await asegurarSesion();
    const cambios = {
      nombre_documento: nombre,
      tipo_documento: $("editar-tipo").value,
      carpeta: $("editar-carpeta").value,
      descripcion: $("editar-descripcion").value.trim() || null
    };
    if (archivoNuevo) {
      subido = await subirArchivo(archivoNuevo);
      Object.assign(cambios, {
        archivo_path: subido.ruta,
        archivo_nombre: subido.nombre,
        archivo_tipo: subido.tipo,
        archivo_tamano: subido.tamano
      });
    }
    const { error } = await db.from(TABLA).update(cambios).eq("id", doc.id);
    if (error) throw error;

    if (subido && doc.archivo_path) await db.storage.from(BUCKET).remove([doc.archivo_path]);

    modalEditar.hide();
    avisar("Cambios guardados.");
    await cargarDocumentos();
  } catch (error) {
    if (subido) await db.storage.from(BUCKET).remove([subido.ruta]);
    manejarError(error, "No se pudo editar");
  } finally {
    ocuparBoton(boton, false);
  }
}

function pedirEliminar(id) {
  documentoAEliminar = documentos.find((d) => String(d.id) === String(id)) || null;
  if (!documentoAEliminar) return;
  $("eliminar-nombre").textContent = documentoAEliminar.nombre_documento;
  modalEliminar.show();
}

async function confirmarEliminar() {
  if (!documentoAEliminar) return;
  const doc = documentoAEliminar;
  const boton = $("btn-confirmar-eliminar");
  ocuparBoton(boton, true, "Eliminando…");
  try {
    await asegurarSesion();
    const { error } = await db.from(TABLA).delete().eq("id", doc.id);
    if (error) throw error;

    if (doc.archivo_path) {
      const { error: errorArchivo } = await db.storage.from(BUCKET).remove([doc.archivo_path]);
      if (errorArchivo) console.warn("La fila se eliminó, pero el archivo no:", errorArchivo);
    }

    modalEliminar.hide();
    documentoAEliminar = null;
    avisar("Documento eliminado.");
    await cargarDocumentos();
  } catch (error) {
    manejarError(error, "No se pudo eliminar");
  } finally {
    ocuparBoton(boton, false);
  }
}

async function verDocumento(id) {
  const doc = documentos.find((d) => String(d.id) === String(id));
  if (!doc) return;
  try {
    await asegurarSesion();
    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(doc.archivo_path, 300);
    if (error) throw error;
    window.open(data.signedUrl, "_blank", "noopener");
  } catch (error) {
    manejarError(error, "No se pudo abrir el archivo");
  }
}

$("form-login").addEventListener("submit", iniciarSesion);
$("btn-registro").addEventListener("click", registrarse);
$("btn-cerrar-sesion").addEventListener("click", cerrarSesion);

$("form-subir").addEventListener("submit", guardarDocumento);
$("form-editar").addEventListener("submit", guardarCambios);
$("btn-confirmar-eliminar").addEventListener("click", confirmarEliminar);

$("subir-tipo").addEventListener("change", () => {
  $("subir-carpeta").value = TIPOS[$("subir-tipo").value];
});

$("buscador").addEventListener("input", dibujarDocumentos);

$("lista-carpetas").addEventListener("click", (e) => {
  const boton = e.target.closest("[data-carpeta]");
  if (!boton) return;
  carpetaActiva = boton.dataset.carpeta;
  dibujarDocumentos();
  const panel = bootstrap.Offcanvas.getInstance($("barra-lateral"));
  if (panel) panel.hide();
});

$("lista-documentos").addEventListener("click", (e) => {
  const boton = e.target.closest("[data-accion]");
  if (!boton) return;
  const { accion, id } = boton.dataset;
  if (accion === "ver") verDocumento(id);
  if (accion === "editar") abrirEditar(id);
  if (accion === "eliminar") pedirEliminar(id);
});

$("menu-todos").addEventListener("click", (e) => {
  e.preventDefault();
  carpetaActiva = TODOS;
  $("buscador").value = "";
  dibujarDocumentos();
});
$("menu-subir").addEventListener("click", (e) => {
  e.preventDefault();
  $("seccion-subir").scrollIntoView({ behavior: "smooth" });
  $("subir-nombre").focus({ preventScroll: true });
});
$("menu-buscar").addEventListener("click", (e) => {
  e.preventDefault();
  $("seccion-buscar").scrollIntoView({ behavior: "smooth" });
  $("buscador").focus({ preventScroll: true });
});

iniciarAplicacion();